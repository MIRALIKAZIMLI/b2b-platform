'use client';
// Siparişler (F4.6b; openapi `GET /api/v1/orders`, `GET /api/v1/orders/{id}` (F4.6a), `POST
// /api/v1/orders/{id}/approve | reject | prepare` (F4.4a), `cancel` (F4.5), `reorder` (F4.8)). Yalnız `packages/api-client`.
// Onay `Idempotency-Key` ister: her tıklamada yeni (çift tıklama düğme kilidiyle önlenir, R55; hata
// sonrası düzeltilmiş gövde aynı anahtarla gitmesin). Karar sonrası liste ve detay sunucudan yenilenir.
import type { components } from '@b2b/api-client';
import {
  type ApproveLineBody,
  buildDisputeBody,
  CONNECTION_PAGE_MAX,
  createIdempotencyKey,
  type DisputeForm,
  type OrderStatus,
} from '@b2b/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { sameOriginUploadUrl } from '../products/api';
import { CART_KEY } from '../cart/api';
import { ApiError } from '../admin-sellers/api';

export type OrderSummary = components['schemas']['OrderSummary'];
export type OrderList = components['schemas']['OrderList'];
export type Order = components['schemas']['Order'];
export type OrderItem = Order['items'][number];
export type OrderDecision = components['schemas']['OrderDecisionResult'];
export type ReorderResult = components['schemas']['ReorderResult'];

export const ORDERS_KEY = ['orders'] as const;

export interface OrderFilters {
  readonly status: readonly OrderStatus[];
  readonly branchId?: string | undefined;
  readonly counterpartyId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly mine?: boolean | undefined;
}

const PAGE = 20;

/** Liste: en yeni önce, sonraki sayfa yalnız `nextCursor` ile (Müfettiş #114 notu). */
export function useOrders(businessId: string | undefined, filters: OrderFilters) {
  return useInfiniteQuery({
    queryKey: [...ORDERS_KEY, 'list', businessId ?? null, filters],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<OrderList> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/orders', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: {
            limit: PAGE,
            ...(filters.status.length > 0 ? { status: [...filters.status] } : {}),
            ...(filters.branchId === undefined ? {} : { branchId: filters.branchId }),
            ...(filters.counterpartyId === undefined
              ? {}
              : { counterpartyId: filters.counterpartyId }),
            ...(filters.from === undefined ? {} : { from: filters.from }),
            ...(filters.to === undefined ? {} : { to: filters.to }),
            ...(filters.mine === true ? { mine: true } : {}),
            ...(pageParam === undefined ? {} : { cursor: pageParam }),
          },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useOrder(businessId: string | undefined, id: string) {
  return useQuery({
    queryKey: [...ORDERS_KEY, 'detail', businessId ?? null, id],
    enabled: businessId !== undefined,
    retry: false,
    queryFn: async (): Promise<Order> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/orders/{id}', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
  });
}

function useRefreshOrders() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ORDERS_KEY });
}

/** US-043 AC1–AC2, AC4: tam (`lines` yok) veya kısmi onay. */
export function useApproveOrder(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (lines: ApproveLineBody[] | undefined): Promise<OrderDecision> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/approve', {
        params: {
          header: {
            'X-Business-Id': businessId ?? '',
            'Idempotency-Key': createIdempotencyKey('order'),
          },
          path: { id },
        },
        body: lines === undefined ? {} : { lines },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** US-043 AC3: red (gerekçe zorunlu). */
export function useRejectOrder(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (reason: string): Promise<OrderDecision> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/reject', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
        body: { reason: reason.trim() },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** F4.5: iptal (perakendeci `submitted`, toptancı `approved` / `preparing`; gerekçe zorunlu). */
export function useCancelOrder(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (reason: string): Promise<OrderDecision> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/cancel', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
        body: { reason: reason.trim() },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** US-043 AC5: "Hazırlanır". */
export function usePrepareOrder(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (): Promise<OrderDecision> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/prepare', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

export interface CounterpartyOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Toptancının müşteri süzgeci: aktif bağlantılar (ilk sayfa, `CONNECTION_PAGE_MAX`; `connections.view` yoksa süzgeç yok).
 * Perakendecinin toptancı ve şube süzgeci `useBrowseOptions`'tan gelir.
 */
export function useCustomerOptions(businessId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...ORDERS_KEY, 'customers', businessId ?? null],
    enabled: businessId !== undefined && enabled,
    retry: false,
    queryFn: async (): Promise<CounterpartyOption[]> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/connections', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: { limit: CONNECTION_PAGE_MAX, status: 'active' },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data.items.flatMap((item) =>
        item.counterpartyName === null ? [] : [{ id: item.buyerId, name: item.counterpartyName }],
      );
    },
  });
}

