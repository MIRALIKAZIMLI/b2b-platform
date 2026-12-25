// Sipariş liste ve detay ekran kararları (F4.6b web; F4.6c mobil aynı saf kuralları kullanır).
// US-043 AC1–AC5, US-048 (yalnız liste/detay). Tutar ve durum hesabı yalnız sunucuda; burada yalnız
// gösterim ve istek gövdesi kurulur (istemciden fiyat/toplam gönderilmez).
import { TZDate } from '@date-fns/tz';
import { CART_QTY_PATTERN } from './cart';
import { ORDER_STATUSES, type OrderStatus } from './orders';
import { compareDecimalText } from './tier-prices';

// ---------------------------------------------------------------- liste

/** Liste sekmeleri → `status[]` süzgeci (boş = süzgeç yok). */
export const ORDER_LIST_TABS = {
  new: ['submitted'],
  in_progress: [
    'approved',
    'preparing',
    'ready_to_ship',
    'shipped',
    'delivered_pending_confirmation',
    'disputed',
  ],
  delivered: ['delivered'],
  closed: ['rejected', 'cancelled'],
  all: [],
} as const satisfies Readonly<Record<string, readonly OrderStatus[]>>;
export type OrderListTab = keyof typeof ORDER_LIST_TABS;
export const ORDER_LIST_TAB_KEYS = Object.keys(ORDER_LIST_TABS) as OrderListTab[];

/** API'den metin gelen durum (geçmiş `to`/`from`) → bilinen durum; bilinmeyen `null`. */
export function asOrderStatus(value: string | null): OrderStatus | null {
  return value !== null && (ORDER_STATUSES as readonly string[]).includes(value)
    ? (value as OrderStatus)
    : null;
}

export function isOrderListTab(value: string | null): value is OrderListTab {
  return value !== null && value in ORDER_LIST_TABS;
}

export type OrderStatusTone = 'amber' | 'indigo' | 'violet' | 'emerald' | 'rose' | 'slate';

/** Durum rozetinin rengi: karar bekleyen amber, süren iş indigo/violet, biten emerald, kapanan gri. */
export function orderStatusTone(status: OrderStatus): OrderStatusTone {
  switch (status) {
    case 'submitted':
      return 'amber';
    case 'approved':
    case 'preparing':
    case 'ready_to_ship':
      return 'indigo';
    case 'shipped':
    case 'delivered_pending_confirmation':
      return 'violet';
    case 'disputed':
      return 'rose';
    case 'delivered':
      return 'emerald';
    case 'rejected':
    case 'cancelled':
      return 'slate';
  }
}

/**
 * Siparişte bu işletmenin tarafı. Ekran alanı (`seller` / `buyer`) ile uyuşmayan satır gösterilmez
 * (Müfettiş #114 notu: iki yetenekli işletmede API satıcı bakışı döner).
 */
export function orderSide(
  order: { readonly sellerId: string; readonly buyerId: string },
  businessId: string | undefined,
): 'seller' | 'buyer' | null {
  if (businessId === undefined) return null;
  if (order.sellerId === businessId) return 'seller';
  if (order.buyerId === businessId) return 'buyer';
  return null;
}

/**
 * Tarih süzgeci (`YYYY-MM-DD`, kullanıcının saat diliminde gün) → API `from` / `to` (gün başı ve
 * gün sonu, ofsetli ISO). Boş gün `undefined`.
 */
