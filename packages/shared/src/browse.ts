// Perakendecinin ürün listesi (F3.12a, openapi `GET /api/v1/browse/products`, US-032, US-033).
// Sorgu şeması API'de doğrulanır; web (F3.12b) ve mobil (F3.12c) aynı türleri kullanır.
import { z } from 'zod';
import { UNIT_PRICE_PATTERN, type ResolvedPriceView } from './pricing';
import type { StockDisplay } from './stock';

/** Sayfa başına en fazla kayıt (openapi `Limit`). */
export const BROWSE_PAGE_MAX = 100;
export const BROWSE_PAGE_DEFAULT = 20;
/** `sellerId` süzgecinde en fazla satıcı. */
export const BROWSE_SELLER_FILTER_MAX = 50;
/** Arama metni sınırları (kırpıldıktan sonra). */
export const BROWSE_QUERY_MIN = 2;
export const BROWSE_QUERY_MAX = 100;
/** GTIN-8/12/13/14. */
export const BROWSE_GTIN_PATTERN = /^[0-9]{8,14}$/;

const uuid = z.uuid();

const booleanParam = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();

/** Sorgu dizesindeki tekil veya tekrarlı değer (`sellerId=a&sellerId=b`) → dizi. */
const sellerIds = z.preprocess(
  (value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]),
  z.array(uuid).min(1).max(BROWSE_SELLER_FILTER_MAX).optional(),
);

const price = z.string().regex(UNIT_PRICE_PATTERN).optional();

export const browseProductsQuerySchema = z
  .strictObject({
    branchId: uuid,
    /** Metin arama (F3.12a2, US-032 AC3): kırpılır; boşsa yok sayılır; en az 2 karakter. */
    q: z
      .string()
      .max(BROWSE_QUERY_MAX)
      .transform((value) => value.trim())
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
    gtin: z.string().regex(BROWSE_GTIN_PATTERN).optional(),
    sellerId: sellerIds,
    categoryId: uuid.optional(),
    brandId: uuid.optional(),
    priceMin: price,
    priceMax: price,
    inStock: booleanParam,
    isNew: booleanParam,
    purchasedBefore: booleanParam,
    favorites: booleanParam,
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(BROWSE_PAGE_MAX).default(BROWSE_PAGE_DEFAULT),
  })
  .superRefine((query, ctx) => {
    if (query.q !== undefined && query.q.length < BROWSE_QUERY_MIN) {
      ctx.addIssue({ code: 'custom', path: ['q'], message: 'too_short' });
    }
    if (
      query.priceMin !== undefined &&
      query.priceMax !== undefined &&
      Number(query.priceMin) > Number(query.priceMax)
    ) {
      ctx.addIssue({ code: 'custom', path: ['priceMax'], message: 'less_than_min' });
    }
  });

export type BrowseProductsQuery = z.infer<typeof browseProductsQuerySchema>;

/** openapi `BrowseProduct`: perakendeci bakışı, alan listesi sabit (R26). */
export interface BrowseProductView {
  readonly productId: string;
  readonly variantId: string;
  readonly packagingId: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly name: string;
  readonly sku: string;
  readonly attributes: Readonly<Record<string, string | number | boolean>>;
  readonly brand: string | null;
  readonly imageUrl: string | null;
  readonly salesUnit: string;
  readonly baseQtyPerUnit: string;
  readonly minOrderQty: string;
  readonly orderMultiple: string;
  readonly price: ResolvedPriceView;
  readonly stock: StockDisplay;
  readonly isFavorite: boolean;
}

export interface BrowseProductPage {
  readonly items: readonly BrowseProductView[];
  readonly nextCursor: string | null;
}

/** openapi `BrowseOptions` (F3.12b): ürün ekranının şube ve toptancı seçenekleri. */
export interface BrowseOption {
  readonly id: string;
  readonly name: string;
}

export interface BrowseOptions {
  readonly branches: readonly BrowseOption[];
  readonly sellers: readonly BrowseOption[];
}
