'use client';
// Tahsilat ve kargocu nakdi (F5.7b; openapi `POST/GET /api/v1/payments`,
// `POST /api/v1/payments/{id}/review`, `GET /api/v1/courier-cash`,
// `POST /api/v1/courier-cash/{id}/hand-over`). Yalnız `packages/api-client`. Kayıt sonrası tahsilat,
// nakit ve cari sorguları yenilenir. Not (`note`) hata nesnesine ve loga girmez: hatada yalnız API kodu.
import type { components } from '@b2b/api-client';
import type { CourierCashStatus, PaymentCreateInput, PaymentStatus } from '@b2b/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';
import { LEDGER_KEY } from '../ledger/api';

export type Payment = components['schemas']['Payment'];
export type PaymentInput = components['schemas']['PaymentInput'];
export type CourierCash = components['schemas']['CourierCash'];
export type CourierCashList = components['schemas']['CourierCashList'];

export const PAYMENTS_KEY = ['payments'] as const;
export const COURIER_CASH_KEY = ['courier-cash'] as const;
const PAGE = 50;

/** Tahsilat listesi (durum sekmesi); sıra `receivedAt` azalan, imleçle. */
export function usePayments(businessId: string | undefined, status: PaymentStatus) {
  return useInfiniteQuery({
    queryKey: [...PAYMENTS_KEY, businessId ?? null, status],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await webApi.client.GET('/api/v1/payments', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: { status, limit: PAGE, ...(pageParam === undefined ? {} : { cursor: pageParam }) },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Kargocu nakdi (süzgeç: durum, kargocu); `totals` süzgece uyan tüm satırların toplamı. */
export function useCourierCash(
  businessId: string | undefined,
  filter: { readonly status: CourierCashStatus; readonly courierMembershipId: string },
) {
  return useInfiniteQuery({
    queryKey: [...COURIER_CASH_KEY, businessId ?? null, filter],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<CourierCashList> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/courier-cash', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: {
            status: filter.status,
            limit: PAGE,
            ...(filter.courierMembershipId === ''
              ? {}
              : { courierMembershipId: filter.courierMembershipId }),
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

function useRefresh() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: PAYMENTS_KEY }),
      client.invalidateQueries({ queryKey: COURIER_CASH_KEY }),
      client.invalidateQueries({ queryKey: LEDGER_KEY }),
    ]);
  };
}

/** US-051 AC1/AC4: tahsilat girişi. Anahtar özet adımında bir kez üretilir (çift tıklama tek kayıt). */
export function usePostPayment(businessId: string | undefined) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({
      body,
      idempotencyKey,
    }: {
      body: PaymentCreateInput;
      idempotencyKey: string;
    }) => {
      const { note, ...rest } = body;
      const payload: PaymentInput = { ...rest, ...(note === undefined ? {} : { note }) };
      const { data, error, response } = await webApi.client.POST('/api/v1/payments', {
        params: {
          header: { 'X-Business-Id': businessId ?? '', 'Idempotency-Key': idempotencyKey },
        },
        body: payload,
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** US-051 AC4: temsilci tahsilatına karar. `409` (başkası karar verdi) de listeyi yeniler. */
export function useReviewPayment(businessId: string | undefined) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({
      id,
      decision,
      note,
    }: {
      id: string;
      decision: 'post' | 'reject';
      note?: string | undefined;
    }) => {
      const { data, error, response } = await webApi.client.POST('/api/v1/payments/{id}/review', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } },
        body: { decision, ...(note === undefined || note === '' ? {} : { note }) },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** US-051 AC3: nakit teslim alındı (`held → handed_over`, bir kez; ikincisi `409`). */
export function useHandOverCash(businessId: string | undefined) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { data, error, response } = await webApi.client.POST(
        '/api/v1/courier-cash/{id}/hand-over',
        { params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id } } },
      );
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}
