// Teslimat (F5.1a; data-model §4.13, state-machines §4; openapi `delivery` etiketi). API isteği
// burada doğrulanır; toptancı web (F5.1b) ve kargocu mobil (F5.1c) ekranları aynı türleri kullanır.
import { z } from 'zod';
import { browseCurrency } from './browse-view';
import { formatMoney } from './format';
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

// ---- Kargocu mobil "Bugün" ekranı (F5.1c; US-046 AC2–AC3) ----

/** Kargocu ekranı yalnız bu izinle açılır (menü ve doğrudan adres; asıl yetki API'dedir). */
export const COURIER_PERMISSION = 'delivery.update_own';

/** F5.1c-AC2: menü öğesi ve ekran erişimi. */
export function canUseCourierScreen(permissions: readonly { readonly code: string }[]): boolean {
  return permissions.some((permission) => permission.code === COURIER_PERMISSION);
}

export interface CourierDeliverySections {
  /** `assigned`: henüz yola çıkılmamış. */
  readonly toDepart: readonly CourierDeliveryView[];
  /** `in_transit`: yolda. */
  readonly inTransit: readonly CourierDeliveryView[];
}

function byAssignedAt(a: CourierDeliveryView, b: CourierDeliveryView): number {
  if (a.assignedAt !== b.assignedAt) return a.assignedAt < b.assignedAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * F5.1c-AC1: API'nin döndürdüğü kendi teslimatları iki bölüme ayırır; bölüm içinde atama zamanına
 * göre (en eski önce). Bilinmeyen durum (ör. ileride eklenen) gösterilmez.
 */
export function courierDeliverySections(
  items: readonly CourierDeliveryView[],
): CourierDeliverySections {
  const toDepart = items.filter((item) => item.status === 'assigned').sort(byAssignedAt);
  const inTransit = items.filter((item) => item.status === 'in_transit').sort(byAssignedAt);
  return { toDepart, inTransit };
}

/** F5.1c-AC3: "Yola çıktım" yalnız `assigned` teslimatta ve izinle; istek sürerken kapalı. */
export function canDepart(
  delivery: Pick<CourierDeliveryView, 'status'>,
  permissions: readonly { readonly code: string }[],
  busy = false,
): boolean {
  return !busy && delivery.status === 'assigned' && canUseCourierScreen(permissions);
}

export type DepartErrorOutcome = 'changed' | 'gone' | 'no_access' | 'failed';

/**
 * F5.1c-AC3: "Yola çıktım" hatası → ekran davranışı. `409` durum değişti (liste yenilenir), `404`
 * başkasına atandı / silindi (kart düşer), `403` izin yok.
 */
export function departErrorOutcome(status: number): DepartErrorOutcome {
  if (status === 409) return 'changed';
  if (status === 404) return 'gone';
  if (status === 403) return 'no_access';
  return 'failed';
}

export type MapPlatform = 'ios' | 'android';

export interface CourierLinks {
  /** `tel:` bağlantısı; telefon yoksa veya geçersizse null. */
  readonly phoneUrl: string | null;
  /** Harita bağlantısı; ne konum ne adres varsa null. */
  readonly mapUrl: string | null;
}

const COORD = /^-?\d{1,3}(\.\d+)?$/;

function validCoordinate(lat: string | null, lng: string | null): [string, string] | null {
  if (lat === null || lng === null || !COORD.test(lat) || !COORD.test(lng)) return null;
  if (Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) return null;
  return [lat, lng];
}

/**
 * F5.1c-AC5: tek dokunuşla arama ve harita. Telefon yalnız rakam ve baştaki `+` ile; yalnız veri
 * varsa bağlantı üretilir. Konum doluysa enlem-boylamla, yoksa adres metniyle aranır. 🔒 Çıktı
 * log'a, hata metnine veya analitiğe yazılmaz.
 */
export function courierLinks(
  delivery: Pick<CourierDeliveryView, 'contactPhone' | 'geoLat' | 'geoLng' | 'addressLine'>,
  platform: MapPlatform,
): CourierLinks {
  const rawPhone = delivery.contactPhone?.trim() ?? '';
  const digits = rawPhone.replace(/\D/g, '');
  const phoneUrl =
    digits.length >= 5 && digits.length <= 15
      ? `tel:${rawPhone.startsWith('+') ? '+' : ''}${digits}`
      : null;

  const coordinate = validCoordinate(delivery.geoLat, delivery.geoLng);
  const address = delivery.addressLine.trim();
  let mapUrl: string | null = null;
  if (coordinate !== null) {
    const [lat, lng] = coordinate;
    mapUrl =
      platform === 'ios'
        ? `https://maps.apple.com/?ll=${lat},${lng}&q=${lat},${lng}`
        : `geo:${lat},${lng}?q=${lat},${lng}`;
  } else if (address !== '') {
    const query = encodeURIComponent(address);
    mapUrl = platform === 'ios' ? `https://maps.apple.com/?q=${query}` : `geo:0,0?q=${query}`;
  }
  return { phoneUrl, mapUrl };
}

/** F5.1c-AC1: tahsil edilecek tutar; `decimal` metni `number`'a çevrilmeden biçimlenir (S1 = A). */
export function courierAmountText(
  delivery: Pick<CourierDeliveryView, 'amountToCollect' | 'currency'>,
  lang: string,
): string {
  return formatMoney(
    { amount: delivery.amountToCollect, currency: delivery.currency },
    lang,
    browseCurrency(delivery.currency),
  );
}
