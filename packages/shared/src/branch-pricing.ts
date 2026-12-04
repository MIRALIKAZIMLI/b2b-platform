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
