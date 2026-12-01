// Perakendecinin ürün ekranı sorguları — mobil (F3.12c). Salt okunur; değişiklik yok.
import type { BrowseQueryParams } from '@b2b/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import { fetchBrandOptions, fetchBrowseOptions, fetchBrowseProducts, fetchCategories } from './api';
import { nextBrowseCursor } from './browse-state';

export const BROWSE_KEY = ['browse'] as const;

export function useBrowseOptions(businessId: string | undefined) {
  return useQuery({
    queryKey: [...BROWSE_KEY, 'options', businessId ?? null],
    enabled: businessId !== undefined,
    retry: false,
    queryFn: () => fetchBrowseOptions(mobileApi().client, businessId ?? ''),
  });
}

/** Ürün listesi; süzgeç değişirken önceki sonuç ekranda kalır (liste yanıp sönmez). */
export function useBrowseProducts(
  businessId: string | undefined,
  params: BrowseQueryParams | undefined,
) {
  return useInfiniteQuery({
    queryKey: [...BROWSE_KEY, 'products', businessId ?? null, params ?? null],
    enabled: businessId !== undefined && params !== undefined,
    retry: false,
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchBrowseProducts(
        mobileApi().client,
        businessId ?? '',
        params ?? { branchId: '' },
        pageParam,
      ),
    getNextPageParam: nextBrowseCursor,
  });
}

/** Kategori ağacı (katalog; uzun süre değişmez). */
export function useCategories() {
  return useQuery({
    queryKey: ['catalog', 'categories'],
    retry: false,
    staleTime: 60 * 60 * 1000,
    queryFn: () => fetchCategories(mobileApi().client),
  });
}

export function useBrandOptions(q: string, enabled: boolean) {
  return useQuery({
    queryKey: ['catalog', 'brands', q],
    enabled,
    retry: false,
    queryFn: () => fetchBrandOptions(mobileApi().client, q),
  });
}
