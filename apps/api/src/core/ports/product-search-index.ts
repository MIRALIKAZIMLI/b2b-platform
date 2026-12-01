// Ürün arama indeksi portu (F3.12a2, ADR-0011; US-032 AC3; R26, R27). Uygulaması Meilisearch
// (`infrastructure/search`); testler bellek içi sahte uygulama verebilir.
// İndeks yalnız ADAY varyant bulur: dönen kimlikler her istekte `buyer_visible_products` ile
// veritabanında yeniden süzülür; ad, fiyat, stok ve görsel oradan gelir. Belgede fiyat, stok,
// müşteri, fiyat listesi ve görünürlük kuralı YOKTUR (sabit alan listesi, F3.12a2-DOC).

/** İndeks belgesinin alanları: sabit izin listesi. */
export const PRODUCT_SEARCH_DOCUMENT_KEYS = [
  'id',
  'productId',
  'sellerId',
  'brandId',
  'categoryPath',
  'names',
  'brand',
  'sku',
  'attributeValues',
] as const;

/** Bir varyant = bir belge (S1 = A: listede her varyant tek satır). Metin alanları katlanmış. */
export interface ProductSearchDocument {
  /** Varyant kimliği. */
  readonly id: string;
  readonly productId: string;
  readonly sellerId: string;
  readonly brandId: string | null;
  /** Kategori ve bütün üstleri (alt kategori süzgeci). */
  readonly categoryPath: readonly string[];
  /** Ürün adı, her dil (az, ru, tr) ayrı. */
  readonly names: readonly string[];
  readonly brand: string | null;
  readonly sku: string;
  readonly attributeValues: readonly string[];
}

export type ProductSearchWriter = (documents: readonly ProductSearchDocument[]) => Promise<void>;

/**
 * Arama. `sellerIds` sunucuda perakendecinin aktif bağlantılarından kurulur (R27); boş dizi = sonuç
 * yok. `q` katlanmış metindir. Sıra metin uygunluğudur.
 */
export interface ProductSearchQuery {
  readonly q: string;
  readonly sellerIds: readonly string[];
  readonly brandId: string | undefined;
  readonly categoryId: string | undefined;
  readonly offset: number;
  readonly limit: number;
}

export interface ProductSearchHits {
  /** Varyant kimlikleri, uygunluk sırasıyla. */
  readonly ids: readonly string[];
  readonly hasMore: boolean;
}

export abstract class ProductSearchIndex {
  /** Süzgeçli arama; indeks henüz yoksa boş sonuç. */
  abstract search(query: ProductSearchQuery): Promise<ProductSearchHits>;
  /** Belgeleri ekler veya tümüyle değiştirir (aynı `id`). İşlem bitene kadar bekler. */
  abstract upsert(documents: readonly ProductSearchDocument[]): Promise<void>;
  /** Kimlikleri indeksten siler; olmayan kimlik hata değildir. */
  abstract remove(ids: readonly string[]): Promise<void>;
  /** Kesintisiz tam yeniden kurma (geçici indeks + takas); `fill` hata verirse canlı indeks değişmez. */
  abstract rebuild(fill: (write: ProductSearchWriter) => Promise<void>): Promise<void>;
}
