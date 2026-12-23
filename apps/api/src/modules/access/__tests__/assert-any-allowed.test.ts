// F4.5: `RequirePermission(code, ...alsoAllowed)` kararı (ADR-0004 §1). Üyelik tek yeteneklidir;
// yeteneğe uyan izin aranır. Hata sırası tek izinli `assertAllowed` ile aynı.
import type { PermissionCode, PermissionScope } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import type { TenantContext } from '../../../core/tenant-context';
import { assertAnyAllowed } from '../tenant-context.service';

function tenant(
  capability: 'seller' | 'buyer' | null,
  permissions: [PermissionCode, PermissionScope][],
): TenantContext {
  return {
    userId: 'u',
    businessId: 'b',
    membershipId: 'm',
    capabilities: capability === null ? [] : [capability],
    isBusinessAdmin: false,
    branchId: null,
    warehouseId: null,
    permissions: new Map(permissions),
  };
}

const CODES: PermissionCode[] = ['orders.cancel', 'orders.cancel_own'];

function check(
  capability: 'seller' | 'buyer' | null,
  permissions: [PermissionCode, PermissionScope][],
) {
  return () => {
    assertAnyAllowed(tenant(capability, permissions), CODES);
  };
}

describe('assertAnyAllowed', () => {
  it('F4.5-AC4 yeteneğine uyan izni olan geçer (toptancı orders.cancel, perakendeci orders.cancel_own)', () => {
    expect(check('seller', [['orders.cancel', 'all']])).not.toThrow();
    expect(check('buyer', [['orders.cancel_own', 'branch']])).not.toThrow();
  });

  it('F4.5-AC4 uyan izin rolde yoksa PERMISSION_DENIED; yetenek yoksa CAPABILITY_REQUIRED', () => {
    expect(check('buyer', [['orders.view', 'branch']])).toThrow(
      expect.objectContaining({ code: 'PERMISSION_DENIED' }),
    );
    // Rolde başka yeteneğin izni olsa da sayılmaz.
    expect(check('buyer', [['orders.cancel', 'all']])).toThrow(
      expect.objectContaining({ code: 'PERMISSION_DENIED' }),
    );
    expect(check(null, [['orders.cancel', 'all']])).toThrow(
      expect.objectContaining({ code: 'CAPABILITY_REQUIRED' }),
    );
  });
});
