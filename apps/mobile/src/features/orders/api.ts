// Siparişler — mobil (F4.6c; openapi `GET /api/v1/orders`, `GET /api/v1/orders/{id}` (F4.6a),
// `POST /api/v1/orders/{id}/approve | reject | prepare` (F4.4a), `cancel` (F4.5), `reorder` (F4.8); web F4.6b `api.ts` karşılığı).
// Saf: istemci parametreyle gelir (test edilebilir, expo yok). Yalnız `packages/api-client`.
// İstemciden fiyat, tutar veya durum gönderilmez; onay gövdesi yalnız miktar / gerekçe / lot.
import type { ApiClient, components } from '@b2b/api-client';
import {
  type ApproveLineBody,
  CONNECTION_PAGE_MAX,
  type DisputeType,
  type OrderStatus,
} from '@b2b/shared';

export type OrderSummary = components['schemas']['OrderSummary'];
export type OrderList = components['schemas']['OrderList'];
export type Order = components['schemas']['Order'];
export type OrderItem = Order['items'][number];
export type OrderDecision = components['schemas']['OrderDecisionResult'];
export type ReorderResult = components['schemas']['ReorderResult'];

/** API hata gövdesinden `code`, `details` ve HTTP durumu (onay hatası satıra iner). */
export class OrderError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(body: unknown, status: number) {
    const record =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const code = typeof record.code === 'string' ? record.code : 'INTERNAL_ERROR';
    super(code);
    this.code = code;
    this.status = status;
    this.details = record.details;
  }
}

export interface OrderFilters {
  readonly status: readonly OrderStatus[];
  readonly branchId?: string | undefined;
  readonly counterpartyId?: string | undefined;
  readonly mine?: boolean | undefined;
}

export const ORDER_PAGE = 20;

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

/** Liste: en yeni önce; sonraki sayfa yalnız `nextCursor` ile (Müfettiş #114 notu). */
export async function fetchOrders(
  client: ApiClient,
  businessId: string,
  filters: OrderFilters,
  cursor: string | undefined,
): Promise<OrderList> {
  const { data, error, response } = await client.GET('/api/v1/orders', {
    params: {
      header: header(businessId),
      query: {
        limit: ORDER_PAGE,
        ...(filters.status.length > 0 ? { status: [...filters.status] } : {}),
        ...(filters.branchId === undefined ? {} : { branchId: filters.branchId }),
        ...(filters.counterpartyId === undefined ? {} : { counterpartyId: filters.counterpartyId }),
        ...(filters.mine === true ? { mine: true } : {}),
        ...(cursor === undefined ? {} : { cursor }),
      },
    },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

export async function fetchOrder(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<Order> {
  const { data, error, response } = await client.GET('/api/v1/orders/{id}', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-043 AC1–AC2, AC4: tam (`lines` yok) veya kısmi onay; `Idempotency-Key` her dokunuşta yeni. */
export async function approveOrder(
  client: ApiClient,
  businessId: string,
  id: string,
  lines: ApproveLineBody[] | undefined,
  idempotencyKey: string,
): Promise<OrderDecision> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/approve', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey }, path: { id } },
    body: lines === undefined ? {} : { lines },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-043 AC3: red (gerekçe zorunlu). */
export async function rejectOrder(
  client: ApiClient,
  businessId: string,
  id: string,
  reason: string,
): Promise<OrderDecision> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/reject', {
    params: { header: header(businessId), path: { id } },
    body: { reason: reason.trim() },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** F4.5: iptal (perakendeci `submitted`, toptancı `approved` / `preparing`; gerekçe zorunlu). */
export async function cancelOrder(
  client: ApiClient,
  businessId: string,
  id: string,
  reason: string,
): Promise<OrderDecision> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/cancel', {
    params: { header: header(businessId), path: { id } },
    body: { reason: reason.trim() },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-043 AC5: "Hazırlanır". */
export async function prepareOrder(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<OrderDecision> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/prepare', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

export interface CounterpartyOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Toptancının müşteri süzgeci: aktif bağlantılar (ilk sayfa, `CONNECTION_PAGE_MAX`; web ile aynı).
 * Perakendecinin toptancı ve şube süzgeci `GET /browse/options`'tan gelir.
 */
export async function fetchCustomerOptions(
  client: ApiClient,
  businessId: string,
): Promise<CounterpartyOption[]> {
  const { data, error, response } = await client.GET('/api/v1/connections', {
    params: { header: header(businessId), query: { limit: CONNECTION_PAGE_MAX, status: 'active' } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data.items.flatMap((item) =>
    item.counterpartyName === null ? [] : [{ id: item.buyerId, name: item.counterpartyName }],
  );
}

export type DocumentRef = components['schemas']['DocumentRef'];

/** US-044 AC1 (F4.7): sipariş belgesini iste (`202` üretiliyor, `200` hazır). */
export async function requestOrderDocument(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<DocumentRef> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/document', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-044 AC1 (F4.7): belge durumu ve süreli indirme bağlantısı. */
export async function fetchDocument(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<DocumentRef> {
  const { data, error, response } = await client.GET('/api/v1/documents/{id}', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** F4.8 (US-045 AC1): siparişin kalemlerini şubesinin sepetine yazar (Idempotency-Key gerekmez). */
export async function reorderOrder(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<ReorderResult> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/reorder', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-048 AC1: perakendeci teslimi onaylar (`Idempotency-Key` her dokunuşta yeni; 409 hata olarak döner). */
export async function confirmOrderDelivery(
  client: ApiClient,
  businessId: string,
  id: string,
  idempotencyKey: string,
): Promise<Order> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/confirm-delivery', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey }, path: { id } },
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}

/** US-048 AC2: itiraz. 🔒 Açıklama yalnız istek gövdesinde; hata nesnesine kod, ayrıntı ve durum girer. */
export async function disputeOrder(
  client: ApiClient,
  businessId: string,
  id: string,
  idempotencyKey: string,
  body: { readonly type: DisputeType; readonly description: string; readonly fileId?: string },
): Promise<Order> {
  const { data, error, response } = await client.POST('/api/v1/orders/{id}/dispute', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey }, path: { id } },
    body,
  });
  if (data === undefined) throw new OrderError(error, response.status);
  return data;
}
