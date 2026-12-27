// F6.2 audit ekranı kuralları (web) ve sorgu şeması. Sunucu yine doğrular (DEFINER, Zod).
import { describe, expect, it } from 'vitest';
import {
  adminAuditLogQuerySchema,
  AUDIT_ACTIONS,
  AUDIT_ADMIN_READ_ROLES,
  auditActorLabelKey,
  auditDiff,
  auditLogQuerySchema,
  isAuditAction,
} from '../audit';
import { visibleMenu } from '../menu';

describe('F6.2 audit ekranı', () => {
  it('F6.2-AC6 menü: toptancı ve perakendecide audit yalnız audit.view ile; admin menüsünde yalnız super_admin/operations/support', () => {
    for (const area of ['seller', 'buyer'] as const) {
      expect(visibleMenu(area, ['audit.view']).map((item) => item.key)).toContain('audit');
      expect(
        visibleMenu(area, ['team.manage', 'business.manage']).map((item) => item.key),
      ).not.toContain('audit');
      expect(visibleMenu(area, ['audit.view']).find((item) => item.key === 'audit')).toMatchObject({
        ready: true,
        path: 'audit',
      });
    }
    for (const role of AUDIT_ADMIN_READ_ROLES) {
      expect(visibleMenu('admin', [], role).map((item) => item.key)).toContain('audit');
    }
    expect(visibleMenu('admin', [], 'content').map((item) => item.key)).not.toContain('audit');
    expect(visibleMenu('admin', [], null).map((item) => item.key)).not.toContain('audit');
  });

  it('F6.2-AC6 fark: yalnız değişen yaprak alanlar, iç içe yol, maske olduğu gibi, diziler bütün', () => {
    expect(
      auditDiff(
        { name: 'A', phone_e164: '***', terms: { days: 0, limit: '10.00' }, tiers: [1, 2] },
        { name: 'B', phone_e164: '***', terms: { days: 30, limit: '10.00' }, tiers: [1, 2] },
      ),
    ).toEqual([
      { path: 'name', before: 'A', after: 'B' },
      { path: 'terms.days', before: 0, after: 30 },
    ]);
    expect(auditDiff(null, { status: 'published' })).toEqual([
      { path: 'status', before: undefined, after: 'published' },
    ]);
    expect(auditDiff({ tiers: [1] }, { tiers: [1, 2] })).toEqual([
      { path: 'tiers', before: [1], after: [1, 2] },
    ]);
    expect(auditDiff({ contact: '***' }, { contact: 'x' })).toEqual([
      { path: 'contact', before: '***', after: 'x' },
    ]);
    expect(auditDiff(null, null)).toEqual([]);
    expect(auditDiff(5, 6)).toEqual([{ path: '', before: 5, after: 6 }]);
  });

  it('F6.2-AC6 aktör etiketi (M3): adlı aktör adıyla; adsız kullanıcı, platform ekibi, sistem çeviriyle', () => {
    expect(auditActorLabelKey({ type: 'user', name: 'Aysel' })).toEqual({ name: 'Aysel' });
    expect(auditActorLabelKey({ type: 'user', name: null })).toEqual({ key: 'actor.user' });
    expect(auditActorLabelKey({ type: 'platform', name: null })).toEqual({ key: 'actor.platform' });
    expect(auditActorLabelKey({ type: 'platform', name: 'Operator' })).toEqual({
      name: 'Operator',
    });
    expect(auditActorLabelKey({ type: 'system', name: null })).toEqual({ key: 'actor.system' });
  });

  it('F6.2-AC3 sorgu şeması: virgüllü işlem listesi, bilinmeyen işlem ve kiracıda businessId reddedilir', () => {
    const parsed = auditLogQuerySchema.parse({ action: 'role.updated, role.created', limit: '10' });
    expect(parsed).toMatchObject({ action: ['role.updated', 'role.created'], limit: 10 });
    expect(auditLogQuerySchema.safeParse({ action: 'nope.x' }).success).toBe(false);
    expect(
      auditLogQuerySchema.safeParse({ businessId: '0195a3c0-0000-7000-8000-000000000000' }).success,
    ).toBe(false);
    expect(
      adminAuditLogQuerySchema.safeParse({ businessId: '0195a3c0-0000-7000-8000-000000000000' })
        .success,
    ).toBe(true);
    expect(
      auditLogQuerySchema.safeParse({ from: '2026-12-27T00:00:00Z', to: '2026-12-26T00:00:00Z' })
        .success,
    ).toBe(false);
    expect(auditLogQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(isAuditAction('delivery.carrier_delivered')).toBe(true);
    expect(isAuditAction('x')).toBe(false);
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
  });
});
