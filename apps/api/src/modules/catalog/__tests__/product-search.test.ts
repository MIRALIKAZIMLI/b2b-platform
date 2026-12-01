// F3.12a2 ürün arama indeksi birim testleri: harf çevirisi (US-032 AC3), belge alanları (sabit,
// fiyat/stok yok), Meilisearch süzgeci (R27) ve `catalog` kuyruğu yönlendirmesi.
import { describe, expect, it, vi } from 'vitest';
import { PRODUCT_SEARCH_DOCUMENT_KEYS } from '../../../core/ports/product-search-index';
import { productSearchFilter } from '../../../infrastructure/search/meili-product-search-index';
import { CatalogProcessor } from '../catalog.processor';
import { toProductSearchDocument } from '../search/product-search-indexer';
import { foldSearchText } from '../search/search-text';

const SELLER = '01a23180-7af3-73eb-9a31-834d149ade07';
const BRAND = '01a23180-7cf3-76d6-8ba2-9e9d37184381';
const CATEGORY = '0f0f0f0f-0000-4000-8000-000000000001';
const PRODUCT = '0f0f0f0f-0000-4000-8000-000000000002';

describe('F3.12a2 ürün arama', () => {
  it('F3.12a2-AC3 Kiril harfler Azerbaycan Latin karşılığına iner; Latin metin değişmez', () => {
    expect(foldSearchText('шампунь')).toBe('şampun');
    expect(foldSearchText('Шампунь 400 мл')).toBe('şampun 400 ml');
    expect(foldSearchText('Гель для душа')).toBe('gel dlya duşa');
    expect(foldSearchText('Чай хлеб ёжик')).toBe('çay xleb yojik');
    expect(foldSearchText('Әлма ҹөрәк ғоз һүл')).toBe('əlma cörək ğoz hül');
    expect(foldSearchText('Şampun Çay İçki')).toBe('Şampun Çay İçki');
    expect(foldSearchText('Шампунь şampun')).toBe('şampun şampun');
  });

  it('F3.12a2-DOC belge alanları sabit; fiyat, stok, görünürlük yok; metin katlanmış', () => {
    const document = toProductSearchDocument({
      variantId: PRODUCT,
      productId: PRODUCT,
      sellerId: SELLER,
      indexable: true,
      name: { az: 'Şampun', ru: 'Шампунь', tr: '' },
      brandId: BRAND,
      brandName: 'Дуру',
      variantSku: 'SKU-1',
      attributes: { volume_ml: 400, aroma: 'Лаванда', organic: true },
      categoryPath: [CATEGORY],
    });
    expect(Object.keys(document).sort()).toEqual([...PRODUCT_SEARCH_DOCUMENT_KEYS].sort());
    expect(document).toEqual({
      id: PRODUCT,
      productId: PRODUCT,
      sellerId: SELLER,
      brandId: BRAND,
      categoryPath: [CATEGORY],
      names: ['Şampun', 'şampun'],
      brand: 'duru',
      sku: 'SKU-1',
      attributeValues: ['400', 'lavanda'],
    });
  });

  it('F3.12a2-ISO süzgeç satıcı kümesini her zaman taşır; UUID olmayan değer reddedilir', () => {
    const base = { q: 'x', offset: 0, limit: 10, brandId: undefined, categoryId: undefined };
    expect(productSearchFilter({ ...base, sellerIds: [SELLER] })).toEqual([
      `sellerId IN ["${SELLER}"]`,
    ]);
    expect(
      productSearchFilter({ ...base, sellerIds: [SELLER], brandId: BRAND, categoryId: CATEGORY }),
    ).toEqual([
      `sellerId IN ["${SELLER}"]`,
      `brandId = "${BRAND}"`,
      `categoryPath = "${CATEGORY}"`,
    ]);
    expect(() => productSearchFilter({ ...base, sellerIds: ['" OR 1=1'] })).toThrow();
  });

  it('F3.12a2-IDX catalog kuyruğu: olay belgeyi yeniler, gece işi yeniden kurar', async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const run = vi.fn(() => Promise.resolve({ status: 'done' as const, indexed: 3 }));
    const processor = new CatalogProcessor(
      { run: vi.fn() },
      { info: vi.fn(), warn: vi.fn() },
      { refresh },
      { run },
    );
    await processor.process({
      name: 'product.search_changed',
      data: { businessIds: [SELLER], payload: { productId: PRODUCT } },
    });
    expect(refresh).toHaveBeenCalledWith([PRODUCT]);
    await processor.process({ name: 'catalog.search_reindex', data: {} });
    expect(run).toHaveBeenCalledOnce();
  });
});
