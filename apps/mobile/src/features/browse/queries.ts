// Perakendecinin ürün ekranı sorguları — mobil (F3.12c). Salt okunur; değişiklik yok.
import type { BrowseQueryParams } from '@b2b/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import { fetchBrandOptions, fetchBrowseOptions, fetchBrowseProducts, fetchCategories } from './api';
import { type BarcodePage, fetchBarcodeFirstPage } from './barcode';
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

/**
 * Barkod araması (F3.13, K1 = A): ilk sayfa okunan biçimi, boşsa diğer biçimi dener; sonraki
 * sayfalar eşleşen biçimle ve yalnız `nextCursor` ile. Önceki barkodun sonucu ekranda kalmaz.
 */
export function useBarcodeProducts(
  businessId: string | undefined,
  branchId: string | undefined,
  gtin: string | null,
) {
  return useInfiniteQuery({
    queryKey: [...BROWSE_KEY, 'barcode', businessId ?? null, branchId ?? null, gtin],
    enabled: businessId !== undefined && branchId !== undefined && gtin !== null,
    retry: false,
    initialPageParam: undefined as { gtin: string; cursor: string } | undefined,
    queryFn: async ({ pageParam }): Promise<BarcodePage> => {
      const client = mobileApi().client;
      if (pageParam === undefined) {
        return fetchBarcodeFirstPage(client, businessId ?? '', branchId ?? '', gtin ?? '');
      }
      const page = await fetchBrowseProducts(
        client,
        businessId ?? '',
        { branchId: branchId ?? '', gtin: pageParam.gtin },
        pageParam.cursor,
      );
      return { gtin: pageParam.gtin, page };
    },
    getNextPageParam: (last) =>
      last.page.nextCursor === null ? undefined : { gtin: last.gtin, cursor: last.page.nextCursor },
  });
}
