// Perakendecinin ürün listesi (F3.12a; US-032 AC1, AC2, AC4; R26, R30). Akış: şube denetimi →
// bağlı satıcılar → görünür varyantlar (DEFINER, sabit kolonlar) → fiyat (pricing portu, aynı
// `PriceResolver` çekirdeği) → fiyat aralığı sayfa içinde → görsel adresi işlem dışında.
// F3.12a2 (US-032 AC3, R27): `q` verilirse adaylar arama indeksinden gelir (yalnız aktif bağlantılı
// satıcılar süzgeciyle, uygunluk sırasıyla); her aday yine `buyer_visible_products` ile süzülür.
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type BrowseOptions,
  type BrowseProductPage,
  type BrowseProductsQuery,
  type BrowseProductView,
  pickLocalizedText,
  type ResolvedPriceView,
  stockDisplay,
} from '@b2b/shared';
import Decimal from 'decimal.js';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { ProductSearchIndex } from '../../core/ports/product-search-index';
import type { TenantContext } from '../../core/tenant-context';
import { FilesService } from '../files';
import { I18nService } from '../i18n';
import { SettingsService } from '../settings';
import { BROWSE_PRICE_PORT, type BrowsePricePort } from './browse-price.port';
import { FavoritesRepository } from './favorites.repository';
import {
  type BrowseCursor,
  type BrowseFilter,
  type BrowseProductRow,
  BrowseRepository,
  type BrowseSellerRow,
} from './browse.repository';
import { renditionKey } from './product-image-keys';
import { foldSearchText } from './search/search-text';

/** Fiyat süzgecinde bir istekte okunan en çok parti (kart K3); sonra `nextCursor` ile devam. */
export const BROWSE_PRICE_FILTER_BATCHES = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

function invalidCursor(): DomainError {
  return new DomainError('VALIDATION_FAILED', { cursor: ['invalid'] });
}

function encodeCursor(row: BrowseProductRow): string {
  return Buffer.from(`${row.cursorAt}|${row.variantId}`).toString('base64url');
}

/** Arama imleci aynı sorguya bağlıdır (başka `q` ile kullanılırsa 422). */
function searchKey(q: string): string {
  return createHash('sha256').update(q).digest('hex').slice(0, 16);
}

function encodeSearchCursor(q: string, offset: number): string {
  return Buffer.from(`s|${String(offset)}|${searchKey(q)}`).toString('base64url');
}

/** `q` modunda imleç indeksteki konumdur; `q`'suz imleçle karışmaz. */
function decodeSearchCursor(value: string, q: string): number {
  const [mark, offset, key] = Buffer.from(value, 'base64url').toString('utf8').split('|');
  if (mark !== 's' || offset === undefined || !/^\d{1,5}$/.test(offset) || key !== searchKey(q)) {
    throw invalidCursor();
  }
  return Number(offset);
}

function currencyMap(sellers: readonly BrowseSellerRow[]): Map<string, string> {
  return new Map(
    sellers.flatMap((seller) =>
      seller.currencyCode === null ? [] : [[seller.sellerId, seller.currencyCode] as const],
    ),
  );
}

function decodeCursor(value: string): BrowseCursor {
  const [at, variantId] = Buffer.from(value, 'base64url').toString('utf8').split('|');
  if (
    at === undefined ||
    variantId === undefined ||
    Number.isNaN(Date.parse(at)) ||
    !/^[0-9a-f-]{36}$/i.test(variantId)
  ) {
    throw invalidCursor();
  }
  return { at, variantId };
}

/** `numeric` metnini sondaki sıfırlar olmadan verir ("24.000" → "24"). */
function qty(value: string): string {
  return new Decimal(value).toFixed();
}

function inPriceRange(price: ResolvedPriceView, query: BrowseProductsQuery): boolean {
  if (query.priceMin === undefined && query.priceMax === undefined) return true;
  if (price.finalUnitPrice === null) return false;
  const amount = new Decimal(price.finalUnitPrice.amount);
  if (query.priceMin !== undefined && amount.lessThan(query.priceMin)) return false;
  if (query.priceMax !== undefined && amount.greaterThan(query.priceMax)) return false;
  return true;
}

