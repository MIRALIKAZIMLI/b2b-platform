// Kargocu sorguları — mobil (F5.1c). Yola çıkış sonrası liste sunucudan yenilenir (durum yalnız
// sunucudan). İstek sürerken düğme kilitli (`isPending`); çift dokunuşta ikinci istek gitmez.
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileApi } from '../../lib/session';
import { departDelivery, fetchMyDeliveries } from './api';

export const MY_DELIVERIES_KEY = ['my-deliveries'] as const;

export function useMyDeliveries(businessId: string | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...MY_DELIVERIES_KEY, businessId ?? null],
    enabled: businessId !== undefined && enabled,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchMyDeliveries(mobileApi().client, businessId ?? '', pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useDepart(businessId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => departDelivery(mobileApi().client, businessId ?? '', id),
    // Sonuç ne olursa olsun liste sunucudan yenilenir (409: durum değişti, 404: kart düşer).
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: MY_DELIVERIES_KEY });
      await client.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}
