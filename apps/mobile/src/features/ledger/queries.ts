// "Borcum" sorguları — mobil (F5.6c). Yalnız okuma; anahtarlar web F5.6b ile aynı kök (`ledger`).
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import {
  fetchCounterpartyBalance,
  fetchLedgerBalances,
  fetchLedgerEntries,
  type LedgerEntryFilters,
} from './api';

export const LEDGER_KEY = ['ledger'] as const;

export function useLedgerBalances(businessId: string | undefined) {
  return useInfiniteQuery({
    queryKey: [...LEDGER_KEY, 'balances', businessId ?? null],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchLedgerBalances(mobileApi().client, businessId ?? '', pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCounterpartyBalance(businessId: string | undefined, counterpartyId: string) {
  return useQuery({
    queryKey: [...LEDGER_KEY, 'balance', businessId ?? null, counterpartyId],
    enabled: businessId !== undefined && counterpartyId !== '',
    retry: false,
    queryFn: () => fetchCounterpartyBalance(mobileApi().client, businessId ?? '', counterpartyId),
  });
}

export function useLedgerEntries(businessId: string | undefined, filters: LedgerEntryFilters) {
  return useInfiniteQuery({
    queryKey: [...LEDGER_KEY, 'entries', businessId ?? null, filters],
    enabled: businessId !== undefined && filters.counterpartyId !== '' && filters.currency !== '',
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchLedgerEntries(mobileApi().client, businessId ?? '', filters, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
