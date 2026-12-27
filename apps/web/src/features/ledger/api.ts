'use client';
// Cari (F5.6b; openapi `GET /api/v1/ledger/balances`, `GET /api/v1/ledger/entries`,
// `POST /api/v1/ledger/opening-balances`, `POST /api/v1/ledger/adjustments`). Yalnız
// `packages/api-client`. Kayıt sonrası bakiye ve hareketler sunucudan yenilenir. Gerekçe (`note`)
// hata nesnesine ve loga girmez: hatada yalnız API kodu taşınır.
import type { components } from '@b2b/api-client';
import { ledgerCursorBefore } from '@b2b/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';

export type LedgerBalance = components['schemas']['Balance'];
export type LedgerEntryRow = components['schemas']['LedgerEntryRow'];
export type LedgerEntryPage = components['schemas']['LedgerEntryPage'];
export type LedgerEntry = components['schemas']['LedgerEntry'];
export type OpeningBalanceBody = components['schemas']['LedgerOpeningBalanceInput'];
export type AdjustmentBody = components['schemas']['LedgerAdjustmentInput'];

export const LEDGER_KEY = ['ledger'] as const;
const BALANCE_PAGE = 50;
const ENTRY_PAGE = 50;

/** Bakiye listesi (karşı taraf kimliği sırası); sonraki sayfa `nextCursor` ile. */
export function useLedgerBalances(businessId: string | undefined) {
  return useInfiniteQuery({
    queryKey: [...LEDGER_KEY, 'balances', businessId ?? null],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await webApi.client.GET('/api/v1/ledger/balances', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: { limit: BALANCE_PAGE, ...(pageParam === undefined ? {} : { cursor: pageParam }) },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/**
 * Tek karşı tarafın bakiye satırları (para birimi başına; ad ve bağlantı durumu buradan). Hareketi
 * olmayan çiftte boş dizi (açılış henüz girilmemiş).
 */
export function useCounterpartyBalance(businessId: string | undefined, counterpartyId: string) {
  return useQuery({
    queryKey: [...LEDGER_KEY, 'balance', businessId ?? null, counterpartyId],
    enabled: businessId !== undefined,
    retry: false,
    queryFn: async (): Promise<LedgerBalance[]> => {
      const cursor = ledgerCursorBefore(counterpartyId);
      const { data, error, response } = await webApi.client.GET('/api/v1/ledger/balances', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: { limit: 1, ...(cursor === undefined ? {} : { cursor }) },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data.items.filter((item) => item.counterpartyId === counterpartyId);
    },
  });
}

export interface LedgerEntryFilters {
  readonly counterpartyId: string;
  readonly currency: string;
  readonly from: string;
  readonly to: string;
}

/** US-050 AC2: devir (`openingCarry`) + yürüyen bakiyeli hareketler; boş tarih gönderilmez. */
export function useLedgerEntries(businessId: string | undefined, filters: LedgerEntryFilters) {
  return useInfiniteQuery({
    queryKey: [...LEDGER_KEY, 'entries', businessId ?? null, filters],
    enabled: businessId !== undefined && filters.currency !== '',
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<LedgerEntryPage> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/ledger/entries', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: {
            counterpartyId: filters.counterpartyId,
            currency: filters.currency,
            limit: ENTRY_PAGE,
            ...(filters.from === '' ? {} : { from: filters.from }),
            ...(filters.to === '' ? {} : { to: filters.to }),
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

export interface LedgerPost<T> {
  readonly body: T;
  /** Onay adımında bir kez üretilir; aynı gövdenin yeniden denemesi aynı anahtarla gider. */
  readonly idempotencyKey: string;
}

function useRefreshLedger() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: LEDGER_KEY });
}

/** S5 = A: açılış bakiyesi (çift + para birimi başına bir kez; ikincisi 409). */
export function usePostOpeningBalance(businessId: string | undefined) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: async ({ body, idempotencyKey }: LedgerPost<OpeningBalanceBody>) => {
      const { data, error, response } = await webApi.client.POST(
        '/api/v1/ledger/opening-balances',
        {
          params: {
            header: { 'X-Business-Id': businessId ?? '', 'Idempotency-Key': idempotencyKey },
          },
          body,
        },
      );
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** S6 = A: elle düzeltme (borç ya da alacak, gerekçe zorunlu). */
export function usePostAdjustment(businessId: string | undefined) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: async ({ body, idempotencyKey }: LedgerPost<AdjustmentBody>) => {
      const { data, error, response } = await webApi.client.POST('/api/v1/ledger/adjustments', {
        params: {
          header: { 'X-Business-Id': businessId ?? '', 'Idempotency-Key': idempotencyKey },
        },
        body,
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: refresh,
  });
}

/** F5.8 (US-052 AC1): ekstre iste (`202` üretiliyor, `200` hazır); durum `fetchDocument` ile. */
export async function requestStatement(
  businessId: string | undefined,
  body: { counterpartyId: string; from: string; to: string },
): Promise<components['schemas']['DocumentRef']> {
  const { data, error, response } = await webApi.client.POST('/api/v1/statements', {
    params: { header: { 'X-Business-Id': businessId ?? '' } },
    body,
  });
  if (data === undefined) throw new ApiError(error, response.status);
  return data;
}
