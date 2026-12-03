// F3.12b perakendeci ürün ekranı yardımcıları (US-032 AC2; V7).
import { describe, expect, it } from 'vitest';
import {
  activeBrowseFilterCount,
  browseCurrency,
  browsePriceDisplay,
  browsePriceErrors,
  browseQueryParams,
  browseSearchText,
  EMPTY_BROWSE_FILTERS,
} from '../browse-view';
import { browseProductsQuerySchema } from '../browse';
import type { ResolvedPriceView } from '../pricing';

const BRANCH = '0195f3b2-0000-7000-8000-000000000001';
const SELLER = '0195f3b2-0000-7000-8000-000000000002';
const CATEGORY = '0195f3b2-0000-7000-8000-000000000003';

const price = (unit: string | null, final: string | null): ResolvedPriceView => ({
  unitPrice: unit === null ? null : { amount: unit, currency: 'AZN' },
  source: unit === null ? 'none' : 'default_list',
  tierDiscountPercent: null,
  branchDiscountPercent: null,
  finalUnitPrice: final === null ? null : { amount: final, currency: 'AZN' },
  vatIncluded: unit === null ? null : true,
  vatRate: unit === null ? null : '18',
});

/** Sorgu nesnesini API'nin göreceği metin biçimine çevirir (şema denetimi için). */
function asQueryString(params: ReturnType<typeof browseQueryParams>) {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      typeof value === 'boolean' ? String(value) : value,
    ]),
  );
}

describe('F3.12b perakendeci ürün ekranı yardımcıları', () => {
  it('F3.12b-AC2 boş süzgeç yalnız şubeyi gönderir; dolu süzgeçler sözleşme şemasından geçer', () => {
    expect(browseQueryParams(BRANCH, EMPTY_BROWSE_FILTERS)).toEqual({ branchId: BRANCH });
    const params = browseQueryParams(BRANCH, {
      q: '  şampun ',
      sellerIds: [SELLER],
      categoryId: CATEGORY,
      brandId: '',
      priceMin: '1,5',
      priceMax: '20',
      inStock: true,
      isNew: true,
      favorites: false,
    });
    expect(params).toEqual({
      branchId: BRANCH,
      q: 'şampun',
      sellerId: [SELLER],
      categoryId: CATEGORY,
      priceMin: '1.5',
      priceMax: '20',
      inStock: true,
      isNew: true,
    });
    expect(browseProductsQuerySchema.safeParse(asQueryString(params)).success).toBe(true);
  });

  it('F3.14-UI "Favorilerim" süzgeci sorguya favorites=true ekler ve sayaca girer', () => {
    const params = browseQueryParams(BRANCH, { ...EMPTY_BROWSE_FILTERS, favorites: true });
    expect(params).toEqual({ branchId: BRANCH, favorites: true });
    expect(browseProductsQuerySchema.safeParse(asQueryString(params)).data).toMatchObject({
      favorites: true,
    });
    expect(activeBrowseFilterCount({ ...EMPTY_BROWSE_FILTERS, favorites: true })).toBe(1);
  });

  it('F3.12b-AC2 fiyat aralığı: geçersiz kutu ve min > max sorguya girmez, alan hatası verir', () => {
    expect(browsePriceErrors({ priceMin: 'abc', priceMax: '' })).toEqual({ priceMin: 'invalid' });
    expect(browsePriceErrors({ priceMin: '10', priceMax: '9.99' })).toEqual({
      priceMax: 'less_than_min',
    });
    expect(browsePriceErrors({ priceMin: '9.5', priceMax: '10' })).toEqual({});
    expect(browsePriceErrors({ priceMin: '010', priceMax: '9' })).toEqual({
      priceMax: 'less_than_min',
    });
    const params = browseQueryParams(BRANCH, {
      ...EMPTY_BROWSE_FILTERS,
      priceMin: '10',
      priceMax: '5',
    });
    expect(params).toEqual({ branchId: BRANCH });
    expect(
      browseQueryParams(BRANCH, { ...EMPTY_BROWSE_FILTERS, priceMin: 'x', priceMax: '5' }),
    ).toEqual({ branchId: BRANCH, priceMax: '5' });
  });

  it('F3.12b-AC3 arama kutusu: 2 karakterden kısa metin gönderilmez, uzun metin kesilir', () => {
    expect(browseSearchText(' ş ')).toBeUndefined();
    expect(browseSearchText('шампунь')).toBe('шампунь');
    expect(browseSearchText('a'.repeat(150))).toHaveLength(100);
  });

  it('F3.12b-AC2 süzgeç sayacı arama kutusunu saymaz; fiyat aralığı tek süzgeç', () => {
    expect(activeBrowseFilterCount(EMPTY_BROWSE_FILTERS)).toBe(0);
    expect(
      activeBrowseFilterCount({
        ...EMPTY_BROWSE_FILTERS,
        q: 'süd',
        sellerIds: [SELLER],
        priceMin: '1',
        priceMax: '2',
        inStock: true,
      }),
    ).toBe(3);
  });

  it('F3.12b-V7 fiyatsız ürün "yok"; indirimde eski fiyat; indirim yoksa tek fiyat', () => {
    expect(browsePriceDisplay(price(null, null))).toEqual({ kind: 'none' });
    expect(browsePriceDisplay(price('20.0000', '20.0000'))).toEqual({
      kind: 'price',
      final: { amount: '20.0000', currency: 'AZN' },
      original: null,
      vatIncluded: true,
    });
    expect(browsePriceDisplay(price('20', '18.5000'))).toMatchObject({
      original: { amount: '20' },
      final: { amount: '18.5000' },
    });
    expect(browseCurrency('AZN')).toEqual({ code: 'AZN', symbol: '₼', decimals: 2 });
    expect(browseCurrency('USD').symbol).toBe('USD');
  });
});
