// Perakendecinin ürün ekranı (F3.12b web; F3.12c mobil aynı yardımcıları kullanır; US-032).
// Ekrandaki süzgeç durumu → `GET /browse/products` sorgusu, fiyat gösterimi ve süzgeç sayacı.
// Sunucu her şeyi yeniden doğrular (browseProductsQuerySchema); burada yalnız ekranın kendi hataları.
import { BROWSE_QUERY_MAX, BROWSE_QUERY_MIN } from './browse';
import type { CurrencyFormat } from './format';
import { type MoneyView, type ResolvedPriceView, UNIT_PRICE_PATTERN } from './pricing';

/** Ekrandaki süzgeçler (şube ayrı tutulur: zorunlu bağlamdır, süzgeç değildir). */
export interface BrowseFilters {
  readonly q: string;
  readonly sellerIds: readonly string[];
  readonly categoryId: string;
  readonly brandId: string;
  readonly priceMin: string;
  readonly priceMax: string;
  readonly inStock: boolean;
  readonly isNew: boolean;
  /** F3.14: yalnız kullanıcının favori ürünleri (US-045 AC2). */
  readonly favorites: boolean;
}

export const EMPTY_BROWSE_FILTERS: BrowseFilters = {
  q: '',
  sellerIds: [],
  categoryId: '',
  brandId: '',
  priceMin: '',
  priceMax: '',
  inStock: false,
  isNew: false,
  favorites: false,
};

export type BrowsePriceError = 'invalid' | 'less_than_min';

/** Fiyat aralığı kutularının hatası (alan → neden); boşsa sorgu gönderilebilir. */
export function browsePriceErrors(
  filters: Pick<BrowseFilters, 'priceMin' | 'priceMax'>,
): Partial<Record<'priceMin' | 'priceMax', BrowsePriceError>> {
  const min = normalizePrice(filters.priceMin);
  const max = normalizePrice(filters.priceMax);
  const errors: Partial<Record<'priceMin' | 'priceMax', BrowsePriceError>> = {};
  if (min !== '' && !UNIT_PRICE_PATTERN.test(min)) errors.priceMin = 'invalid';
  if (max !== '' && !UNIT_PRICE_PATTERN.test(max)) errors.priceMax = 'invalid';
  if (errors.priceMin === undefined && errors.priceMax === undefined && min !== '' && max !== '') {
    if (compareDecimal(min, max) > 0) errors.priceMax = 'less_than_min';
  }
  return errors;
}

/** Virgüllü yazım ("12,5") noktaya çevrilir; boşluk atılır. */
function normalizePrice(value: string): string {
  return value.trim().replace(',', '.');
}

/** İki negatif olmayan ondalık metni karşılaştırır (number'a çevirmeden; para kuralı). */
function compareDecimal(a: string, b: string): number {
  const [aw = '0', af = ''] = a.split('.');
  const [bw = '0', bf = ''] = b.split('.');
  const wa = aw.replace(/^0+(?=\d)/, '');
  const wb = bw.replace(/^0+(?=\d)/, '');
  if (wa.length !== wb.length) return wa.length - wb.length;
  if (wa !== wb) return wa < wb ? -1 : 1;
  const width = Math.max(af.length, bf.length);
  const fa = af.padEnd(width, '0');
  const fb = bf.padEnd(width, '0');
  if (fa === fb) return 0;
  return fa < fb ? -1 : 1;
}

/** Arama kutusu sorguya girer mi (kırpılmış en az 2 karakter; fazlası kesilir). */
export function browseSearchText(q: string): string | undefined {
  const text = q.trim().slice(0, BROWSE_QUERY_MAX);
  return text.length >= BROWSE_QUERY_MIN ? text : undefined;
}

export interface BrowseQueryParams {
  branchId: string;
  q?: string;
  sellerId?: string[];
  categoryId?: string;
  brandId?: string;
  priceMin?: string;
  priceMax?: string;
  inStock?: boolean;
  isNew?: boolean;
  favorites?: boolean;
  /** F3.13 barkod modu (mobil): yalnız `branchId` ile birlikte gönderilir. */
  gtin?: string;
}

/** Süzgeç → sorgu; yalnız dolu ve geçerli alanlar (geçersiz fiyat kutusu sorguya girmez). */
export function browseQueryParams(branchId: string, filters: BrowseFilters): BrowseQueryParams {
  const errors = browsePriceErrors(filters);
  const params: BrowseQueryParams = { branchId };
  const q = browseSearchText(filters.q);
  if (q !== undefined) params.q = q;
  if (filters.sellerIds.length > 0) params.sellerId = [...filters.sellerIds];
  if (filters.categoryId !== '') params.categoryId = filters.categoryId;
  if (filters.brandId !== '') params.brandId = filters.brandId;
  const min = normalizePrice(filters.priceMin);
  const max = normalizePrice(filters.priceMax);
  const rangeOk = errors.priceMax !== 'less_than_min';
  if (min !== '' && errors.priceMin === undefined && rangeOk) params.priceMin = min;
  if (max !== '' && errors.priceMax === undefined) params.priceMax = max;
  if (filters.inStock) params.inStock = true;
  if (filters.isNew) params.isNew = true;
  if (filters.favorites) params.favorites = true;
  return params;
}

/** Panelde seçili süzgeç sayısı (arama kutusu hariç; fiyat aralığı tek süzgeç). */
export function activeBrowseFilterCount(filters: BrowseFilters): number {
  let count = 0;
  if (filters.sellerIds.length > 0) count += 1;
  if (filters.categoryId !== '') count += 1;
  if (filters.brandId !== '') count += 1;
  if (filters.priceMin.trim() !== '' || filters.priceMax.trim() !== '') count += 1;
  if (filters.inStock) count += 1;
  if (filters.isNew) count += 1;
  if (filters.favorites) count += 1;
  return count;
}

export type BrowsePriceDisplay =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'price';
      readonly final: MoneyView;
      /** İndirim varsa indirimsiz birim fiyat (üstü çizili); yoksa null. */
      readonly original: MoneyView | null;
      readonly vatIncluded: boolean | null;
    };

/** Kartta gösterilecek fiyat (V7: fiyatsız ürün "Qiymət yoxdur"; indirimde eski fiyat üstü çizili). */
export function browsePriceDisplay(price: ResolvedPriceView): BrowsePriceDisplay {
  if (price.finalUnitPrice === null) return { kind: 'none' };
  const original =
    price.unitPrice !== null &&
    compareDecimal(price.unitPrice.amount, price.finalUnitPrice.amount) > 0
      ? price.unitPrice
      : null;
  return { kind: 'price', final: price.finalUnitPrice, original, vatIncluded: price.vatIncluded };
}

/**
 * Para birimi gösterim bilgisi. MVP'de toptancılar AZN ile çalışır (ülke varsayılanı); başka kod
 * gelirse sembol yerine kodun kendisi ve 2 hane kullanılır.
 */
export function browseCurrency(code: string): CurrencyFormat {
  return code === 'AZN' ? { code, symbol: '₼', decimals: 2 } : { code, symbol: code, decimals: 2 };
}
