'use client';
// Teslimat (F5.1b, F5.5; openapi `POST /api/v1/orders/{id}/delivery`, `GET /api/v1/deliveries`,
// `POST /api/v1/deliveries/{id}/carrier-delivered`,
// `GET /api/v1/deliveries/couriers`). Yalnız `packages/api-client`. Atama sonrası sipariş ve teslimat
// sorguları sunucudan yenilenir.
import type { components } from '@b2b/api-client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';
import { ORDERS_KEY } from '../orders/api';

export type Delivery = components['schemas']['Delivery'];
export type DeliveryList = components['schemas']['DeliveryList'];
export type DeliveryStatus = components['schemas']['DeliveryStatus'];
export type Courier = components['schemas']['Courier'];

export const DELIVERIES_KEY = ['deliveries'] as const;
const PAGE = 20;

export interface DeliveryFilters {
  readonly status?: DeliveryStatus | undefined;
  readonly courierMembershipId?: string | undefined;
}

/** Liste: yeni atanan önce; sonraki sayfa yalnız `nextCursor` ile. */
export function useDeliveries(businessId: string | undefined, filters: DeliveryFilters) {
  return useInfiniteQuery({
    queryKey: [...DELIVERIES_KEY, 'list', businessId ?? null, filters],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<DeliveryList> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/deliveries', {
        params: {
          header: { 'X-Business-Id': businessId ?? '' },
          query: {
            limit: PAGE,
            ...(filters.status === undefined ? {} : { status: filters.status }),
            ...(filters.courierMembershipId === undefined
              ? {}
              : { courierMembershipId: filters.courierMembershipId }),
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

/** Atanabilir kargocular (ad; telefon yok). `delivery.assign` izni yoksa istek atılmaz. */
export function useCouriers(businessId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...DELIVERIES_KEY, 'couriers', businessId ?? null],
    enabled: businessId !== undefined && enabled,
    retry: false,
    queryFn: async (): Promise<Courier[]> => {
      const { data, error, response } = await webApi.client.GET('/api/v1/deliveries/couriers', {
        params: { header: { 'X-Business-Id': businessId ?? '' } },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return [...data.items].sort((a, b) => a.fullName.localeCompare(b.fullName));
    },
  });
}

/** US-046 AC1: kargocu ata (201) ya da değiştir (200). */
export function useAssignCourier(businessId: string | undefined, orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (courierMembershipId: string): Promise<Delivery> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/delivery', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id: orderId } },
        body: { provider: 'own_courier', courierMembershipId },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ORDERS_KEY }),
        client.invalidateQueries({ queryKey: DELIVERIES_KEY }),
      ]);
    },
  });
}

/** F5.5 (US-049 AC1): dış kargoya ver (firma + takip no; sipariş doğrudan `shipped`). */
export function useShipManual(businessId: string | undefined, orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { carrierName: string; trackingNo: string }): Promise<Delivery> => {
      const { data, error, response } = await webApi.client.POST('/api/v1/orders/{id}/delivery', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id: orderId } },
        body: { provider: 'manual_carrier', ...input },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ORDERS_KEY }),
        client.invalidateQueries({ queryKey: DELIVERIES_KEY }),
      ]);
    },
  });
}

/** F5.5 (US-049 AC2): dış kargo "Teslim edildi" (toptancı; zaman sunucunun). */
export function useCarrierDelivered(businessId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (deliveryId: string): Promise<Delivery> => {
      const { data, error, response } = await webApi.client.POST(
        '/api/v1/deliveries/{id}/carrier-delivered',
        { params: { header: { 'X-Business-Id': businessId ?? '' }, path: { id: deliveryId } } },
      );
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ORDERS_KEY }),
        client.invalidateQueries({ queryKey: DELIVERIES_KEY }),
      ]);
    },
  });
}
