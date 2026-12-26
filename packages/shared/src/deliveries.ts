// Teslimat (F5.1a; data-model §4.13, state-machines §4; openapi `delivery` etiketi). API isteği
// burada doğrulanır; toptancı web (F5.1b) ve kargocu mobil (F5.1c) ekranları aynı türleri kullanır.
import { z } from 'zod';
import { browseCurrency } from './browse-view';
import { formatMoney } from './format';
import type { OrderStatus } from './orders';
import { type CashCollected, cashCollectedSchema } from './payments';

export const DELIVERY_STATUSES = [
  'assigned',
  'in_transit',
  'delivered_pending',
  'confirmed',
  'disputed',
  'resolved',
  // F5.2a (S2 = B): sipariş toptancı tarafından iptal edildi (yola çıkmadan / teslim edilemedi sonrası).
  'cancelled',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_PROVIDERS = ['own_courier', 'manual_carrier'] as const;
export type DeliveryProviderCode = (typeof DELIVERY_PROVIDERS)[number];

/** US-046 AC3: kargocu listesinde "teslim edilmemiş" teslimatlar (F5.2a'da `delivered_pending` çıkar). */
export const COURIER_OPEN_DELIVERY_STATUSES = ['assigned', 'in_transit'] as const;
export type CourierOpenDeliveryStatus = (typeof COURIER_OPEN_DELIVERY_STATUSES)[number];

/** F5.5: dış kargo firma adı ve takip no en çok uzunluğu (openapi, `deliveries_manual_carrier_check`). */
export const CARRIER_TEXT_MAX = 100;

export const DELIVERY_PAGE_MAX = 100;
export const DELIVERY_PAGE_DEFAULT = 20;

/** `POST /orders/{id}/delivery` (US-046 AC1, US-049). F5.5: `manual_carrier` firma + takip no (kırpılır, 1–100). */
export const deliveryAssignSchema = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('own_courier'), courierMembershipId: z.uuid() }),
  z.strictObject({
    provider: z.literal('manual_carrier'),
    carrierName: z.string().trim().min(1).max(CARRIER_TEXT_MAX),
    trackingNo: z.string().trim().min(1).max(CARRIER_TEXT_MAX),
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

/** F5.2a (US-047 AC4): "teslim edilemedi" nedenleri (openapi `/deliveries/{id}/failed`). */
export const DELIVERY_FAILURE_REASONS = [
  'closed',
  'not_reachable',
  'refused',
  'address_wrong',
  'other',
] as const;
export type DeliveryFailureReason = (typeof DELIVERY_FAILURE_REASONS)[number];

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

/** Konum çifti birlikte gelir (ikisi de var ya da ikisi de yok). */
function geoPair(value: { lat?: number | undefined; lng?: number | undefined }): boolean {
  return (value.lat === undefined) === (value.lng === undefined);
}

/**
 * `POST /deliveries/{id}/delivered` (US-047 AC1–AC3; SF-06). F5.7a: `cashCollected` kapıda nakit
 * tahsilatı (US-051 AC2; yalnız nakit, tutar > 0; para birimi servis katmanında siparişle eşleşir).
 */
export const deliveryDeliveredSchema = z
  .strictObject({
    photoFileId: z.uuid().optional(),
    lat: latitude.optional(),
    lng: longitude.optional(),
    deliveredAt: z.iso.datetime({ offset: true }).optional(),
    cashCollected: cashCollectedSchema.optional(),
  })
  .refine(geoPair, { path: ['lat'], message: 'geo_pair' });
export type DeliveryDelivered = z.infer<typeof deliveryDeliveredSchema>;

/** `POST /deliveries/{id}/failed` (US-047 AC4). */
export const deliveryFailedSchema = z
  .strictObject({
    reason: z.enum(DELIVERY_FAILURE_REASONS),
    note: z.string().trim().min(1).max(500).optional(),
    lat: latitude.optional(),
    lng: longitude.optional(),
  })
  .refine(geoPair, { path: ['lat'], message: 'geo_pair' });
export type DeliveryFailed = z.infer<typeof deliveryFailedSchema>;

/** F5.3a (US-048 AC2): itiraz türü (eksik, hasarlı, teslim almadım). */
export const DISPUTE_TYPES = ['missing', 'damaged', 'not_received'] as const;
export type DisputeType = (typeof DISPUTE_TYPES)[number];
export const DISPUTE_STATUSES = ['open', 'accepted', 'rejected'] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

/** `POST /orders/{id}/dispute` gövdesi (openapi). Açıklama 1–1000 (kırpılmış). */
export const orderDisputeSchema = z.strictObject({
  type: z.enum(DISPUTE_TYPES),
  description: z.string().trim().min(1).max(1000),
  fileId: z.uuid().optional(),
});
export type OrderDispute = z.infer<typeof orderDisputeSchema>;

/** openapi `DisputeSummary`: sipariş detayındaki itiraz (iki taraf; fotoğraf süreli adresle). */
export interface DisputeSummaryView {
  readonly id: string;
  readonly type: DisputeType;
  readonly description: string;
  readonly status: DisputeStatus;
  readonly openedAt: string;
  readonly photoUrl: string | null;
  /** F5.4: toptancının çözüm notu (K1 = A iki kararda dolu; açıkken null). */
  readonly resolutionNote: string | null;
  readonly resolvedAt: string | null;
}

/** openapi `DeliverySummary`: sipariş liste/detayındaki teslimat özeti (iki taraf). */
export interface DeliverySummaryView {
  readonly id: string;
  readonly provider: DeliveryProviderCode;
  readonly status: DeliveryStatus;
  /** Kargocunun adı (alıcı da görür; telefon yok). Dış kargoda null. */
  readonly courierName: string | null;
  /** F5.5 dış kargo firması ve takip no (`manual_carrier`; iki taraf, K1 = A). Kendi kargocuda null. */
  readonly carrierName: string | null;
  readonly trackingNo: string | null;
  readonly assignedAt: string;
  readonly departedAt: string | null;
  /** F5.2a "Teslim ettim" anı (çevrimdışıysa istemcinin bildirdiği). */
  readonly deliveredAt: string | null;
  /** F5.3a: sunucu kayıt anı + `delivery.auto_confirm_hours` (V8, Mimar kararı). */
  readonly autoConfirmAt: string | null;
  /** F5.2a "teslim edilemedi" kayıt sayısı. */
  readonly attemptCount: number;
  /** F5.2a (V7) yalnız toptancıya: konum uyuşmazlığı ve şubeye uzaklık (m). */
  readonly locationMismatch?: boolean;
  readonly distanceM?: number | null;
  /** F5.2a yalnız sipariş detayında: teslim fotoğrafının süreli okuma adresi (iki taraf). */
  readonly photoUrl?: string | null;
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
  /** F5.2b (US-047 AC2): toptancı teslim fotoğrafını zorunlu tutuyor mu. */
  readonly requireDeliveryPhoto: boolean;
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

// ---- Kargocu mobil teslim ekranı (F5.2b; US-047 AC1, AC2, AC4) ----

/** `other` nedeninde not zorunlu; not en çok 500 karakter (openapi `/failed`). */
export const DELIVERY_FAILURE_NOTE_MAX = 500;

export type FailureFormError = 'reason_required' | 'note_required' | 'note_too_long';

/**
 * US-047 AC4: neden seçilmeli; `other`'da not zorunlu. Not boşluklardan arındırılarak denetlenir
 * (sunucu da `trim` eder). Hata yoksa `null`.
 */
export function validateFailureForm(
  reason: DeliveryFailureReason | undefined,
  note: string,
): FailureFormError | null {
  if (reason === undefined) return 'reason_required';
  const trimmed = note.trim();
  if (trimmed.length > DELIVERY_FAILURE_NOTE_MAX) return 'note_too_long';
  if (reason === 'other' && trimmed === '') return 'note_required';
  return null;
}

/** US-047 AC2: toptancı fotoğrafı zorunlu tuttuysa fotoğrafsız "Teslim ettim" kapalı. */
export function canSubmitDelivered(input: {
  readonly requirePhoto: boolean;
  readonly hasPhoto: boolean;
  readonly busy: boolean;
}): boolean {
  return !input.busy && (!input.requirePhoto || input.hasPhoto);
}

/** "Teslim ettim" `in_transit` teslimatta ve izinle (yola çıkılmamışsa önce "Yola çıktım"). */
export function canMarkDelivery(
  delivery: Pick<CourierDeliveryView, 'status'>,
  permissions: readonly { readonly code: string }[],
): boolean {
  return delivery.status === 'in_transit' && canUseCourierScreen(permissions);
}

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

/** İstemcinin gönderdiği "Teslim ettim" gövdesi (F5.7b: kapıda nakit `cashCollected`, US-051 AC2). */
export interface DeliveredRequestBody {
  readonly deliveredAt: string;
  readonly lat?: number;
  readonly lng?: number;
  readonly photoFileId?: string;
  readonly cashCollected?: CashCollected;
}

/** İstemcinin gönderdiği "Teslim edilemedi" gövdesi. */
export interface FailedRequestBody {
  readonly reason: DeliveryFailureReason;
  readonly note?: string;
  readonly lat?: number;
  readonly lng?: number;
}

/** US-047 AC1: `POST /deliveries/{id}/delivered` gövdesi. Konum yoksa ikisi de gönderilmez. */
export function deliveredRequestBody(input: {
  readonly deliveredAt: string;
  readonly location?: GeoPoint | undefined;
  readonly photoFileId?: string | undefined;
  readonly cashCollected?: CashCollected | undefined;
}): DeliveredRequestBody {
  return {
    deliveredAt: input.deliveredAt,
    ...(input.location === undefined ? {} : { lat: input.location.lat, lng: input.location.lng }),
    ...(input.photoFileId === undefined ? {} : { photoFileId: input.photoFileId }),
    ...(input.cashCollected === undefined ? {} : { cashCollected: input.cashCollected }),
  };
}

/** US-047 AC4: `POST /deliveries/{id}/failed` gövdesi; boş not gönderilmez. */
export function failedRequestBody(input: {
  readonly reason: DeliveryFailureReason;
  readonly note?: string | undefined;
  readonly location?: GeoPoint | undefined;
}): FailedRequestBody {
  const note = input.note?.trim() ?? '';
  return {
    reason: input.reason,
    ...(note === '' ? {} : { note }),
    ...(input.location === undefined ? {} : { lat: input.location.lat, lng: input.location.lng }),
  };
}
