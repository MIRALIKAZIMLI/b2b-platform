// Şube fiyatı ve şube indirimi (F3.8; US-036 AC1–AC2, D3, ADR-0019; openapi `pricing` etiketi).
// Kullanıcı kararları: S1 = A (bir ürüne birden çok kural uyarsa en büyük yüzde, toplanmaz), S2 = A
// (kategori kuralı alt kategorileri kapsar), S3 = A (`feature.branch_pricing` hem şube fiyatını hem
// indirimi kapsar), S4 = A (başlangıç/bitiş günü isteğe bağlı), S5 = A (hak kaybında var olanlar
// çalışır, yalnız yazım kapanır).
import { z } from 'zod';

export const BRANCH_DISCOUNT_TARGETS = ['all', 'brand', 'category'] as const;
export type BranchDiscountTarget = (typeof BRANCH_DISCOUNT_TARGETS)[number];

/** Kuralın `now` anındaki durumu (ekranda rozet). */
export const BRANCH_DISCOUNT_STATES = ['scheduled', 'active', 'expired'] as const;
export type BranchDiscountState = (typeof BRANCH_DISCOUNT_STATES)[number];

/** İndirim yüzdesi `numeric(5,2)`: 0 < x ≤ 100, en çok 2 ondalık (data-model `branch_discounts`). */
export const BRANCH_DISCOUNT_PERCENT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;

export const branchDiscountPercentSchema = z
  .string()
  .regex(BRANCH_DISCOUNT_PERCENT_PATTERN)
  .refine(
    (value) => {
      const parsed = Number.parseFloat(value);
      return parsed > 0 && parsed <= 100;
    },
    { message: 'percent_out_of_range' },
  );

/**
 * `POST /branch-discounts` (US-036 AC2). Hedef `brand` ise `brandId`, `category` ise `categoryId`
 * zorunlu; diğeri verilemez. Günler toptancının saat diliminde: `validFrom` verilmezse hemen, verilirse
 * yarın veya sonrası 00:00; `validTo` son gün (dahil), verilmezse süresiz.
 */
export const branchDiscountCreateSchema = z
  .object({
    buyerId: z.uuid(),
    branchId: z.uuid(),
    target: z.enum(BRANCH_DISCOUNT_TARGETS),
    brandId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    percent: branchDiscountPercentSchema,
    validFrom: z.iso.date().optional(),
    validTo: z.iso.date().nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const needsBrand = value.target === 'brand';
    const needsCategory = value.target === 'category';
    if (needsBrand !== (value.brandId !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['brandId'],
        message: needsBrand ? 'required' : 'not_allowed',
      });
    }
    if (needsCategory !== (value.categoryId !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: needsCategory ? 'required' : 'not_allowed',
      });
    }
  });
export type BranchDiscountCreate = z.infer<typeof branchDiscountCreateSchema>;

/** `PATCH /branch-discounts/{id}`: yalnız yüzde ve bitiş günü (hedef, şube, başlangıç değişmez). */
export const branchDiscountUpdateSchema = z
  .object({
    percent: branchDiscountPercentSchema.optional(),
    validTo: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'empty_update' });
export type BranchDiscountUpdate = z.infer<typeof branchDiscountUpdateSchema>;

/** `GET /branch-discounts`: bir perakendecinin (isteğe bağlı tek şubesinin) kuralları. */
export const branchDiscountsQuerySchema = z
  .object({
    buyerId: z.uuid(),
    branchId: z.uuid().optional(),
  })
  .strict();
export type BranchDiscountsQuery = z.infer<typeof branchDiscountsQuerySchema>;

/** `GET /branch-pricing`: perakendecinin şubeleri ve şube fiyatlandırma durumu. */
export const branchPricingQuerySchema = z.object({ buyerId: z.uuid() }).strict();
export type BranchPricingQuery = z.infer<typeof branchPricingQuerySchema>;

/** openapi `BranchDiscount`. */
export interface BranchDiscountView {
  readonly id: string;
  readonly buyerId: string;
  readonly branchId: string;
  readonly target: BranchDiscountTarget;
  readonly brandId: string | null;
  readonly brandName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: Record<string, string> | null;
  readonly percent: string;
  readonly validFrom: string;
  /** Hariç sınır (son günün ertesi 00:00); `null` = süresiz. */
  readonly validTo: string | null;
  readonly state: BranchDiscountState;
}

export interface BranchDiscountPage {
  readonly items: readonly BranchDiscountView[];
}

