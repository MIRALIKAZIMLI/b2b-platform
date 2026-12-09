// F4.6a sipariş okuma kapsamı ve geçmiş tarafı (R50; state-machines §3).
import type { PermissionCode, PermissionScope } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import type { TenantContext } from '../../../core/tenant-context';
import { historyActor, orderScope } from '../order-scope';

function tenant(
  capability: 'seller' | 'buyer',
  scope: PermissionScope | undefined,
  extra: Partial<Pick<TenantContext, 'branchId' | 'warehouseId'>> = {},
): TenantContext {
  const permissions = new Map<PermissionCode, PermissionScope>();
  if (scope !== undefined) permissions.set('orders.view', scope);
  return {
    userId: 'u',
    businessId: 'b',
    membershipId: 'm',
    capabilities: [capability],
    isBusinessAdmin: false,
    branchId: extra.branchId ?? null,
    warehouseId: extra.warehouseId ?? null,
    permissions,
  };
}

describe('F4.6a orderScope', () => {
  it('F4.6a-AC1 satıcı all; AC4 assigned üyelikle; AC5 warehouse depoyla, deposuz hiçbiri', () => {
    expect(orderScope(tenant('seller', 'all'))).toEqual({ side: 'seller', kind: 'all' });
    expect(orderScope(tenant('seller', 'assigned'))).toEqual({
      side: 'seller',
      kind: 'assigned',
      membershipId: 'm',
    });
    expect(orderScope(tenant('seller', 'warehouse', { warehouseId: 'w' }))).toEqual({
      side: 'seller',
      kind: 'warehouse',
      warehouseId: 'w',
    });
    expect(orderScope(tenant('seller', 'warehouse')).kind).toBe('none');
    expect(orderScope(tenant('seller', 'branch', { branchId: 'x' })).kind).toBe('none');
  });

  it('F4.6a-AC2 alıcı all; branch şubeyle, şubesiz hiçbiri; bilinmeyen kapsam hiçbiri', () => {
    expect(orderScope(tenant('buyer', 'all'))).toEqual({ side: 'buyer', kind: 'all' });
    expect(orderScope(tenant('buyer', 'branch', { branchId: 'x' }))).toEqual({
      side: 'buyer',
      kind: 'branch',
      branchId: 'x',
    });
    expect(orderScope(tenant('buyer', 'branch')).kind).toBe('none');
    expect(orderScope(tenant('buyer', 'assigned')).kind).toBe('none');
    expect(orderScope(tenant('buyer', undefined)).kind).toBe('none');
  });
});

describe('F4.6a historyActor', () => {
  it('F4.6a-AC6 kişisiz kayıt system; ilk kayıt alıcı; diğerleri geçiş tablosunun kişi tarafı', () => {
    expect(historyActor(null, 'submitted', 'u')).toBe('buyer');
    expect(historyActor('submitted', 'approved', 'u')).toBe('seller');
    expect(historyActor('submitted', 'cancelled', 'u')).toBe('buyer');
    expect(historyActor('submitted', 'cancelled', null)).toBe('system');
    expect(historyActor('approved', 'cancelled', 'u')).toBe('seller');
    expect(historyActor('delivered_pending_confirmation', 'delivered', null)).toBe('system');
    expect(historyActor('delivered_pending_confirmation', 'delivered', 'u')).toBe('buyer');
    expect(historyActor('delivered', 'approved', 'u')).toBe('system');
  });
});
