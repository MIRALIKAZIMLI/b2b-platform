// Sipariş (F4.3a; data-model §4.12, state-machines §3; openapi `OrderStatus`, `SubmitResult`).
// Gönderim isteği API'de doğrulanır; ekranlar (F4.2b) aynı türleri kullanır.
import { z } from 'zod';
import { CART_QTY_PATTERN, type CartLineStatus } from './cart';
import type { DeliverySummaryView, DisputeSummaryView } from './deliveries';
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

// ---------------------------------------------------------------- F4.4a toptancı kararı

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `POST /orders/{id}/approve` satırı (US-043 AC2, AC4; V13). Verilmeyen satır istenen miktarla
 * onaylanır; 0 satırı çıkarır. Miktar satırın kendi biriminde (`order_items.unit_code`).
 */
export const orderApproveLineSchema = z.strictObject({
  itemId: z.uuid(),
  qtyApproved: z.string().regex(CART_QTY_PATTERN, 'invalid_qty'),
  reason: z.string().trim().min(1).max(500).optional(),
  lotNo: z.string().trim().min(1).max(64).optional(),
  expiryDate: z
    .string()
    .regex(ISO_DATE, 'invalid_date')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'invalid_date')
    .optional(),
});
export type OrderApproveLine = z.infer<typeof orderApproveLineSchema>;

export const orderApproveSchema = z.strictObject({
  lines: z
    .array(orderApproveLineSchema)
    .max(1000)
    .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
      message: 'duplicate_item',
    })
    .optional(),
});
export type OrderApprove = z.infer<typeof orderApproveSchema>;

// ---------------------------------------------------------------- F5.4 itiraz çözümü

/** `POST /orders/{id}/resolve-dispute` satırı: teslim edilen miktar (satırın biriminde; V11 yalnız azalır). */
export const orderResolveDisputeLineSchema = z.strictObject({
  itemId: z.uuid(),
  qtyDelivered: z.string().regex(CART_QTY_PATTERN, 'invalid_qty'),
});
export type OrderResolveDisputeLine = z.infer<typeof orderResolveDisputeLineSchema>;

/** K1 = A: not iki kararda zorunlu (kırpılmış 1–1000). 🔒 Not log/outbox/audit'e girmez. */
const resolutionNote = z.string().trim().min(1).max(1000);

/**
 * F5.4 (US-048 AC4; openapi `resolve-dispute`): kabulde en az bir satır (tekrarsız), retde satır yok.
 * Miktarın onaylanandan az olması ve satırın siparişe ait olması sunucuda denetlenir.
 */
export const orderResolveDisputeSchema = z.discriminatedUnion('decision', [
  z.strictObject({
    decision: z.literal('accept'),
    note: resolutionNote,
    lines: z
      .array(orderResolveDisputeLineSchema)
      .min(1)
      .max(1000)
      .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
        message: 'duplicate_item',
      }),
  }),
  z.strictObject({ decision: z.literal('reject'), note: resolutionNote }),
]);
export type OrderResolveDispute = z.infer<typeof orderResolveDisputeSchema>;

/** US-043 AC3 / V9: gerekçe serbest metin, zorunlu (boşluk dışında en az bir karakter, en çok 500). */
export const orderRejectSchema = z.strictObject({ reason: z.string().trim().min(1).max(500) });
export type OrderReject = z.infer<typeof orderRejectSchema>;

/**
 * F4.5 (openapi `POST /orders/{id}/cancel`, state-machines §3; T1): iptal gerekçesi iki tarafta
 * zorunlu, serbest metin (V9), kırpılmış 1–500. Durum geçmişinde iki tarafa görünür.
 */
export const orderCancelSchema = z.strictObject({ reason: z.string().trim().min(1).max(500) });
export type OrderCancel = z.infer<typeof orderCancelSchema>;

/** openapi `OrderDecisionResult`: onay, red ve hazırlık yanıtı. */
export interface OrderDecisionView {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly currency: string;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  /** US-043 AC2: onaylanan miktarı istenenden farklı satırlar (tam onayda ve redde boş). */
  readonly changedItemIds: readonly string[];
}

/** `409 STOCK_INSUFFICIENT` ayrıntısı (US-039 AC2): satırın biriminde satılabilir miktar. */
export interface StockInsufficientLine {
  readonly itemId: string;
  readonly availableQty: string;
}

// ---------------------------------------------------------------- F4.6a liste ve detay

/** Sayfa başına en fazla sipariş (openapi `Limit`). */
export const ORDER_PAGE_MAX = 100;
export const ORDER_PAGE_DEFAULT = 20;

