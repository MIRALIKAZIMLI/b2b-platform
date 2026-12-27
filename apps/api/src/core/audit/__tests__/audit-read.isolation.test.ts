// F6.2 kiracı izolasyonu (US-057 AC2): işletme admini yalnız kendi işletmesinin audit kayıtlarını
// görür; başka işletmenin kaydı hiçbir süzgeçle (businessId parametresi, imleç, işlem, kullanıcı)
// dönmez. Veritabanında DEFINER işletmeyi bağlamdan alır; `business_id` boş kayıtlar görünmez.
import { randomUUID } from 'node:crypto';
import type { AuditLogPageView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuditApp,
  appUserQuery,
  insertAudit,
  newRegion,
  newSeller,
  NOW,
  runSeeds,
  startAuditApp,
  TENANT_PAGE_SQL,
} from './audit-read-fixtures';

const AT = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('F6.2 audit okuma izolasyonu', () => {
  let t: AuditApp;
  let a: Awaited<ReturnType<typeof newSeller>>;
  let b: Awaited<ReturnType<typeof newSeller>>;
  let aRow: string;
  let bRow: string;

  beforeAll(async () => {
    await runSeeds();
    t = await startAuditApp();
    const region = await newRegion('F6.2 izolasyon');
    a = await newSeller(region);
    b = await newSeller(region);
    aRow = await insertAudit({
      occurredAt: AT(10),
      actorUserId: a.admin.userId,
      businessId: a.businessId,
      action: 'role.updated',
      targetType: 'role',
    });
    bRow = await insertAudit({
      occurredAt: AT(9),
      actorUserId: b.admin.userId,
      businessId: b.businessId,
      action: 'role.updated',
      targetType: 'role',
    });
    // Platform geneli kayıt (business_id boş; Q2): kiracıya görünmez.
    await insertAudit({
      occurredAt: AT(8),
      actorUserId: a.admin.userId,
      businessId: null,
      action: 'otp.locked',
      targetType: 'otp_challenge',
    });
  });

  afterAll(async () => {
    await t.redis.cleanup();
    await t.app.close();
  });

  async function list(businessId: string, userId: string, query: Record<string, string> = {}) {
    return await t.api
      .http()
      .get('/api/v1/audit-logs')
      .query(query)
      .set({ ...(await t.api.bearer(userId)), 'X-Business-Id': businessId });
  }

  it('US-057-AC2 işletme admini yalnız kendi işletmesinin kayıtlarını görür; business_id boş kayıt görünmez', async () => {
    const res = await list(a.businessId, a.admin.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const items = (res.body as AuditLogPageView).items;
    expect(items.map((item) => item.id)).toContain(aRow);
    expect(items.map((item) => item.id)).not.toContain(bRow);
    expect(items.every((item) => item.businessId === a.businessId)).toBe(true);
    expect(items.some((item) => item.action === 'otp.locked')).toBe(false);
  });

  it('US-057-AC2 businessId parametresi, başka işletmenin kullanıcısı süzgeci veya başlığı B kaydını göstermez', async () => {
    const withParam = await list(a.businessId, a.admin.userId, { businessId: b.businessId });
    expect(withParam.status).toBe(422);
    const byActor = await list(a.businessId, a.admin.userId, { actorUserId: b.admin.userId });
    expect(byActor.status).toBe(200);
    expect((byActor.body as AuditLogPageView).items).toEqual([]);
    const byAction = await list(a.businessId, a.admin.userId, { action: 'role.updated' });
    expect((byAction.body as AuditLogPageView).items.map((item) => item.id)).toEqual([aRow]);
    // A'nın admini B'nin başlığıyla: üye değil.
    const foreignHeader = await list(b.businessId, a.admin.userId);
    expect(foreignHeader.status).toBe(403);
  });

  it('US-057-AC2 imleç başka işletmenin kaydına işaret etse de yalnız bağlamdaki işletme döner', async () => {
    const cursor = Buffer.from(`${NOW.toISOString()}|9223372036854775807`).toString('base64url');
    const res = await list(a.businessId, a.admin.userId, { cursor });
    expect(res.status).toBe(200);
    const items = (res.body as AuditLogPageView).items;
    expect(items.map((item) => item.id)).toContain(aRow);
    expect(items.every((item) => item.businessId === a.businessId)).toBe(true);
  });

  it('US-057-AC2 SQL: audit_log_page işletmeyi bağlamdan alır; B bağlamında A kaydı yok, bağlamsız 42501', async () => {
    const range = [AT(60).toISOString(), NOW.toISOString()];
    const inB = await appUserQuery(
      { businessId: b.businessId, userId: b.admin.userId },
      TENANT_PAGE_SQL,
      range,
    );
    expect(inB.error).toBeUndefined();
    expect(inB.rows.map((row) => String(row.log_id))).toEqual([bRow]);
    const bare = await appUserQuery({ userId: randomUUID() }, TENANT_PAGE_SQL, range);
    expect((bare.error as { code?: string }).code).toBe('42501');
  });
});
