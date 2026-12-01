'use client';
// Perakendecinin ürün ekranı (F3.12b, US-032): openapi `GET /api/v1/browse/products` ve
// `GET /api/v1/browse/options`. Yalnız `packages/api-client` (coding-guidelines §9.1).
import type { components, paths } from '@b2b/api-client';
import type { BrowseQueryParams } from '@b2b/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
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
