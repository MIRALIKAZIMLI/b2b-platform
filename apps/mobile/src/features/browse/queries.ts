// Perakendecinin ürün ekranı sorguları — mobil (F3.12c). Tek yazma F3.14 favori kalbi.
import type { BrowseQueryParams } from '@b2b/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import {
  type BrowsePage,
  fetchBrandOptions,
  fetchBrowseOptions,
  fetchBrowseProducts,
  fetchCategories,
  setFavorite,
} from './api';
import { type BarcodePage, fetchBarcodeFirstPage } from './barcode';
import { keepPreviousForBranch, markFavorite, nextBrowseCursor } from './browse-state';

type Pages<P> = InfiniteData<P> | undefined;

function mapPages<P>(data: Pages<P>, map: (page: P) => P): Pages<P> {
  return data === undefined ? data : { ...data, pages: data.pages.map(map) };
}

export const BROWSE_KEY = ['browse'] as const;

export function useBrowseOptions(businessId: string | undefined) {
  return useQuery({
    queryKey: [...BROWSE_KEY, 'options', businessId ?? null],
    enabled: businessId !== undefined,
    retry: false,
    queryFn: () => fetchBrowseOptions(mobileApi().client, businessId ?? ''),
  });
}

/**
 * Ürün listesi; süzgeç değişirken önceki sonuç ekranda kalır (liste yanıp sönmez). Şube değişince
 * kalmaz: eski şubenin fiyatları soluk da olsa gösterilmez (F4.1c, Müfettiş #98/#99 notu).
 */
export function useBrowseProducts(
  businessId: string | undefined,
  params: BrowseQueryParams | undefined,
) {
  return useInfiniteQuery({
    queryKey: [...BROWSE_KEY, 'products', businessId ?? null, params ?? null],
    enabled: businessId !== undefined && params !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchBrowseProducts(
        mobileApi().client,
        businessId ?? '',
        params ?? { branchId: '' },
        pageParam,
      ),
    getNextPageParam: nextBrowseCursor,
    placeholderData: (previous, previousQuery) =>
      keepPreviousForBranch(previousQuery?.queryKey, params?.branchId) ? previous : undefined,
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

/**
 * F3.14 kalp düğmesi: kalp hemen döner (iyimser, liste ve barkod sonuçlarında); hata olursa eski
 * hâline döner. Bitince listeler yenilenir ("Favorilərim" süzgecinde çıkarılan ürün düşer).
 */
export function useToggleFavorite(businessId: string | undefined) {
  const client = useQueryClient();
  const keys = [
    [...BROWSE_KEY, 'products'],
    [...BROWSE_KEY, 'barcode'],
  ] as const;
  return useMutation({
    mutationFn: (input: { productId: string; favorite: boolean }) =>
      setFavorite(mobileApi().client, businessId ?? '', input.productId, input.favorite),
    onMutate: async (input) => {
      const previous: [readonly unknown[], unknown][] = [];
      for (const queryKey of keys) {
        await client.cancelQueries({ queryKey });
        previous.push(...client.getQueriesData({ queryKey }));
      }
      const mark = (page: BrowsePage) => markFavorite(page, input.productId, input.favorite);
      client.setQueriesData<InfiniteData<BrowsePage>>({ queryKey: keys[0] }, (data) =>
        mapPages(data, mark),
      );
      client.setQueriesData<InfiniteData<BarcodePage>>({ queryKey: keys[1] }, (data) =>
        mapPages(data, (entry) => ({ ...entry, page: mark(entry.page) })),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.previous ?? []) client.setQueryData(key, data);
    },
    onSettled: async () => {
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
    },
  });
}