/**
 * V11 (US-032 AC2 "daha önce aldıklarım"): toptancının onayladığı ve sonraki durumlar. Satırda
 * `qty_approved > 0` ayrıca aranır (kısmi onayda çıkarılan satır sayılmaz).
 */
export const PURCHASED_BEFORE_STATUSES: readonly OrderStatus[] = [
  'approved',
  'preparing',
  'ready_to_ship',
  'shipped',
  'delivered_pending_confirmation',
  'disputed',
  'delivered',
];

const orderBooleanParam = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();

/** Sorgu dizesindeki tekil veya tekrarlı değer (`status=a&status=b`) → dizi. */
const orderStatusList = z.preprocess(
  (value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]),
  z.array(z.enum(ORDER_STATUSES)).min(1).max(ORDER_STATUSES.length).optional(),
);

/** `GET /api/v1/orders` sorgusu (openapi; F4.6a). */
export const orderListQuerySchema = z
  .strictObject({
    status: orderStatusList,
    branchId: z.uuid().optional(),
    counterpartyId: z.uuid().optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    /** F4.2b K1 = A: yalnız çağıranın gönderdiği siparişler (`submitted_by_user_id`). */
    mine: orderBooleanParam,
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(ORDER_PAGE_MAX).default(ORDER_PAGE_DEFAULT),
  })
  .superRefine((query, ctx) => {
    if (
      query.from !== undefined &&
      query.to !== undefined &&
      Date.parse(query.from) > Date.parse(query.to)
    ) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'before_from' });
    }
  });
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/** openapi `OrderSummary` (liste satırı). */
export interface OrderSummaryView {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly sellerId: string;
  readonly sellerName: string | null;
  readonly buyerId: string;
  readonly buyerName: string | null;
  readonly branchId: string;
  /** Teslim anlık görüntüsündeki şube adı (gönderim anındaki). */
  readonly branchName: string;
  readonly currency: string;
  readonly total: string;
  readonly itemCount: number;
  readonly submittedAt: string;
  readonly approvedAt: string | null;
  /** F5.1a: teslimat özeti (kargocu atanmadıysa null). */
  readonly delivery: DeliverySummaryView | null;
}

export interface OrderListView {
  readonly items: readonly OrderSummaryView[];
  readonly nextCursor: string | null;
}

/** Durum geçmişinde işlemi yapan taraf (state-machines §3). */
export type OrderHistoryActor = 'buyer' | 'seller' | 'system';

export interface OrderItemView {
  readonly id: string;
  readonly variantId: string;
  readonly packagingId: string;
  /** Tüm dillerde ad (`name_snapshot`); istemci kendi dilini seçer. */
  readonly name: Readonly<Record<string, string>>;
  readonly unitCode: string;
  readonly qtyOrdered: string;
  readonly qtyApproved: string | null;
  /** F5.4 (US-048 AC4): itiraz kabulünde teslim edilen miktar; null = onaylanan teslim edildi. */
  readonly qtyDelivered: string | null;
  readonly unitPrice: string;
  readonly priceSource: OrderPriceSource;
  readonly tierDiscountPercent: string;
  readonly branchDiscountPercent: string;
  readonly vatRate: string;
  readonly lineTotal: string;
  /** US-043 AC2: toptancının miktar değişikliği gerekçesi (yoksa null). */
  readonly changeReason: string | null;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

export interface OrderHistoryView {
  readonly from: OrderStatus | null;
  readonly to: OrderStatus;
  readonly at: string;
  readonly actor: OrderHistoryActor;
  readonly note: string | null;
}

/** 🔒 Teslim bilgisi (yalnız siparişin taraflarına; log/audit'e girmez). */
export interface OrderDeliverySnapshotView {
  readonly branchName: string;
  readonly addressLine: string;
  readonly regionId: string | null;
  readonly geoLat: string | null;
  readonly geoLng: string | null;
  readonly contactName: string | null;
  readonly contactPhone: string | null;
}

/** openapi `Order` (detay). */
export interface OrderDetailView extends Omit<OrderSummaryView, 'itemCount' | 'total'> {
  readonly vatIncluded: boolean;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  readonly paymentTermDays: number;
  readonly deliveredAt: string | null;
  /** F5.2a (V8): teslimatın otomatik onay anı (`deliveries.auto_confirm_at`). */
  readonly autoConfirmAt: string | null;
  readonly autoConfirmed: boolean;
  readonly rejectReason: string | null;
  readonly deliverySnapshot: OrderDeliverySnapshotView;
  readonly items: readonly OrderItemView[];
  readonly history: readonly OrderHistoryView[];
  /** F5.3a: son itiraz (yoksa null). */
  readonly dispute: DisputeSummaryView | null;
}
