'use client';
// Şube sepeti (F4.1b, US-040): openapi `GET /api/v1/cart`, `PUT /api/v1/cart/items` (F4.1a).
// Yalnız `packages/api-client` (coding-guidelines §9.1). Sepete fiyat yazılmaz; her okuma güncel
// fiyatla gelir (US-040 AC4). `PUT` güncel sepeti döner: önbellek doğrudan onunla değişir.
import type { components } from '@b2b/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';

export type Cart = components['schemas']['Cart'];
export type CartGroup = Cart['groups'][number];
export type CartLine = components['schemas']['CartLine'];

export const CART_KEY = ['cart'] as const;

const cartKey = (businessId: string | undefined, branchId: string | undefined) =>
  [...CART_KEY, businessId ?? null, branchId ?? null] as const;

export function useCart(businessId: string | undefined, branchId: string | undefined) {
  return useQuery({
    queryKey: cartKey(businessId, branchId),
    enabled: businessId !== undefined && branchId !== undefined,
    retry: false,
    queryFn: async (): Promise<Cart> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/cart', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: { branchId: branchId ?? '' },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
  });
}

export interface SetCartItemInput {
  readonly packagingId: string;
  /** Satış biriminde miktar metni; `0` satırı siler. */
  readonly qty: string;
}

/** Kalem ekle / miktar değiştir / sil (US-040 AC1, AC3). Yanıt sepetin tamamıdır. */
export function useSetCartItem(businessId: string | undefined, branchId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: SetCartItemInput): Promise<Cart> => {
      const { data, error, response } = await webApi.client.PUT('/api/v1/cart/items', {
        params: { header: { 'X-Business-Id': businessId ?? '' } },
        body: { branchId: branchId ?? '', packagingId: input.packagingId, qty: input.qty },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSuccess: (cart) => {
      client.setQueryData(cartKey(businessId, branchId), cart);
    },
  });
}

/** Sepetteki satır sayısı (başlıktaki rozet). */
export function cartLineCount(cart: Cart | undefined): number {
  return (cart?.groups ?? []).reduce((sum, group) => sum + group.items.length, 0);
}

/** Ambalaj → sepetteki miktar (ürün kartındaki "+ / −" için). */
export function cartQtyByPackaging(cart: Cart | undefined): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const group of cart?.groups ?? []) {
    for (const line of group.items) map.set(line.packagingId, line.qty);
  }
  return map;
}
