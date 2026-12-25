// Sipariş sorguları — mobil (F4.6c). Karar sonrası liste ve detay sunucudan yenilenir (durum ve
// tutarlar yalnız sunucudan). Onay `Idempotency-Key`'i her dokunuşta yeni; istek sürerken düğmeler
// kilitli (R55; hata sonrası düzeltilmiş gövde aynı anahtarla gitmez).
import {
  type ApproveLineBody,
  buildDisputeBody,
  createIdempotencyKey,
  type DisputeForm,
} from '@b2b/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import { uploadDeliveryPhoto } from '../deliveries/api';
import { photoSize, putPhotoFile } from '../deliveries/queue-storage';
import {
  approveOrder,
  cancelOrder,
  confirmOrderDelivery,
  disputeOrder,
  fetchCustomerOptions,
  fetchOrder,
  fetchOrders,
  type OrderFilters,
  prepareOrder,
  rejectOrder,
  reorderOrder,
} from './api';
import { CART_KEY } from '../cart/queries';

export const ORDERS_KEY = ['orders'] as const;

export function useOrders(businessId: string | undefined, filters: OrderFilters) {
  return useInfiniteQuery({
    queryKey: [...ORDERS_KEY, 'list', businessId ?? null, filters],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchOrders(mobileApi().client, businessId ?? '', filters, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useOrder(businessId: string | undefined, id: string | undefined) {
  return useQuery({
    queryKey: [...ORDERS_KEY, 'detail', businessId ?? null, id ?? null],
    enabled: businessId !== undefined && id !== undefined,
    retry: false,
    queryFn: () => fetchOrder(mobileApi().client, businessId ?? '', id ?? ''),
  });
}

export function useCustomerOptions(businessId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...ORDERS_KEY, 'customers', businessId ?? null],
    enabled: businessId !== undefined && enabled,
    retry: false,
    queryFn: () => fetchCustomerOptions(mobileApi().client, businessId ?? ''),
  });
}

/** Onay / red / hazırlık / iptal (F4.5); her biri bitince sipariş önbelleği yenilenir. */
export function useOrderDecisions(businessId: string | undefined, id: string) {
  const client = useQueryClient();
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ORDERS_KEY });
  };
  const approve = useMutation({
    mutationFn: (lines: ApproveLineBody[] | undefined) =>
      approveOrder(mobileApi().client, businessId ?? '', id, lines, createIdempotencyKey('order')),
    onSettled: refresh,
  });
  const reject = useMutation({
    mutationFn: (reason: string) => rejectOrder(mobileApi().client, businessId ?? '', id, reason),
    onSettled: refresh,
  });
  const prepare = useMutation({
    mutationFn: () => prepareOrder(mobileApi().client, businessId ?? '', id),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: (reason: string) => cancelOrder(mobileApi().client, businessId ?? '', id, reason),
    onSettled: refresh,
  });
  return { approve, reject, prepare, cancel };
}

/** F4.8: tekrar sipariş; bitince sepet önbelleği yenilenir. */
export function useReorder(businessId: string | undefined, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => reorderOrder(mobileApi().client, businessId ?? '', id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: CART_KEY });
    },
  });
}

/**
 * F5.3b (US-048 AC1–AC2): teslim onayı ve itiraz. Çevrimdışı kuyruk yok: istek gitmezse hata ekrana
 * döner. İtiraz fotoğrafı `dispute_photo` amacıyla yüklenir (F5.2b yardımcısı), sonra itiraz gider.
 * Her ikisi bitince (hata dahil: 409 sonrası) sipariş önbelleği yenilenir.
 */
export function useDeliveryDecisions(businessId: string | undefined, id: string) {
  const client = useQueryClient();
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ORDERS_KEY });
  };
  const confirm = useMutation({
    mutationFn: () =>
      confirmOrderDelivery(mobileApi().client, businessId ?? '', id, createIdempotencyKey('order')),
    onSettled: refresh,
  });
  const dispute = useMutation({
    mutationFn: async (input: { readonly form: DisputeForm; readonly photoUri: string | null }) => {
      let fileId: string | undefined;
      if (input.photoUri !== null) {
        fileId = await uploadDeliveryPhoto(
          mobileApi().client,
          businessId ?? '',
          { path: input.photoUri, sizeBytes: photoSize(input.photoUri) },
          putPhotoFile,
          'dispute_photo',
        );
      }
      return disputeOrder(
        mobileApi().client,
        businessId ?? '',
        id,
        createIdempotencyKey('order'),
        buildDisputeBody(input.form, fileId),
      );
    },
    onSettled: refresh,
  });
  return { confirm, dispute };
}
