'use client';
// Perakendecinin ürün ekranı (F3.12b, US-032): openapi `GET /api/v1/browse/products` ve
// `GET /api/v1/browse/options`; F3.14 favoriler `PUT|DELETE /api/v1/favorites/{productId}`.
// Yalnız `packages/api-client` (coding-guidelines §9.1).
import type { components, paths } from '@b2b/api-client';
import type { BrowseQueryParams } from '@b2b/shared';
import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';

export type BrowseProduct = components['schemas']['BrowseProduct'];
export type BrowseOptions = components['schemas']['BrowseOptions'];
type BrowsePage =
  paths['/api/v1/browse/products']['get']['responses']['200']['content']['application/json'];

export const BROWSE_KEY = ['browse'] as const;
/** Sayfa başına kart (3 sütunlu ızgaraya tam bölünür). */
export const BROWSE_PAGE_SIZE = 24;

const header = (businessId: string | undefined) => ({ 'X-Business-Id': businessId ?? '' });

export function useBrowseOptions(businessId: string | undefined) {
  return useQuery({
    queryKey: [...BROWSE_KEY, 'options', businessId ?? null],
    enabled: businessId !== undefined,
    retry: false,
    queryFn: async (): Promise<BrowseOptions> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/browse/options', {
        params: { header: header(businessId) },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
  });
}

/**
 * Ürün listesi. Sonraki sayfa yalnız `nextCursor` ile (Müfettiş #95 notu): fiyat süzgecinde ve
 * aramada sayfa `limit`'ten kısa gelebilir, kısa sayfa "son sayfa" demek değildir.
 */
export function useBrowseProducts(
  businessId: string | undefined,
  params: BrowseQueryParams | undefined,
) {
  return useInfiniteQuery({
    queryKey: [...BROWSE_KEY, 'products', businessId ?? null, params ?? null],
    enabled: businessId !== undefined && params !== undefined,
    retry: false,
    // Süzgeç değişirken önceki sonuç ekranda kalır (liste yanıp sönmez).
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<BrowsePage> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/browse/products', {
        params: {
          header: header(businessId),
          query: {
            ...(params ?? { branchId: '' }),
            limit: BROWSE_PAGE_SIZE,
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

/** Önbellekteki bütün ürün sayfalarında bir ürünün `isFavorite` değerini değiştirir. */
function markFavorite(
  data: InfiniteData<BrowsePage> | undefined,
  productId: string,
  isFavorite: boolean,
): InfiniteData<BrowsePage> | undefined {
  if (data === undefined) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        item.productId === productId ? { ...item, isFavorite } : item,
      ),
    })),
  };
}

/**
 * F3.14 kalp düğmesi (US-045 AC2). Kalp hemen döner (iyimser); hata olursa eski hâline döner. Bitince
 * liste yenilenir: "Favorilerim" süzgecinde çıkarılan ürün listeden düşer.
 */
export function useToggleFavorite(businessId: string | undefined) {
  const client = useQueryClient();
  const productsKey = [...BROWSE_KEY, 'products'] as const;
  return useMutation({
    mutationFn: async (input: { productId: string; favorite: boolean }): Promise<void> => {
      const options = {
        params: { header: header(businessId), path: { productId: input.productId } },
      };
      const { error, response } = input.favorite
        ? await webApi.client.PUT('/api/v1/favorites/{productId}', options)
        : await webApi.client.DELETE('/api/v1/favorites/{productId}', options);
      if (!response.ok) throw new ApiError(error, response.status);
    },
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: productsKey });
      const previous = client.getQueriesData<InfiniteData<BrowsePage>>({ queryKey: productsKey });
      client.setQueriesData<InfiniteData<BrowsePage>>({ queryKey: productsKey }, (data) =>
        markFavorite(data, input.productId, input.favorite),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.previous ?? []) client.setQueryData(key, data);
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: productsKey });
    },
  });
}