interface PricedRow {
  readonly row: BrowseProductRow;
  readonly price: ResolvedPriceView;
}

@Injectable()
export class BrowseService {
  constructor(
    @Inject(BrowseRepository) private readonly repository: BrowseRepository,
    @Inject(BROWSE_PRICE_PORT) private readonly prices: BrowsePricePort,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(I18nService) private readonly i18n: I18nService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ProductSearchIndex) private readonly search: Pick<ProductSearchIndex, 'search'>,
    @Inject(FavoritesRepository) private readonly favorites: FavoritesRepository,
  ) {}

  async list(
    tenant: TenantContext,
    query: BrowseProductsQuery,
    acceptLanguage: string | undefined,
  ): Promise<BrowseProductPage> {
    const q = query.q === undefined ? undefined : foldSearchText(query.q);
    const cursor =
      query.cursor === undefined || q !== undefined ? undefined : decodeCursor(query.cursor);
    const searchOffset =
      q === undefined || query.cursor === undefined ? 0 : decodeSearchCursor(query.cursor, q);
    const maxHits = q === undefined ? 0 : await this.settings.get('catalog.search_max_hits');
    const now = this.clock.now();
    const newDays = query.isNew === true ? await this.settings.get('catalog.new_product_days') : 0;
    const filter: BrowseFilter = {
      sellerIds: query.sellerId,
      categoryId: query.categoryId,
      brandId: query.brandId,
      gtin: query.gtin,
      newSince: query.isNew === true ? new Date(now.getTime() - newDays * DAY_MS) : undefined,
      inStock: query.inStock,
      favoritesOnly: query.favorites === true,
    };

    const page = await withTenantTx(tenant, async (tx) => {
      await this.assertBranchTx(tx, tenant, query.branchId);
      // V1: sipariş kaydı henüz yok (F4.6); süzgeç doğru olarak boş döner.
      if (query.purchasedBefore === true) {
        return { sellers: [], items: [], nextCursor: null, favoriteIds: new Set<string>() };
      }
      const sellers = await this.repository.sellersTx(tx);
      const found =
        q === undefined
          ? await this.collectTx(tx, query, filter, cursor, sellers, now)
          : await this.collectSearchTx(tx, query, filter, sellers, now, {
              q,
              offset: searchOffset,
              maxHits,
            });
      // F3.14: sayfadaki ürünlerden kullanıcının favorileri (`isFavorite`).
      const favoriteIds = await this.favorites.favoriteProductIdsTx(
        tx,
        tenant.businessId,
        tenant.userId,
        found.items.map((entry) => entry.row.productId),
      );
      return { sellers, ...found, favoriteIds };
    });

    const lang = await this.i18n.language(acceptLanguage);
    const sellerById = new Map(page.sellers.map((seller) => [seller.sellerId, seller]));
    const items: BrowseProductView[] = [];
    for (const entry of page.items) {
      const seller = sellerById.get(entry.row.sellerId);
      if (seller === undefined) continue;
      items.push(await this.view(entry, seller, lang, page.favoriteIds.has(entry.row.productId)));
    }
    return { items, nextCursor: page.nextCursor };
  }

  /**
   * F3.12b ekran seçenekleri: bakılabilecek aktif şubeler (`branch` kapsamlı üye yalnız kendi şubesi)
   * ve aktif bağlantılı toptancılar (DEFINER, R26), ada göre.
   */
  async options(tenant: TenantContext): Promise<BrowseOptions> {
    const branchScoped = tenant.permissions.get('catalog.browse') === 'branch';
    if (branchScoped && tenant.branchId === null) return { branches: [], sellers: [] };
    return await withTenantTx(tenant, async (tx) => {
      const branches = await this.repository.activeBranchesTx(
        tx,
        tenant.businessId,
        branchScoped ? (tenant.branchId ?? undefined) : undefined,
      );
      const sellers = (await this.repository.sellersTx(tx))
        .map((seller) => ({ id: seller.sellerId, name: seller.legalName }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      return { branches, sellers };
    });
  }

  /** Kendi işletmesinin aktif şubesi (aksi 404); `branch` kapsamlı üye yalnız kendi şubesi (403). */
  private async assertBranchTx(tx: Tx, tenant: TenantContext, branchId: string): Promise<void> {
    const status = await this.repository.branchTx(tx, tenant.businessId, branchId);
    if (status !== 'active') throw new DomainError('NOT_FOUND');
    if (tenant.permissions.get('catalog.browse') === 'branch' && tenant.branchId !== branchId) {
      throw new DomainError('PERMISSION_DENIED');
    }
  }

  /**
   * Sayfa: fiyat süzgeci yoksa tek parti. Varsa fiyat hesaplanır ve süzülür; sayfa dolana, kayıt
   * bitene veya `BROWSE_PRICE_FILTER_BATCHES` partiye kadar okunur. İmleç son işlenen satırdır.
   */
  private async collectTx(
    tx: Tx,
    query: BrowseProductsQuery,
    filter: BrowseFilter,
    start: BrowseCursor | undefined,
    sellers: readonly BrowseSellerRow[],
    now: Date,
  ): Promise<{ items: PricedRow[]; nextCursor: string | null }> {
    const currencyBySeller = currencyMap(sellers);
    const items: PricedRow[] = [];
    let cursor = start;
    for (let batch = 1; ; batch += 1) {
      const rows = await this.repository.productsTx(tx, filter, cursor, query.limit + 1);
      const chunk = rows.slice(0, query.limit);
      const hasMore = rows.length > query.limit;
      const prices = await this.prices.buyerPricesTx(
        tx,
        chunk.map((row) => ({ packagingId: row.packagingId, sellerId: row.sellerId })),
        currencyBySeller,
        now,
        query.branchId,
      );
      for (const [index, row] of chunk.entries()) {
        const price = prices.get(row.packagingId);
        if (price === undefined || !inPriceRange(price, query)) continue;
        items.push({ row, price });
        if (items.length === query.limit) {
          const more = hasMore || index < chunk.length - 1;
          return { items, nextCursor: more ? encodeCursor(row) : null };
        }
      }
      const last = chunk.at(-1);
      if (!hasMore || last === undefined) return { items, nextCursor: null };
      if (batch >= BROWSE_PRICE_FILTER_BATCHES) return { items, nextCursor: encodeCursor(last) };
      cursor = { at: last.cursorAt, variantId: last.variantId };
    }
  }

  /**
   * F3.12a2 `q` modu: indeksten uygunluk sırasıyla aday varyantlar (satıcı kümesi sunucuda, aktif
   * bağlantılardan; istemcinin `sellerId`'si yalnız daraltır, R27). Adaylar `buyer_visible_products`
   * ile süzülür (bayat belge, bağlantısız satıcı, pasif kategori düşer), indeks sırası korunur.
   * Fiyat süzgeci ve parti sınırı `collectTx` ile aynı; imleç indeksteki konumdur. Sayfa kısa
   * dönebilir, `nextCursor` devam eder (Müfettiş #95 notu 4).
   */
  private async collectSearchTx(
    tx: Tx,
    query: BrowseProductsQuery,
    filter: BrowseFilter,
    sellers: readonly BrowseSellerRow[],
    now: Date,
    search: { readonly q: string; readonly offset: number; readonly maxHits: number },
  ): Promise<{ items: PricedRow[]; nextCursor: string | null }> {
    const allowed = new Set(sellers.map((seller) => seller.sellerId));
    const sellerIds =
      query.sellerId === undefined ? [...allowed] : query.sellerId.filter((id) => allowed.has(id));
    const currencyBySeller = currencyMap(sellers);
    const items: PricedRow[] = [];
    // Yalnız ь/ъ gibi düşen harflerden oluşan sorgu boş kalır: boş sorgu her belgeyi getirir (N1).
    if (sellerIds.length === 0 || search.q.trim() === '') return { items, nextCursor: null };
    const cursorAt = (offset: number): string | null =>
      offset < search.maxHits ? encodeSearchCursor(search.q, offset) : null;
    let offset = search.offset;
    for (let batch = 1; offset < search.maxHits; batch += 1) {
      const hits = await this.searchIndex({
        q: search.q,
        sellerIds,
        brandId: query.brandId,
        categoryId: query.categoryId,
        offset,
        limit: Math.min(query.limit, search.maxHits - offset),
      });
      if (hits.ids.length === 0) break;
      // DB'ye yalnız istemcinin süzgeci (en çok 50; Müfettiş #97 B1): görünürlük fonksiyonu
      // zaten yalnız bağlı satıcıları döndürür, tam küme yalnız indeks süzgecinde.
      const rows = await this.repository.productsTx(
        tx,
        { ...filter, variantIds: hits.ids },
        undefined,
        hits.ids.length,
      );
      const byVariant = new Map(rows.map((row) => [row.variantId, row]));
      const prices = await this.prices.buyerPricesTx(
        tx,
        rows.map((row) => ({ packagingId: row.packagingId, sellerId: row.sellerId })),
        currencyBySeller,
        now,
        query.branchId,
      );
      for (const [index, variantId] of hits.ids.entries()) {
        const row = byVariant.get(variantId);
        const price = row === undefined ? undefined : prices.get(row.packagingId);
        if (row === undefined || price === undefined || !inPriceRange(price, query)) continue;
        items.push({ row, price });
        if (items.length === query.limit) {
          const more = hits.hasMore || index < hits.ids.length - 1;
          return { items, nextCursor: more ? cursorAt(offset + index + 1) : null };
        }
      }
      offset += hits.ids.length;
      if (!hits.hasMore) break;
      if (batch >= BROWSE_PRICE_FILTER_BATCHES) return { items, nextCursor: cursorAt(offset) };
    }
    return { items, nextCursor: null };
  }

  /** İndeks erişilemezse `503 SEARCH_UNAVAILABLE` (`q`'suz liste etkilenmez). */
  private async searchIndex(
    query: Parameters<ProductSearchIndex['search']>[0],
  ): Promise<Awaited<ReturnType<ProductSearchIndex['search']>>> {
    try {
      return await this.search.search(query);
    } catch (error) {
      const failure = new DomainError('SEARCH_UNAVAILABLE');
      failure.cause = error;
      throw failure;
    }
  }

  private async view(
    entry: PricedRow,
    seller: BrowseSellerRow,
    lang: string,
    isFavorite: boolean,
  ): Promise<BrowseProductView> {
    const { row, price } = entry;
    const imageUrl =
      row.imageBucket === null || row.imageObjectKey === null
        ? null
        : await this.files.objectReadUrl(
            { bucket: row.imageBucket, objectKey: renditionKey(row.imageObjectKey, 'thumb') },
            row.sellerId,
          );
    return {
      productId: row.productId,
      variantId: row.variantId,
      packagingId: row.packagingId,
      sellerId: row.sellerId,
      sellerName: seller.legalName,
      name: pickLocalizedText(row.name, lang) ?? '',
      sku: row.variantSku,
      attributes: row.attributes ?? {},
      brand: row.brandName,
      imageUrl,
      salesUnit: row.unitCode,
      baseQtyPerUnit: qty(row.baseQty),
      minOrderQty: qty(row.minOrderQty),
      orderMultiple: qty(row.orderMultiple),
      price,
      stock: stockDisplay({
        stockMode: seller.stockMode,
        isAvailable: row.isAvailable,
        availableBase: row.availableBase,
        baseQtyPerUnit: row.baseQty,
        lowThreshold: seller.lowStockThreshold,
      }),
      isFavorite,
    };
  }
}