export type DocumentRef = components['schemas']['DocumentRef'];

/** US-044 AC1: sipariş belgesini iste (`202` üretiliyor, `200` hazır). */
export async function requestOrderDocument(
  businessId: string | undefined,
  id: string,
): Promise<DocumentRef> {
  const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/document', {
    params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
  });
  if (data === undefined) throw new ApiError(error, response.status);
  return data;
}

/** US-044 AC1: belge durumu ve süreli indirme bağlantısı. */
export async function fetchDocument(
  businessId: string | undefined,
  id: string,
): Promise<DocumentRef> {
  const { data, error, response } = await webApi.client.GET('/api/v1/documents/{id}', {
    params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
  });
  if (data === undefined) throw new ApiError(error, response.status);
  return data;
}

/**
 * F4.8 (US-045 AC1): siparişin kalemlerini şubesinin sepetine yazar; sepet önbelleği yenilenir.
 * Idempotency-Key gerekmez (K2 = A: ikinci çağrı aynı sonuç).
 */
export function useReorder(businessId: string | undefined, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<ReorderResult> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/reorder', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CART_KEY }),
  });
}

/** İtiraz fotoğrafı için kabul edilen türler (API `files` ile aynı, NFR-49). */
export const DISPUTE_PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/**
 * F5.3a / US-048 AC1: perakendeci teslimi onaylar. Onay `Idempotency-Key` ile gider; her tıklamada
 * yeni anahtar (çift tıklama düğme kilidiyle önlenir). 409 (süre doldu, başkası onayladı) hata olarak
 * döner, ekran bilgi gösterip sayfayı yeniler; yenileme `onSettled` ile her durumda yapılır.
 */
export function useConfirmDelivery(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (): Promise<Order> => {
      const { data, error, response } = await webApi.client.POST(
        '/api/v1/orders/{id}/confirm-delivery',
        {
          params: {
            header: {
              'X-Business-Id': businessId ?? '',
              'Idempotency-Key': createIdempotencyKey('order'),
            },
            path: { id },
          },
        },
      );
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/**
 * US-048 AC2: itiraz. Fotoğraf varsa `dispute_photo` amacıyla yüklenir (yükleme adresi → PUT →
 * `complete`), sonra itiraz gönderilir. 🔒 Açıklama yalnız istek gövdesinde gider; hata nesnesine
 * (`ApiError`) yalnız kod ve durum girer.
 */
export function useDisputeOrder(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  const header = { 'X-Business-Id': businessId ?? '' };
  return useMutation({
    mutationFn: async (input: { form: DisputeForm; photo: File | null }): Promise<Order> => {
      let fileId: string | undefined;
      if (input.photo !== null) {
        const upload = await webApi.client.POST('/api/v1/files/upload-url', {
          params: { header },
          body: {
            purpose: 'dispute_photo',
            contentType: input.photo.type,
            sizeBytes: input.photo.size,
          },
        });
        if (upload.data === undefined) throw new ApiError(upload.error, upload.response.status);
        const put = await fetch(sameOriginUploadUrl(upload.data.uploadUrl), {
          method: 'PUT',
          headers: upload.data.headers,
          body: input.photo,
        });
        if (!put.ok) throw new ApiError(undefined, put.status);
        const done = await webApi.client.POST('/api/v1/files/{id}/complete', {
          params: { header, path: { id: upload.data.fileId } },
        });
        if (done.data === undefined) throw new ApiError(done.error, done.response.status);
        fileId = upload.data.fileId;
      }
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/dispute', {
        params: {
          header: { ...header, 'Idempotency-Key': createIdempotencyKey('order') },
          path: { id },
        },
        body: buildDisputeBody(input.form, fileId),
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** Gövde: `buildResolveDisputeBody` çıktısı (openapi `resolve-dispute`). */
export type ResolveDisputeBody =
  | {
      readonly decision: 'accept';
      readonly note: string;
      readonly lines: { itemId: string; qtyDelivered: string }[];
    }
  | { readonly decision: 'reject'; readonly note: string };

/**
 * F5.4 / US-048 AC4: toptancı itirazı çözer. `Idempotency-Key` zorunlu ve pencere başına **sabit**
 * (çift tıklama ya da ağ tekrarı tek sonuç; para yazımı). `409` bilgi + yenileme; 🔒 not yalnız gövdede.
 */
export function useResolveDispute(businessId: string | undefined, id: string) {
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (input: { body: ResolveDisputeBody; key: string }): Promise<Order> => {
      const { data, error, response } = await webApi.client.POST(
        '/api/v1/orders/{id}/resolve-dispute',
        {
          params: {
            header: { 'X-Business-Id': businessId ?? '', 'Idempotency-Key': input.key },
            path: { id },
          },
          body: input.body,
        },
      );
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}
