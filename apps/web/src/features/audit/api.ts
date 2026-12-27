'use client';
// Audit log (F6.2; openapi `GET /api/v1/audit-logs` kiracı, `GET /api/v1/admin/audit-logs` platform).
// Yalnız `packages/api-client` üzerinden; yalnız okuma.
import type { components } from '@b2b/api-client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { webApi } from '../../lib/session';
import { ApiError } from '../admin-sellers/api';

export type AuditLogEntry = components['schemas']['AuditLogEntry'];

const AUDIT_KEY = ['audit'] as const;
const PAGE_SIZE = 50;

export interface AuditFilter {
  readonly actions: readonly string[];
  readonly actorUserId?: string | undefined;
  readonly businessId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

function query(filter: AuditFilter, cursor: string | undefined) {
  return {
    limit: PAGE_SIZE,
    ...(filter.actions.length === 0 ? {} : { action: filter.actions.join(',') }),
    ...(filter.actorUserId === undefined ? {} : { actorUserId: filter.actorUserId }),
    ...(filter.from === undefined ? {} : { from: filter.from }),
    ...(filter.to === undefined ? {} : { to: filter.to }),
    ...(cursor === undefined ? {} : { cursor }),
  };
}

/** Kiracı: yalnız bağlamdaki işletme (`X-Business-Id`). */
export function useTenantAuditLogs(businessId: string | undefined, filter: AuditFilter) {
  return useInfiniteQuery({
    queryKey: [...AUDIT_KEY, 'tenant', businessId ?? null, filter],
    enabled: businessId !== undefined,
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await webApi.client.GET('/api/v1/audit-logs', {
        params: { header: { 'X-Business-Id': businessId ?? '' }, query: query(filter, pageParam) },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Platform: tüm işletmeler, isteğe bağlı `businessId`. */
export function useAdminAuditLogs(filter: AuditFilter) {
  return useInfiniteQuery({
    queryKey: [...AUDIT_KEY, 'admin', filter],
    retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const { data, error, response } = await webApi.client.GET('/api/v1/admin/audit-logs', {
        params: {
          query: {
            ...query(filter, pageParam),
            ...(filter.businessId === undefined ? {} : { businessId: filter.businessId }),
          },
        },
      });
      if (data === undefined) throw new ApiError(error, response.status);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
