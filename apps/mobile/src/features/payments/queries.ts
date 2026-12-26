// Tahsilat sorguları — mobil (F5.7b). Anahtar kökleri web ile aynı (`payments`, `courier-cash`).
import type { CourierCashStatus, PaymentCreateInput } from '@b2b/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import { LEDGER_KEY } from '../ledger/queries';
import { fetchMyCash, fetchPayments, postPayment } from './api';

export const PAYMENTS_KEY = ['payments'] as const;
export const MY_CASH_KEY = ['courier-cash', 'mine'] as const;

export function useMyCash(businessId: string | undefined, status: CourierCashStatus) {
  return useInfiniteQuery({
    queryKey: [...MY_CASH_KEY, businessId ?? null, status],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchMyCash(mobileApi().client, businessId ?? '', status, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useMyPayments(businessId: string | undefined) {
  return useInfiniteQuery({
    queryKey: [...PAYMENTS_KEY, businessId ?? null, 'mine'],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchPayments(mobileApi().client, businessId ?? '', pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePostPayment(businessId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: PaymentCreateInput; idempotencyKey: string }) =>
      postPayment(mobileApi().client, businessId ?? '', body, idempotencyKey),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: PAYMENTS_KEY }),
        client.invalidateQueries({ queryKey: LEDGER_KEY }),
      ]);
    },
  });
}
