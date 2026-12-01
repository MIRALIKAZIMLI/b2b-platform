// Perakendecinin ürün listesi (F3.12a; US-032 AC1, AC2, AC4; R26, R30). Akış: şube denetimi →
// bağlı satıcılar → görünür varyantlar (DEFINER, sabit kolonlar) → fiyat (pricing portu, aynı
// `PriceResolver` çekirdeği) → fiyat aralığı sayfa içinde → görsel adresi işlem dışında.
import { Inject, Injectable } from '@nestjs/common';
import {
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
import type { TenantContext } from '../../core/tenant-context';
import { FilesService } from '../files';
import { I18nService } from '../i18n';
import { SettingsService } from '../settings';
import { BROWSE_PRICE_PORT, type BrowsePricePort } from './browse-price.port';
import {
  type BrowseCursor,
  type BrowseFilter,
  type BrowseProductRow,
  BrowseRepository,
  type BrowseSellerRow,
} from './browse.repository';
import { renditionKey } from './product-image-keys';

/** Fiyat süzgecinde bir istekte okunan en çok parti (kart K3); sonra `nextCursor` ile devam. */
export const BROWSE_PRICE_FILTER_BATCHES = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

function invalidCursor(): DomainError {
  return new DomainError('VALIDATION_FAILED', { cursor: ['invalid'] });
}

function encodeCursor(row: BrowseProductRow): string {
  return Buffer.from(`${row.cursorAt}|${row.variantId}`).toString('base64url');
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
  ) {}

  async list(
    tenant: TenantContext,
    query: BrowseProductsQuery,
    acceptLanguage: string | undefined,
  ): Promise<BrowseProductPage> {
    const cursor = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const now = this.clock.now();
    const newDays = query.isNew === true ? await this.settings.get('catalog.new_product_days') : 0;
    const filter: BrowseFilter = {
      sellerIds: query.sellerId,
      categoryId: query.categoryId,
      brandId: query.brandId,
      gtin: query.gtin,
      newSince: query.isNew === true ? new Date(now.getTime() - newDays * DAY_MS) : undefined,
      inStock: query.inStock,
    };

    const page = await withTenantTx(tenant, async (tx) => {
      await this.assertBranchTx(tx, tenant, query.branchId);
      // V1 / F3.14: sipariş ve favori kaydı henüz yok; süzgeç doğru olarak boş döner.
      if (query.purchasedBefore === true || query.favorites === true) {
        return { sellers: [], items: [], nextCursor: null };
      }
      const sellers = await this.repository.sellersTx(tx);
      const found = await this.collectTx(tx, query, filter, cursor, sellers, now);
      return { sellers, ...found };
    });

    const lang = await this.i18n.language(acceptLanguage);
    const sellerById = new Map(page.sellers.map((seller) => [seller.sellerId, seller]));
    const items: BrowseProductView[] = [];
    for (const entry of page.items) {
      const seller = sellerById.get(entry.row.sellerId);
      if (seller === undefined) continue;
      items.push(await this.view(entry, seller, lang));
    }
    return { items, nextCursor: page.nextCursor };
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
    const currencyBySeller = new Map(
      sellers.flatMap((seller) =>
        seller.currencyCode === null ? [] : [[seller.sellerId, seller.currencyCode] as const],
      ),
    );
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

  private async view(
    entry: PricedRow,
    seller: BrowseSellerRow,
    lang: string,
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
      isFavorite: false,
    };
  }
}
