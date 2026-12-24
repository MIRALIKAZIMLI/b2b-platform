// Teslimat (F5.1a; data-model §4.13, state-machines §4; openapi `delivery` etiketi). API isteği
// burada doğrulanır; toptancı web (F5.1b) ve kargocu mobil (F5.1c) ekranları aynı türleri kullanır.
import { z } from 'zod';
import type { OrderStatus } from './orders';

export const DELIVERY_STATUSES = [
  'assigned',
  'in_transit',
  'delivered_pending',
  'confirmed',
  'disputed',
  'resolved',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_PROVIDERS = ['own_courier', 'manual_carrier'] as const;
export type DeliveryProviderCode = (typeof DELIVERY_PROVIDERS)[number];

/** US-046 AC3: kargocu listesinde "teslim edilmemiş" teslimatlar (F5.2a'da `delivered_pending` çıkar). */
export const COURIER_OPEN_DELIVERY_STATUSES = ['assigned', 'in_transit'] as const;
export type CourierOpenDeliveryStatus = (typeof COURIER_OPEN_DELIVERY_STATUSES)[number];

export const DELIVERY_PAGE_MAX = 100;
export const DELIVERY_PAGE_DEFAULT = 20;

/** `POST /orders/{id}/delivery` (US-046 AC1, US-049). `manual_carrier` F5.5'e kadar `422`. */
export const deliveryAssignSchema = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('own_courier'), courierMembershipId: z.uuid() }),
  z.strictObject({
    provider: z.literal('manual_carrier'),
    carrierName: z.string().trim().min(1).max(100),
    trackingNo: z.string().trim().min(1).max(100),
  }),
]);
export type DeliveryAssign = z.infer<typeof deliveryAssignSchema>;

/** `GET /deliveries/mine` (US-046 AC3). */
export const courierDeliveryListQuerySchema = z.strictObject({
  status: z.enum(COURIER_OPEN_DELIVERY_STATUSES).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(DELIVERY_PAGE_MAX).default(DELIVERY_PAGE_DEFAULT),
});
export type CourierDeliveryListQuery = z.infer<typeof courierDeliveryListQuerySchema>;

/** `GET /deliveries` (toptancı teslimat listesi, `delivery.view`). */
export const deliveryListQuerySchema = z.strictObject({
  status: z.enum(DELIVERY_STATUSES).optional(),
  courierMembershipId: z.uuid().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(DELIVERY_PAGE_MAX).default(DELIVERY_PAGE_DEFAULT),
});
export type DeliveryListQuery = z.infer<typeof deliveryListQuerySchema>;

/** openapi `DeliverySummary`: sipariş liste/detayındaki teslimat özeti (iki taraf). */
export interface DeliverySummaryView {
  readonly id: string;
  readonly provider: DeliveryProviderCode;
  readonly status: DeliveryStatus;
  /** Kargocunun adı (alıcı da görür; telefon yok). Dış kargoda null. */
  readonly courierName: string | null;
  readonly assignedAt: string;
  readonly departedAt: string | null;
}

/** openapi `Delivery`: toptancı listesi satırı ve atama / yola çıkış yanıtı. */
export interface DeliveryView extends DeliverySummaryView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderStatus: OrderStatus;
  readonly buyerId: string;
  readonly buyerName: string | null;
  readonly branchName: string;
  readonly courierMembershipId: string | null;
}

export interface DeliveryListView {
  readonly items: readonly DeliveryView[];
  readonly nextCursor: string | null;
}

/** 🔒 openapi `CourierDelivery` (US-046 AC3): kargocunun "Bugün" satırı. Log/audit'e girmez. */
export interface CourierDeliveryView {
  readonly id: string;
  readonly status: CourierOpenDeliveryStatus;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly buyerName: string | null;
  readonly branchName: string;
  readonly addressLine: string;
  readonly regionId: string | null;
  readonly geoLat: string | null;
  readonly geoLng: string | null;
  /** Arşivlenen perakendecide null (R52). */
  readonly contactName: string | null;
  readonly contactPhone: string | null;
  /** S1 = A: tahsil edilecek tutar = siparişin onaylı toplamı (`orders.total`). */
  readonly amountToCollect: string;
  readonly currency: string;
  readonly assignedAt: string;
  readonly departedAt: string | null;
}

export interface CourierDeliveryListView {
  readonly items: readonly CourierDeliveryView[];
  readonly nextCursor: string | null;
}

/** openapi `Courier` (E2): atanabilir kargocu (telefon yok). */
export interface CourierView {
  readonly membershipId: string;
  readonly fullName: string;
}

export interface CourierListView {
  readonly items: readonly CourierView[];
}