export function orderDayRange(
  fromDay: string,
  toDay: string,
  timeZone: string,
): { readonly from: string | undefined; readonly to: string | undefined } {
  return {
    from: dayEdge(fromDay, timeZone, false),
    to: dayEdge(toDay, timeZone, true),
  };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayEdge(day: string, timeZone: string, end: boolean): string | undefined {
  const match = DAY.exec(day);
  if (match === null) return undefined;
  const [, year = '', month = '', date = ''] = match;
  const edge = end
    ? new TZDate(Number(year), Number(month) - 1, Number(date), 23, 59, 59, 999, timeZone)
    : new TZDate(Number(year), Number(month) - 1, Number(date), 0, 0, 0, 0, timeZone);
  return Number.isNaN(edge.getTime()) ? undefined : edge.toISOString();
}

// ---------------------------------------------------------------- detay

/**
 * Satırın toptancı kararı (Müfettiş #114 notu: `qtyApproved` boş ile 0 farklıdır):
 * - `pending`: henüz karar yok (`null`), istenen miktar gösterilir;
 * - `approved`: istenen miktarla onaylandı;
 * - `reduced`: daha az onaylandı ("istənən → təsdiqlənən");
 * - `removed`: 0 ile satır çıkarıldı.
 */
export type OrderLineState = 'pending' | 'approved' | 'reduced' | 'removed';

export function orderLineState(item: {
  readonly qtyOrdered: string;
  readonly qtyApproved: string | null;
}): OrderLineState {
  if (item.qtyApproved === null) return 'pending';
  if (compareDecimalText(item.qtyApproved, '0') === 0) return 'removed';
  return compareDecimalText(item.qtyApproved, item.qtyOrdered) === 0 ? 'approved' : 'reduced';
}

/** Gösterim: `10.000` → `10`, `2.500` → `2.5`. */
export function formatOrderQty(value: string): string {
  if (!value.includes('.')) return value;
  return value.replace(/0+$/, '').replace(/\.$/, '');
}

export interface OrderActions {
  /** US-043 AC1–AC2: tam / kısmi onay (`orders.approve`, `submitted`). */
  readonly approve: boolean;
  /** US-043 AC3: red (`orders.approve`, `submitted`). */
  readonly reject: boolean;
  /** US-043 AC5: hazırlanıyor (`orders.prepare`, `approved`). */
  readonly prepare: boolean;
}

/** Detaydaki toptancı düğmeleri; kapsam ve kesin kural sunucuda (yalnız görünüm). */
export function orderActions(
  side: 'seller' | 'buyer',
  status: OrderStatus,
  permissions: readonly { readonly code: string }[],
): OrderActions {
  const codes = new Set(permissions.map((permission) => permission.code));
  const seller = side === 'seller';
  const decide = seller && status === 'submitted' && codes.has('orders.approve');
  return {
    approve: decide,
    reject: decide,
    prepare: seller && status === 'approved' && codes.has('orders.prepare'),
  };
}

/**
 * F4.5: detaydaki "İptal et" düğmesi (yalnız görünüm; kapsam ve kesin kural sunucuda).
 * Perakendeci `submitted` siparişi `orders.cancel_own` ile; toptancı `approved` / `preparing`
 * siparişi `orders.cancel` ile iptal eder (state-machines §3).
 */
export function orderCancelAllowed(
  side: 'seller' | 'buyer',
  status: OrderStatus,
  permissions: readonly { readonly code: string }[],
): boolean {
  const codes = new Set(permissions.map((permission) => permission.code));
  if (side === 'buyer') return status === 'submitted' && codes.has('orders.cancel_own');
  return (status === 'approved' || status === 'preparing') && codes.has('orders.cancel');
}

// ---------------------------------------------------------------- değiştirerek onay formu

export interface ApproveEdit {
  /** Satırın biriminde onaylanacak miktar metni (başlangıç: istenen miktar). */
  readonly qty: string;
  readonly reason: string;
  readonly lotNo: string;
  /** `YYYY-MM-DD` veya boş. */
  readonly expiryDate: string;
}

export interface ApproveItem {
  readonly id: string;
  readonly qtyOrdered: string;
}

export type ApproveFieldError = 'invalid_qty' | 'qty_increase' | 'invalid_date' | 'too_long';

export interface ApproveFormCheck {
  /** Satır kimliği → alan hatası (`qty`, `reason`, `lotNo`, `expiryDate`). */
  readonly fields: ReadonlyMap<
    string,
    { readonly field: keyof ApproveEdit; readonly error: ApproveFieldError }
  >;
  /** Tüm satırlar 0: onay yerine red önerilir (`ORDER_EMPTY_USE_REJECT`). */
  readonly allRemoved: boolean;
  /** İstenenden farklı satır sayısı. */
  readonly changedCount: number;
}

export function initialApproveEdits(items: readonly ApproveItem[]): Map<string, ApproveEdit> {
  return new Map(
    items.map((item) => [
      item.id,
      { qty: formatOrderQty(item.qtyOrdered), reason: '', lotNo: '', expiryDate: '' },
    ]),
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** İstemci denetimi (US-043 AC4: artırma yok); kat ve stok denetimi sunucuda. */
export function checkApproveForm(
  items: readonly ApproveItem[],
  edits: ReadonlyMap<string, ApproveEdit>,
): ApproveFormCheck {
  const fields = new Map<string, { field: keyof ApproveEdit; error: ApproveFieldError }>();
  let removed = 0;
  let changedCount = 0;
  for (const item of items) {
    const edit = edits.get(item.id);
    if (edit === undefined) continue;
    const qty = edit.qty.trim();
    if (!CART_QTY_PATTERN.test(qty)) {
      fields.set(item.id, { field: 'qty', error: 'invalid_qty' });
      continue;
    }
    const diff = compareDecimalText(qty, item.qtyOrdered);
    if (diff > 0) {
      fields.set(item.id, { field: 'qty', error: 'qty_increase' });
      continue;
    }
    if (diff !== 0) changedCount += 1;
    if (compareDecimalText(qty, '0') === 0) removed += 1;
    if (edit.reason.trim().length > 500) {
      fields.set(item.id, { field: 'reason', error: 'too_long' });
    } else if (edit.lotNo.trim().length > 64) {
      fields.set(item.id, { field: 'lotNo', error: 'too_long' });
    } else if (edit.expiryDate !== '' && !validIsoDate(edit.expiryDate)) {
      fields.set(item.id, { field: 'expiryDate', error: 'invalid_date' });
    }
  }
  return { fields, allRemoved: items.length > 0 && removed === items.length, changedCount };
}

/** Takvimde gerçekten var olan gün (`2027-02-30` gibi taşan gün geçersiz). */
function validIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** `POST /orders/{id}/approve` satırı (openapi gövdesi; verilmeyen alan yok sayılır). */
export interface ApproveLineBody {
  readonly itemId: string;
  readonly qtyApproved: string;
  readonly reason?: string;
  readonly lotNo?: string;
  readonly expiryDate?: string;
}

/**
 * `POST /orders/{id}/approve` satırları: yalnız miktarı değişen ya da lot / son kullanma girilen
 * satırlar (verilmeyen satır istenen miktarla onaylanır). Gerekçe yalnız değişen satırda gider.
 * Hiç satır yoksa `undefined` (tam onay, gövdesiz `lines`).
 */
export function buildApproveLines(
  items: readonly ApproveItem[],
  edits: ReadonlyMap<string, ApproveEdit>,
): ApproveLineBody[] | undefined {
  const lines: ApproveLineBody[] = [];
  for (const item of items) {
    const edit = edits.get(item.id);
    if (edit === undefined) continue;
    const qty = edit.qty.trim();
    const changed = compareDecimalText(qty, item.qtyOrdered) !== 0;
    const reason = edit.reason.trim();
    const lotNo = edit.lotNo.trim();
    if (!changed && lotNo === '' && edit.expiryDate === '') continue;
    lines.push({
      itemId: item.id,
      qtyApproved: changed ? qty : item.qtyOrdered,
      ...(changed && reason !== '' ? { reason } : {}),
      ...(lotNo !== '' ? { lotNo } : {}),
      ...(edit.expiryDate !== '' ? { expiryDate: edit.expiryDate } : {}),
    });
  }
  return lines.length === 0 ? undefined : lines;
}

/**
 * Onay hatasının satırı: `STOCK_INSUFFICIENT` → `details.lines[]` (satılabilir miktar), diğerleri
 * (`QTY_NOT_MULTIPLE`, `ORDER_QTY_INCREASE_NOT_ALLOWED`) → `details.itemId`.
 */
export interface ApproveErrorLine {
  readonly itemId: string;
  readonly availableQty?: string;
  readonly orderMultiple?: string;
}

export function approveErrorLines(code: string, details: unknown): ApproveErrorLine[] {
  if (typeof details !== 'object' || details === null) return [];
  const record = details as Record<string, unknown>;
  if (code === 'STOCK_INSUFFICIENT' && Array.isArray(record.lines)) {
    return record.lines.flatMap((line: unknown) => {
      if (typeof line !== 'object' || line === null) return [];
      const { itemId, availableQty } = line as Record<string, unknown>;
      return typeof itemId === 'string' && typeof availableQty === 'string'
        ? [{ itemId, availableQty }]
        : [];
    });
  }
  if (typeof record.itemId === 'string') {
    return [
      {
        itemId: record.itemId,
        ...(typeof record.orderMultiple === 'string'
          ? { orderMultiple: record.orderMultiple }
          : {}),
      },
    ];
  }
  return [];
}

// ---------------------------------------------------------------- F5.1b: teslimat (kargocu atama)

type DeliveryRef = { readonly status: string } | null;

/**
 * F5.1b: "Kargocu ata" / "Kargocuyu değiştir" düğmesi (yalnız görünüm; kapsam ve kesin kural
 * sunucuda). `preparing` siparişte atama, `ready_to_ship` + teslimat `assigned` iken değiştirme;
 * `in_transit` ve sonrasında düğme yok. Yalnız toptancı tarafı, `delivery.assign` izniyle.
 */
export function canAssignCourier(
  side: 'seller' | 'buyer',
  order: { readonly status: OrderStatus; readonly delivery: DeliveryRef },
  permissions: readonly { readonly code: string }[],
): 'assign' | 'change' | null {
  if (side !== 'seller') return null;
  if (!permissions.some((permission) => permission.code === 'delivery.assign')) return null;
  if (order.status === 'preparing' && order.delivery === null) return 'assign';
  if (
    order.status === 'ready_to_ship' &&
    order.delivery !== null &&
    order.delivery.status === 'assigned'
  ) {
    return 'change';
  }
  return null;
}

type ProviderDeliveryRef = { readonly status: string; readonly provider: string } | null;

/**
 * F5.5 (US-049 AC2): dış kargoda toptancının "Teslim edildi" düğmesi (yalnız görünüm; kapsam ve kesin
 * kural sunucuda). Toptancı tarafı, `delivery.assign`, sipariş `shipped`, teslimat `manual_carrier` yolda.
 */
export function carrierDeliveredAllowed(
  side: 'seller' | 'buyer',
  order: { readonly status: OrderStatus; readonly delivery: ProviderDeliveryRef },
  permissions: readonly { readonly code: string }[],
): boolean {
  return (
    side === 'seller' &&
    permissions.some((permission) => permission.code === 'delivery.assign') &&
    order.status === 'shipped' &&
    order.delivery?.provider === 'manual_carrier' &&
    order.delivery.status === 'in_transit'
  );
}

/**
 * F5.5 K2 = A: dış kargodaki yoldaki siparişi toptancı (`orders.cancel`) gerekçeyle iptal edebilir
 * (kendi kargocuda "teslim edilemedi" kaydı gerekir; o yol F5.2a'da API'de, ekranı ayrı adım).
 */
export function manualCarrierCancelAllowed(
  side: 'seller' | 'buyer',
  order: { readonly status: OrderStatus; readonly delivery: ProviderDeliveryRef },
  permissions: readonly { readonly code: string }[],
): boolean {
  return (
    side === 'seller' &&
    permissions.some((permission) => permission.code === 'orders.cancel') &&
    order.status === 'shipped' &&
    order.delivery?.provider === 'manual_carrier' &&
    order.delivery.status === 'in_transit'
  );
}

/** Teslimat listesi menüsü ve sayfası (`delivery.view`). */
export function canViewDeliveries(permissions: readonly { readonly code: string }[]): boolean {
  return permissions.some((permission) => permission.code === 'delivery.view');
}

/** Atama hatasının ekranda nereye ineceği (AC4). */
export type CourierAssignErrorTarget = 'field' | 'refresh' | 'general';

export function courierAssignErrorTarget(code: string): CourierAssignErrorTarget {
  if (code === 'COURIER_NOT_ELIGIBLE') return 'field';
  if (code === 'INVALID_STATE_TRANSITION') return 'refresh';
  return 'general';
}

export type DeliveryStatusTone = OrderStatusTone;

/** Teslimat rozeti: sipariş rozetleriyle aynı görünüm dili. */
export function deliveryStatusTone(status: string): DeliveryStatusTone {
  switch (status) {
    case 'assigned':
      return 'indigo';
    case 'in_transit':
    case 'delivered_pending':
      return 'violet';
    case 'confirmed':
    case 'resolved':
      return 'emerald';
    case 'disputed':
      return 'rose';
    default:
      return 'slate';
  }
}
