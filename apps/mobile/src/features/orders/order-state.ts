// Mobil sipariş ekranlarının saf kararları (F4.6c; US-043, US-048 liste/detay). React Native
// bileşenleri Node'da çalışmadığı için ekran durumu, süzgeç, satır hatası ve düğme kararları burada;
// `orders.test.ts` sınar. Kural ve gövde `@b2b/shared` `order-view.ts`'ten (web F4.6b ile aynı).
// Tutar ve durum yalnız sunucudan; istemci para hesaplamaz.
import {
  type ApproveEdit,
  type ApproveErrorLine,
  approveErrorLines,
  type ApproveFormCheck,
  formatOrderQty,
  ORDER_LIST_TABS,
  type OrderListTab,
  orderSide,
} from '@b2b/shared';
import { deliveryDecisionErrorTarget } from '@b2b/shared';
import { DeliveryError } from '../deliveries/api';
import { OrderError, type OrderFilters, type OrderSummary } from './api';

export type OrderSide = 'seller' | 'buyer';

/** Açılış sekmesi: toptancıda karar bekleyen iş önce ("Yeni"), perakendecide "Hamısı" (web ile aynı). */
export function defaultOrderTab(side: OrderSide): OrderListTab {
  return side === 'seller' ? 'new' : 'all';
}

/** Süzgeç seçenekleri hangi izinle okunur: toptancı müşterileri `connections.view`, perakendeci `catalog.browse`. */
export function canLoadFilterOptions(
  side: OrderSide,
  permissions: readonly { readonly code: string }[],
): boolean {
  const code = side === 'seller' ? 'connections.view' : 'catalog.browse';
  return permissions.some((permission) => permission.code === code);
}

export interface OrderFilterInput {
  readonly tab: OrderListTab;
  readonly counterpartyId: string | undefined;
  readonly branchId: string | undefined;
  readonly mine: boolean;
}

/** Ekran süzgeci → API süzgeci; "yalnız mənim" yalnız perakendecide (`mine`, F4.2b K1 = A). */
export function orderFilters(side: OrderSide, input: OrderFilterInput): OrderFilters {
  return {
    status: ORDER_LIST_TABS[input.tab],
    counterpartyId: input.counterpartyId,
    branchId: side === 'buyer' ? input.branchId : undefined,
    mine: side === 'buyer' && input.mine,
  };
}

export function hasActiveFilter(input: OrderFilterInput): boolean {
  return input.counterpartyId !== undefined || input.branchId !== undefined || input.mine;
}

/** Sayfalar düzleşir; alanla uyuşmayan satır (iki yetenekli işletme, Müfettiş #114) gösterilmez. */
export function visibleOrders(
  pages: readonly { readonly items: readonly OrderSummary[] }[] | undefined,
  businessId: string | undefined,
  side: OrderSide,
): OrderSummary[] {
  return (pages ?? [])
    .flatMap((page) => page.items)
    .filter((order) => orderSide(order, businessId) === side);
}

export type OrdersListState = 'loading' | 'error' | 'empty' | 'list';

export function ordersListState(input: {
  readonly loaded: boolean;
  readonly error: unknown;
  readonly rows: number;
}): OrdersListState {
  if (input.error !== null && input.error !== undefined) return 'error';
  if (!input.loaded) return 'loading';
  return input.rows === 0 ? 'empty' : 'list';
}

export type OrderDetailState = 'loading' | 'not_found' | 'error' | 'ready';

/** Detay: `404` (yok ya da kapsam dışı) ve alanla uyuşmayan sipariş "tapılmadı"; diğer hata yeniden dene. */
export function orderDetailState(input: {
  readonly order: { readonly sellerId: string; readonly buyerId: string } | undefined;
  readonly error: unknown;
  readonly businessId: string | undefined;
  readonly side: OrderSide;
}): OrderDetailState {
  if (input.error !== null && input.error !== undefined) {
    return input.error instanceof OrderError && input.error.code === 'NOT_FOUND'
      ? 'not_found'
      : 'error';
  }
  if (input.order === undefined) return 'loading';
  return orderSide(input.order, input.businessId) === input.side ? 'ready' : 'not_found';
}

/** Hata kodu (`OrderError` ya da başka bir `code` taşıyan hata). */
export function orderErrorCode(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'INTERNAL_ERROR';
}

/** Onay hatasının satırları (`STOCK_INSUFFICIENT` → satılabilir miktar, `QTY_NOT_MULTIPLE` → kat). */
export function approveServerLines(error: unknown): ApproveErrorLine[] {
  return error instanceof OrderError ? approveErrorLines(error.code, error.details) : [];
}

