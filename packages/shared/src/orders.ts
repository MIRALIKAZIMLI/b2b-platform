// Sipariş (F4.3a; data-model §4.12, state-machines §3; openapi `OrderStatus`, `SubmitResult`).
// Gönderim isteği API'de doğrulanır; ekranlar (F4.2b) aynı türleri kullanır.
import { z } from 'zod';
import type { CartLineStatus } from './cart';
import type { ErrorCode } from './errors';
import type { MoneyView } from './pricing';

export const ORDER_STATUSES = [
  'submitted',
  'approved',
  'rejected',
  'cancelled',
  'preparing',
  'ready_to_ship',
  'shipped',
  'delivered_pending_confirmation',
  'disputed',
  'delivered',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * S4 = A: kredi limiti uyarısına katılan "açık" siparişler (gönderildi … teslim onayı bekliyor).
 * `delivered` cariye geçer (F5.6), `rejected` / `cancelled` kapanmıştır.
 */
export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = [
  'submitted',
  'approved',
  'preparing',
  'ready_to_ship',
  'shipped',
  'delivered_pending_confirmation',
  'disputed',
];

/** `order_items.price_source` (ADR-0019 kaynakları; `none` siparişe girmez). */
export const ORDER_PRICE_SOURCES = [
  'branch_price',
  'customer_price',
  'price_list',
  'default_list',
] as const;
export type OrderPriceSource = (typeof ORDER_PRICE_SOURCES)[number];

export const cartSubmitSchema = z.strictObject({ branchId: z.uuid() });
export type CartSubmit = z.infer<typeof cartSubmitSchema>;

/** F4.2a (US-041 AC2): şube admini onaylar ve gönderir. */
export const cartApproveSchema = z.strictObject({ branchId: z.uuid() });
export type CartApprove = z.infer<typeof cartApproveSchema>;

/** F4.2a (US-041 AC3): şube admini notla geri gönderir (not zorunlu, en çok 500). */
export const cartReturnSchema = z.strictObject({
  branchId: z.uuid(),
  note: z.string().trim().min(1).max(500),
});
export type CartReturn = z.infer<typeof cartReturnSchema>;

/** F4.2a (US-041 AC1): `POST /cart/submit` `202` yanıtı; sepet onay bekliyor. */
export interface SubmitPendingView {
  readonly status: 'pending_approval';
}

/** Gönderimde grubun sipariş olmama nedeni (openapi `SubmitResult.skippedGroups[].reason`). */
export type SkippedGroupReason = Extract<
  ErrorCode,
  'CONNECTION_NOT_ACTIVE' | 'BELOW_MIN_ORDER_AMOUNT' | 'PRICE_NOT_AVAILABLE'
>;

export interface SubmittedOrderView {
  readonly id: string;
  readonly number: string;
  readonly sellerId: string;
  readonly total: MoneyView;
}

export interface SubmitResultView {
  readonly orders: readonly SubmittedOrderView[];
  readonly skippedGroups: readonly {
    readonly sellerId: string;
    readonly reason: SkippedGroupReason;
  }[];
  /** K1 = A: gönderilen grupta sepette kalan sorunlu satırlar. */
  readonly skippedItems: readonly {
    readonly sellerId: string;
    readonly packagingId: string;
    readonly status: Exclude<CartLineStatus, 'ok'>;
  }[];
  readonly priceChangedPackagingIds: readonly string[];
}
