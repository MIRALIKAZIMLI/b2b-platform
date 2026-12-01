// Ürün arama indeksini veritabanından besler (F3.12a2, ADR-0011; R27).
// - refresh: olay gelen ürünlerin varyant belgelerini DEFINER fonksiyondan yeniden okur; ürün ve
//   varyant `active` ise yazar, değilse siler. Olay yükündeki bilgiye güvenmez (idempotent).
//   Yeniden indeksleme sürüyorsa kimlik önce kirli kümeye eklenir (Müfettiş 15 M1 kalıbı).
// - rebuild: tüm `active` ürünleri sayfa sayfa yeni indekse yazar ve takas eder.
// Belge alanları sabittir (`PRODUCT_SEARCH_DOCUMENT_KEYS`); fiyat, stok, görünürlük yazılmaz.
import { Inject, Injectable } from '@nestjs/common';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { RebuildTracker, type RebuildTrackerRedis } from '../../../infrastructure/search';
import { withSystemTx } from '../../../core/db';
import {
  type ProductSearchDocument,
  ProductSearchIndex,
} from '../../../core/ports/product-search-index';
import {
  PRODUCT_SEARCH_REINDEX_DIRTY_KEY,
  PRODUCT_SEARCH_REINDEX_LOCK_KEY,
} from './product-search-events';
import { type ProductSearchRow, ProductSearchRepository } from './product-search.repository';
import { foldSearchText } from './search-text';

@Injectable()
export class ProductSearchRebuildTracker extends RebuildTracker {
  constructor(@Inject(REDIS_CLIENT) redis: RebuildTrackerRedis) {
    super(redis, PRODUCT_SEARCH_REINDEX_LOCK_KEY, PRODUCT_SEARCH_REINDEX_DIRTY_KEY);
  }
}

function texts(values: readonly unknown[]): string[] {
  return values.flatMap((value) =>
    (typeof value === 'string' && value.trim() !== '') || typeof value === 'number'
      ? [foldSearchText(String(value))]
      : [],
  );
}

/** Satır → indeks belgesi (sabit alanlar; metinler katlanmış). */
export function toProductSearchDocument(row: ProductSearchRow): ProductSearchDocument {
  return {
    id: row.variantId,
    productId: row.productId,
    sellerId: row.sellerId,
    brandId: row.brandId,
    categoryPath: [...row.categoryPath],
    names: texts(Object.values(row.name)),
    brand: row.brandName === null ? null : foldSearchText(row.brandName),
    sku: row.variantSku,
    attributeValues: texts(Object.values(row.attributes ?? {})),
  };
}

export interface ProductRebuildResult {
  readonly indexed: number;
}

@Injectable()
export class ProductSearchIndexer {
  constructor(
    @Inject(ProductSearchIndex) private readonly index: ProductSearchIndex,
    @Inject(ProductSearchRepository) private readonly repository: ProductSearchRepository,
    @Inject(ProductSearchRebuildTracker)
    private readonly tracker: Pick<RebuildTracker, 'markIfRebuilding'>,
  ) {}

  /** `track: false` yalnız rebuild'in takas sonrası yeniden işlemesi içindir. */
  async refresh(
    productIds: readonly string[],
    options: { readonly track?: boolean } = {},
  ): Promise<void> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return;
    // Belge okunmadan önce: takastan önce kaybolabilecek her yazımın kimliği kümede olsun.
    if (options.track !== false) await this.tracker.markIfRebuilding(ids);
    const rows = await withSystemTx((tx) => this.repository.documentsTx(tx, ids));
    await this.index.upsert(rows.filter((row) => row.indexable).map(toProductSearchDocument));
    await this.index.remove(rows.filter((row) => !row.indexable).map((row) => row.variantId));
  }

  async rebuild(batchSize: number): Promise<ProductRebuildResult> {
    let indexed = 0;
    await this.index.rebuild(async (write) => {
      let after: string | null = null;
      for (;;) {
        const cursor: string | null = after;
        const ids: string[] = await withSystemTx((tx) =>
          this.repository.pageTx(tx, cursor, batchSize),
        );
        if (ids.length === 0) break;
        const rows = await withSystemTx((tx) => this.repository.documentsTx(tx, ids));
        const documents = rows.filter((row) => row.indexable).map(toProductSearchDocument);
        await write(documents);
        indexed += documents.length;
        after = ids[ids.length - 1] ?? null;
        if (ids.length < batchSize) break;
      }
    });
    return { indexed };
  }
}