/** openapi `BuyerBranch` (R31: yalnız ad, bölge, durum). */
export interface BuyerBranchView {
  readonly id: string;
  readonly name: string;
  readonly regionId: string;
  readonly status: 'active' | 'inactive';
}

/** openapi `BranchPricing`. */
export interface BranchPricingView {
  /** Bağlantıda şube fiyatı açık mı (P4/P5). */
  readonly branchPricingEnabled: boolean;
  /** Toptancının planında `feature.branch_pricing` var mı; yoksa yazım kapalı (S3, S5 = A). */
  readonly entitled: boolean;
  readonly branches: readonly BuyerBranchView[];
}

/** Kuralın `now` anındaki durumu; `validTo` hariç sınır. */
export function branchDiscountState(
  validFrom: Date,
  validTo: Date | null,
  now: Date,
): BranchDiscountState {
  if (validFrom.getTime() > now.getTime()) return 'scheduled';
  if (validTo !== null && validTo.getTime() <= now.getTime()) return 'expired';
  return 'active';
}

// ---- F3.8b web formu (şube indirimi ekle / değiştir) ----

/** Formda hata gösterilen alanlar. */
export type BranchDiscountFormField =
  'brandId' | 'categoryId' | 'percent' | 'validFrom' | 'validTo';

export interface BranchDiscountFormInput {
  readonly target: BranchDiscountTarget;
  readonly brandId: string;
  readonly categoryId: string;
  /** Kullanıcının yazdığı yüzde; virgül kabul edilir. */
  readonly percent: string;
  /** `''` = hemen (S4 = A); aksi `YYYY-MM-DD`, en erken yarın (sunucu toptancının saatinde denetler). */
  readonly startDay: string;
  /** `''` = süresiz; aksi son gün (dahil). */
  readonly endDay: string;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Formun ürettiği gövde (openapi `BranchDiscountInput`; verilmeyen alan hiç yok). */
export interface BranchDiscountCreateBody {
  readonly buyerId: string;
  readonly branchId: string;
  readonly target: BranchDiscountTarget;
  readonly brandId?: string;
  readonly categoryId?: string;
  readonly percent: string;
  readonly validFrom?: string;
  readonly validTo?: string;
}

/** openapi `BranchDiscountUpdate` (form her iki alanı da gönderir). */
export interface BranchDiscountUpdateBody {
  readonly percent: string;
  readonly validTo: string | null;
}

/** Alan → hata nedeni (`invalid` istemci, aksi sunucunun `details` nedeni). */
export type BranchDiscountFieldErrors = Partial<
  Record<BranchDiscountFormField, string | undefined>
>;

/** Yüzde metnini sunucu biçimine çevirir (`2,5` → `2.5`); geçersizse `undefined`. */
export function normalizeDiscountPercent(input: string): string | undefined {
  const value = input.trim().replace(',', '.');
  return branchDiscountPercentSchema.safeParse(value).success ? value : undefined;
}

function dayErrors(startDay: string, endDay: string): BranchDiscountFormField[] {
  const invalid: BranchDiscountFormField[] = [];
  if (startDay !== '' && !DAY_PATTERN.test(startDay)) invalid.push('validFrom');
  if (endDay !== '' && !DAY_PATTERN.test(endDay)) invalid.push('validTo');
  else if (endDay !== '' && startDay !== '' && DAY_PATTERN.test(startDay) && endDay < startDay) {
    invalid.push('validTo');
  }
  return invalid;
}

/**
 * `POST /branch-discounts` gövdesi. Yalnız hedefin istediği kimlik gönderilir; boş günler
 * gönderilmez (hemen / süresiz). "Bugün mü, geçmiş mi" kararını sunucu verir (`422`).
 */
export function branchDiscountCreateBody(
  buyerId: string,
  branchId: string,
  input: BranchDiscountFormInput,
):
  | { readonly ok: true; readonly body: BranchDiscountCreateBody }
  | { readonly ok: false; readonly invalid: readonly BranchDiscountFormField[] } {
  const invalid: BranchDiscountFormField[] = [];
  if (input.target === 'brand' && input.brandId === '') invalid.push('brandId');
  if (input.target === 'category' && input.categoryId === '') invalid.push('categoryId');
  const percent = normalizeDiscountPercent(input.percent);
  if (percent === undefined) invalid.push('percent');
  invalid.push(...dayErrors(input.startDay, input.endDay));
  if (invalid.length > 0 || percent === undefined) return { ok: false, invalid };
  return {
    ok: true,
    body: {
      buyerId,
      branchId,
      target: input.target,
      ...(input.target === 'brand' ? { brandId: input.brandId } : {}),
      ...(input.target === 'category' ? { categoryId: input.categoryId } : {}),
      percent,
      ...(input.startDay === '' ? {} : { validFrom: input.startDay }),
      ...(input.endDay === '' ? {} : { validTo: input.endDay }),
    },
  };
}

/** `PATCH /branch-discounts/{id}` gövdesi: yüzde ve son gün birlikte (boş son gün = süresiz). */
export function branchDiscountUpdateBody(input: {
  readonly percent: string;
  readonly endDay: string;
}):
  | { readonly ok: true; readonly body: BranchDiscountUpdateBody }
  | { readonly ok: false; readonly invalid: readonly BranchDiscountFormField[] } {
  const invalid: BranchDiscountFormField[] = [];
  const percent = normalizeDiscountPercent(input.percent);
  if (percent === undefined) invalid.push('percent');
  invalid.push(...dayErrors('', input.endDay));
  if (invalid.length > 0 || percent === undefined) return { ok: false, invalid };
  return { ok: true, body: { percent, validTo: input.endDay === '' ? null : input.endDay } };
}

/**
 * API hatası → form hatası. Alan hataları `branchPricing.field.<alan>.<neden>` anahtarına, genel
 * hatalar tek iletiye iner: tekrar kural, plan hakkı yok (S3), bağlantı yok (404), pasif şube.
 */
export function branchDiscountFailure(error: unknown): {
  readonly fields: BranchDiscountFieldErrors;
  readonly messageKey: string | undefined;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : 'INTERNAL_ERROR';
  const rawDetails =
    typeof error === 'object' && error !== null && 'details' in error ? error.details : undefined;
  const details =
    typeof rawDetails === 'object' && rawDetails !== null
      ? (rawDetails as Record<string, unknown>)
      : {};
  if (code === 'ENTITLEMENT_LIMIT_REACHED') {
    return { fields: {}, messageKey: 'branchPricing.not_entitled' };
  }
  if (code === 'NOT_FOUND') return { fields: {}, messageKey: 'branchPricing.not_connected' };
  if (code !== 'VALIDATION_FAILED') return { fields: {}, messageKey: `errors.${code}` };
  const reasonOf = (key: string): string | undefined => {
    const value = details[key];
    return Array.isArray(value) && typeof value[0] === 'string' ? value[0] : undefined;
  };
  if (reasonOf('target') === 'duplicate') {
    return { fields: {}, messageKey: 'branchPricing.discount.duplicate' };
  }
  if (reasonOf('branchId') !== undefined) {
    return { fields: {}, messageKey: 'branchPricing.branch_unavailable' };
  }
  const fields: Record<string, string> = {};
  for (const field of ['brandId', 'categoryId', 'percent', 'validFrom', 'validTo'] as const) {
    const reason = reasonOf(field);
    if (reason !== undefined) fields[field] = reason;
  }
  return Object.keys(fields).length > 0
    ? { fields, messageKey: undefined }
    : { fields: {}, messageKey: 'errors.VALIDATION_FAILED' };
}

/**
 * Hariç bitiş sınırından (`validTo`, ertesi gün 00:00) toptancının saat dilimindeki son gün
 * (`YYYY-MM-DD`, dahil): form ön dolumu ve ekrandaki "… gününe kadar" için.
 */
export function branchDiscountLastDay(validTo: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.parse(validTo) - 1));
}

/**
 * İmleçli listede bir kaydı arar (Müfettiş #103 M1): bulunana kadar sonraki sayfa istenir.
 * `items` gelmediyse veya bulunmadı ama sonraki sayfa varsa `loading` (çağıran `fetchNextPage`
 * çağırır); sayfa bitti veya hata varsa `missing`.
 */
export function pagedLookup<T>(
  items: readonly T[] | undefined,
  match: (item: T) => boolean,
  paging: { readonly hasNextPage: boolean; readonly isError: boolean },
): { readonly state: 'found'; readonly item: T } | { readonly state: 'loading' | 'missing' } {
  const item = items?.find(match);
  if (item !== undefined) return { state: 'found', item };
  if (paging.isError) return { state: 'missing' };
  if (items === undefined || paging.hasNextPage) return { state: 'loading' };
  return { state: 'missing' };
}
