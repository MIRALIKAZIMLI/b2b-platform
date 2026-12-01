// Meilisearch `products` indeksi (F3.12a2, ADR-0011; R27). Ortak işlemler `MeiliIndexStore`'da.
import type { Settings } from 'meilisearch';
import type { Clock } from '../../core/clock';
import {
  type ProductSearchDocument,
  type ProductSearchHits,
  ProductSearchIndex,
  type ProductSearchQuery,
  type ProductSearchWriter,
} from '../../core/ports/product-search-index';
import { type MeiliOptions, MeiliIndexStore, quotedId } from './meili-index-store';

export const PRODUCT_SEARCH_INDEX_UID = 'products';

/**
 * Aranan: ad (her dil), marka, SKU, özellik değerleri (kart K2); sıra Meilisearch varsayılan
 * uygunluk kuralları (K1). Süzgeç: satıcı (R27), marka, kategori yolu. Fiyat/stok alanı yoktur.
 */
export const PRODUCT_SEARCH_SETTINGS: Settings = {
  searchableAttributes: ['names', 'brand', 'sku', 'attributeValues'],
  filterableAttributes: ['sellerId', 'brandId', 'categoryPath'],
  sortableAttributes: [],
  displayedAttributes: ['*'],
  // SKU kod olarak eşleşir; yazım hatası toleransı yalnız metin alanlarında.
  typoTolerance: { disableOnAttributes: ['sku'] },
};

/** `ProductSearchQuery` → Meilisearch filtre ifadeleri (VE). Değerler yalnız UUID. */
export function productSearchFilter(query: ProductSearchQuery): string[] {
  const filters = [`sellerId IN [${query.sellerIds.map(quotedId).join(', ')}]`];
  if (query.brandId !== undefined) filters.push(`brandId = ${quotedId(query.brandId)}`);
  if (query.categoryId !== undefined) filters.push(`categoryPath = ${quotedId(query.categoryId)}`);
  return filters;
}

export class MeiliProductSearchIndex extends ProductSearchIndex {
  private readonly store: MeiliIndexStore<ProductSearchDocument>;

  constructor(options: MeiliOptions, clock: Clock) {
    super();
    this.store = new MeiliIndexStore(
      options,
      PRODUCT_SEARCH_INDEX_UID,
      PRODUCT_SEARCH_SETTINGS,
      clock,
    );
  }

  get uid(): string {
    return this.store.uid;
  }

  async search(query: ProductSearchQuery): Promise<ProductSearchHits> {
    // R27: satıcı kümesi boşsa indekse hiç gidilmez.
    if (query.sellerIds.length === 0) return { ids: [], hasMore: false };
    return await this.store.searchIds(query.q, {
      filter: productSearchFilter(query),
      offset: query.offset,
      limit: query.limit,
      // Sorgudaki her kelime eşleşmeli (az sonuç, kesin eşleşme; kart K1).
      matchingStrategy: 'all',
    });
  }

  async upsert(documents: readonly ProductSearchDocument[]): Promise<void> {
    await this.store.upsert(documents);
  }

  async remove(ids: readonly string[]): Promise<void> {
    await this.store.remove(ids);
  }

  async rebuild(fill: (write: ProductSearchWriter) => Promise<void>): Promise<void> {
    await this.store.rebuild(fill);
  }
}