/** Çeviri anahtarı + değişkenler (ekran `t(key, params)` çağırır). */
export interface Message {
  readonly key: string;
  readonly params?: Readonly<Record<string, string>>;
}

/**
 * Genel hata satırı: satıra inen onay hatasında "satırlara bakın", diğerlerinde `errors.<kod>`.
 * Hata yoksa `null`.
 */
export function orderActionError(error: unknown): Message | null {
  if (error === null || error === undefined) return null;
  if (approveServerLines(error).length > 0) return { key: 'orders.approve.error.lines' };
  return { key: `errors.${orderErrorCode(error)}` };
}

/**
 * Satır miktarı hatası: önce istemci denetimi (artırma, biçim), sonra sunucu satır hatası. Miktarı
 * son gönderimden sonra değiştirilen satırın sunucu hatası bayattır, gösterilmez (Müfettiş #115 N1).
 */
export function lineQtyError(input: {
  readonly itemId: string;
  readonly unit: string;
  readonly check: ApproveFormCheck;
  readonly error: unknown;
  readonly touched: ReadonlySet<string>;
}): Message | null {
  const local = input.check.fields.get(input.itemId);
  if (local?.field === 'qty') return { key: `orders.approve.error.${local.error}` };
  if (input.touched.has(input.itemId)) return null;
  const server = approveServerLines(input.error).find((line) => line.itemId === input.itemId);
  if (server === undefined) return null;
  if (server.availableQty !== undefined) {
    return {
      key: 'orders.approve.error.stock',
      params: { qty: formatOrderQty(server.availableQty), unit: input.unit },
    };
  }
  if (server.orderMultiple !== undefined) {
    return {
      key: 'orders.approve.error.multiple',
      params: { multiple: formatOrderQty(server.orderMultiple), unit: input.unit },
    };
  }
  return { key: `errors.${orderErrorCode(input.error)}` };
}

/** Gerekçe / lot / son kullanma alanının istemci hatası. */
export function lineFieldError(
  check: ApproveFormCheck,
  itemId: string,
  field: Exclude<keyof ApproveEdit, 'qty'>,
): Message | null {
  const local = check.fields.get(itemId);
  return local?.field === field ? { key: `orders.approve.error.${local.error}` } : null;
}

/** Değiştirerek onay gönderilebilir mi: alan hatası yok, hepsi 0 değil (o durumda red önerilir). */
export function canSubmitApprove(check: ApproveFormCheck, busy: boolean): boolean {
  return !busy && check.fields.size === 0 && !check.allRemoved;
}

/**
 * Müfettiş #115 M1 (mobilde de aynı): tam onay satır hatasıyla düşerse düzenleme kendiliğinden
 * açılır ve satılabilir miktar satırda görünür.
 */
export function opensEditorOnError(error: unknown): boolean {
  return approveServerLines(error).length > 0;
}

// ---------------------------------------------------------------- F5.3b: teslim onayı ve itiraz

/**
 * Ağ hatası mı: sunucu yanıtı yok (`OrderError` değil) ya da fotoğraf deposu yanıtı yok
 * (`UPLOAD_FAILED`). Cihaz ağ durumu paketi yok (kapalı paket listesi); çevrimdışılık son isteğin
 * ağ hatasıyla anlaşılır, düğmeler bir sonraki başarılı yenilemeye kadar kapalı kalır.
 */
export function isOfflineFailure(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  if (error instanceof OrderError) return false;
  if (error instanceof DeliveryError) return error.code === 'UPLOAD_FAILED';
  return true;
}

export interface DeliveryDecisionState {
  /** Düğmeler kapalı ve çevrimdışı bilgisi görünür. */
  readonly offline: boolean;
  /** `409`: durum değişti, bilgi + sayfa yenilenir. */
  readonly conflict: boolean;
  /** Genel hata satırı (çevrimdışı ve çakışma dışı). */
  readonly message: Message | null;
}

/** Onay / itiraz isteği ve sipariş yenilemesinin hatalarından ekran durumu. */
export function deliveryDecisionState(
  actionError: unknown,
  refetchError: unknown,
): DeliveryDecisionState {
  const offline = isOfflineFailure(actionError) || isOfflineFailure(refetchError);
  if (offline) return { offline: true, conflict: false, message: null };
  if (actionError === null || actionError === undefined) {
    return { offline: false, conflict: false, message: null };
  }
  const code = orderErrorCode(actionError);
  if (deliveryDecisionErrorTarget(code) === 'refresh') {
    return { offline: false, conflict: true, message: null };
  }
  return { offline: false, conflict: false, message: { key: `errors.${code}` } };
}
