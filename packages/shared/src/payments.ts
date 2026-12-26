// Tahsilat ve kargocu nakdi (F5.7a; data-model §4.14 `payments`, `courier_cash`; state-machines §7;
// openapi `/payments*`, `/courier-cash*`; US-051). API isteği burada doğrulanır; F5.7b ekranları aynı
// türleri kullanır. Tutarlar openapi `Decimal` metnidir; istemcide `number`'a çevrilmez.
import { z } from 'zod';
import {
  LEDGER_PAGE_DEFAULT,
  LEDGER_PAGE_MAX,
  ledgerAmountSchema,
  ledgerCurrencySchema,
  ledgerNoteSchema,
} from './ledger';

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'card'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['pending_review', 'posted', 'rejected'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_DECISIONS = ['post', 'reject'] as const;
export type PaymentDecision = (typeof PAYMENT_DECISIONS)[number];

export const COURIER_CASH_STATUSES = ['held', 'handed_over'] as const;
export type CourierCashStatus = (typeof COURIER_CASH_STATUSES)[number];

/** `POST /payments` (US-051 AC1, AC4). Tutar ve yöntemi satıcı girer (M3). */
export const paymentCreateSchema = z.strictObject({
  buyerId: z.uuid(),
  amount: ledgerAmountSchema,
  currency: ledgerCurrencySchema,
  method: z.enum(PAYMENT_METHODS),
  receivedAt: z.iso.datetime({ offset: true }),
  note: ledgerNoteSchema.optional(),
});
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

/** `POST /payments/{id}/review` (US-051 AC4; V14: not isteğe bağlı). */
export const paymentReviewSchema = z.strictObject({
  decision: z.enum(PAYMENT_DECISIONS),
  note: ledgerNoteSchema.optional(),
});
export type PaymentReviewInput = z.infer<typeof paymentReviewSchema>;

/** `GET /payments`. */
export const paymentsQuerySchema = z.strictObject({
  status: z.enum(PAYMENT_STATUSES).optional(),
  counterpartyId: z.uuid().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(LEDGER_PAGE_DEFAULT),
});
export type PaymentsQuery = z.infer<typeof paymentsQuerySchema>;

/** `GET /courier-cash` (varsayılan yalnız `held`). */
export const courierCashQuerySchema = z.strictObject({
  status: z.enum(COURIER_CASH_STATUSES).default('held'),
  courierMembershipId: z.uuid().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(LEDGER_PAGE_DEFAULT),
});
export type CourierCashQuery = z.infer<typeof courierCashQuerySchema>;

/** F5.7b `GET /courier-cash/mine` (kargocu kendi nakdi; kargocu süzgeci yok). */
export const courierCashMineQuerySchema = courierCashQuerySchema.omit({
  courierMembershipId: true,
});
export type CourierCashMineQuery = z.infer<typeof courierCashMineQuerySchema>;

/** `/deliveries/{id}/delivered` gövdesindeki `cashCollected` (US-051 AC2; V12: yalnız nakit, > 0). */
export const cashCollectedSchema = z.strictObject({
  amount: ledgerAmountSchema,
  currency: ledgerCurrencySchema,
});
export type CashCollected = z.infer<typeof cashCollectedSchema>;

/** openapi `Payment`. Alıcıya giren/inceleyen kimlikleri ve notlar boş döner. */
export interface PaymentView {
  readonly id: string;
  readonly counterpartyId: string;
  readonly currency: string;
  readonly amount: string;
  readonly method: PaymentMethod;
  readonly status: PaymentStatus;
  readonly receivedAt: string;
  readonly deliveryId: string | null;
  readonly enteredByUserId: string | null;
  /** F5.7b: girenin adı (yalnız toptancı bakışında; perakendeciye boş). */
  readonly enteredByName: string | null;
  readonly reviewedByUserId: string | null;
  readonly reviewedAt: string | null;
  readonly note: string | null;
  readonly reviewNote: string | null;
  readonly ledgerEntryId: string | null;
  readonly createdAt: string;
}

export interface PaymentListView {
  readonly items: readonly PaymentView[];
  readonly nextCursor: string | null;
}

/** openapi `CourierCash`. */
export interface CourierCashView {
  readonly id: string;
  readonly paymentId: string;
  readonly deliveryId: string;
  readonly buyerId: string;
  readonly courierMembershipId: string;
  /** F5.7b: kargocunun adı (üyelik sonradan kaldırılmışsa boş). */
  readonly courierName: string | null;
  readonly currency: string;
  readonly amount: string;
  readonly status: CourierCashStatus;
  readonly handedOverAt: string | null;
  readonly confirmedBy: string | null;
  readonly createdAt: string;
}

export interface CourierCashListView {
  readonly items: readonly CourierCashView[];
  readonly totals: readonly { readonly amount: string; readonly currency: string }[];
  readonly nextCursor: string | null;
}
