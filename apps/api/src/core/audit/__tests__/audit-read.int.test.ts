// F6.2 audit okuma uçları (US-057 AC2, AC3; F6.2-AC1–AC4; Mimar M1–M3, Q1–Q4). Gerçek PostgreSQL;
// uygulama bağlantısı RLS'e tabi app_user. Satırlar migrator ile ham eklenir (okuma maskesi de sınanır).
import { randomUUID } from 'node:crypto';
import type { AuditLogPageView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  type AuditApp,
  appUserQuery,
  insertAudit,
  newBuyer,
  newRegion,
  newSeller,
  NOW,
  PLATFORM_PAGE_SQL,
  platformRows,
  platformUser,
  runSeeds,
  startAuditApp,
  TENANT_PAGE_SQL,
} from './audit-read-fixtures';

const AT = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const DAY = 24 * 60 * 60_000;

describe('F6.2 audit okuma (entegrasyon)', () => {
  let t: AuditApp;
  let region: string;
  let operations: string;
  let support: string;
  let superAdmin: string;
  let content: string;

  beforeAll(async () => {
    await runSeeds();
    t = await startAuditApp();
    region = await newRegion('F6.2 audit');
    operations = await platformUser('operations');
    support = await platformUser('support');
    superAdmin = await platformUser('super_admin');
    content = await platformUser('content');
  });

  afterAll(async () => {
    await t.redis.cleanup();
    await t.app.close();
  });

  const code = (body: unknown) => (body as { code: string }).code;

  async function tenantGet(businessId: string, userId: string, query: Record<string, string> = {}) {
    return await t.api
      .http()
      .get('/api/v1/audit-logs')
      .query(query)
      .set({ ...(await t.api.bearer(userId)), 'X-Business-Id': businessId });
  }

  async function adminGet(userId: string, query: Record<string, string> = {}) {
    return await t.api
      .http()
      .get('/api/v1/admin/audit-logs')
      .query(query)
      .set(await t.api.bearer(userId));
  }

  const items = (body: unknown) => (body as AuditLogPageView).items;

  it('F6.2-AC1 audit.view izni olmayan üye 403; platform ucu platform rolü olmayana ve content rolüne 403', async () => {
    const seller = await newSeller(region);
    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    const denied = await tenantGet(seller.businessId, rep.userId);
    expect(denied.status).toBe(403);
    expect((await tenantGet(seller.businessId, seller.admin.userId)).status).toBe(200);
    const buyer = await newBuyer(region);
    const staff = await addMember(buyer.businessId, 'buyer_branch_staff');
    expect((await tenantGet(buyer.businessId, staff.userId)).status).toBe(403);
    expect((await tenantGet(buyer.businessId, buyer.admin.userId)).status).toBe(200);

    expect((await adminGet(await platformUser(null))).status).toBe(403);
    expect((await adminGet(content)).status).toBe(403);
    expect((await adminGet(seller.admin.userId)).status).toBe(403);
    for (const userId of [superAdmin, operations, support]) {
      expect((await adminGet(userId)).status).toBe(200);
    }
  });

  it('US-057-AC3 uçlar yalnız okuma: PUT/PATCH/DELETE yok; app_user audit_logs SELECT/UPDATE/DELETE 42501', async () => {
    const seller = await newSeller(region);
    const auth = {
      ...(await t.api.bearer(seller.admin.userId)),
      'X-Business-Id': seller.businessId,
    };
    for (const method of ['put', 'patch', 'delete'] as const) {
      const res = await t.api.http()[method]('/api/v1/audit-logs').set(auth).send({});
      expect([404, 405], method).toContain(res.status);
      const admin = await t.api
        .http()
        [method]('/api/v1/admin/audit-logs')
        .set(await t.api.bearer(operations))
        .send({});
      expect([404, 405], method).toContain(admin.status);
    }
    for (const statement of [
      'select * from audit_logs limit 1',
      "update audit_logs set action = 'x'",
      'delete from audit_logs',
    ]) {
      for (const context of [
        { businessId: seller.businessId, userId: seller.admin.userId },
        { platform: true, userId: operations },
      ]) {
        const result = await appUserQuery(context, statement);
        expect((result.error as { code?: string }).code, statement).toBe('42501');
      }
    }
    // T7: kolon düzeyi izin de yok; yalnız INSERT ve dizi USAGE (0006 değişmedi).
    const [privileges] = await platformRows<Record<string, boolean>>(
      `select has_any_column_privilege('app_user', 'audit_logs', 'SELECT') as col_select,
              has_any_column_privilege('app_user', 'audit_logs', 'UPDATE') as col_update,
              has_table_privilege('app_user', 'audit_logs', 'DELETE') as can_delete,
              has_table_privilege('app_user', 'audit_logs', 'INSERT') as can_insert`,
    );
    expect(privileges).toEqual({
      col_select: false,
      col_update: false,
      can_delete: false,
      can_insert: true,
    });
  });

  it('F6.2-AC2 platform ucu tüm işletmeleri ve businessId süzgecini döner; ad ve ünvan dolu', async () => {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    const actor = randomUUID();
    await platformRows(
      "insert into users (id, phone_e164, full_name) values ($1, $2, 'Aktör Bir')",
      [actor, `+99455${String(Date.now()).slice(-7)}`],
    );
    const r1 = await insertAudit({
      occurredAt: AT(30),
      actorUserId: actor,
      businessId: seller.businessId,
    });
    const r2 = await insertAudit({
      occurredAt: AT(29),
      actorUserId: actor,
      businessId: buyer.businessId,
    });
    const r3 = await insertAudit({
      occurredAt: AT(28),
      actorUserId: actor,
      businessId: null,
      action: 'otp.locked',
      targetType: 'otp_challenge',
    });

    const all = await adminGet(support, { actorUserId: actor });
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(items(all.body).map((item) => item.id)).toEqual([r3, r2, r1]);
    const [, second] = items(all.body);
    expect(second).toMatchObject({
      businessId: buyer.businessId,
      businessName: `Market ${buyer.businessId.slice(0, 8)}`,
      actor: { type: 'user', userId: actor, name: 'Aktör Bir' },
    });
    const one = await adminGet(operations, { actorUserId: actor, businessId: seller.businessId });
    expect(items(one.body).map((item) => item.id)).toEqual([r1]);
  });

  it('F6.2-AC2 SQL: kiracı bağlamında platform fonksiyonu, platform bağlamında kiracı fonksiyonu 42501; platform rolü yalnız super_admin/operations/support', async () => {
    const seller = await newSeller(region);
    const range = [AT(60).toISOString(), NOW.toISOString()];
    const tenantCtx = { businessId: seller.businessId, userId: seller.admin.userId };
    const errorCode = (result: { error: unknown }) =>
      (result.error as { code?: string } | undefined)?.code;
    expect(errorCode(await appUserQuery(tenantCtx, PLATFORM_PAGE_SQL, range))).toBe('42501');
    expect(
      errorCode(await appUserQuery({ platform: true, userId: operations }, TENANT_PAGE_SQL, range)),
    ).toBe('42501');
    // Platform bayrağı + işletme bağlamı birlikte: reddedilir.
    expect(
      errorCode(await appUserQuery({ ...tenantCtx, platform: true }, PLATFORM_PAGE_SQL, range)),
    ).toBe('42501');
    for (const userId of [content, await platformUser(null), seller.admin.userId]) {
      expect(
        errorCode(await appUserQuery({ platform: true, userId }, PLATFORM_PAGE_SQL, range)),
      ).toBe('42501');
    }
    const inactive = await platformUser('operations');
    await platformRows('update platform_staff set is_active = false where user_id = $1', [
      inactive,
    ]);
    expect(
      errorCode(await appUserQuery({ platform: true, userId: inactive }, PLATFORM_PAGE_SQL, range)),
    ).toBe('42501');
    for (const userId of [superAdmin, operations, support]) {
      expect(
        errorCode(await appUserQuery({ platform: true, userId }, PLATFORM_PAGE_SQL, range)),
      ).toBeUndefined();
    }
  });

  it('F6.2-AC3 süzgeçler (çoklu işlem, kullanıcı, tarih) ve imleçli sayfalama: occurred_at desc, id desc, tekrar/atlama yok', async () => {
    const seller = await newSeller(region);
    const other = await addMember(seller.businessId, 'seller_accountant');
    const same = AT(100);
    const ids = [
      await insertAudit({
        occurredAt: AT(105),
        actorUserId: seller.admin.userId,
        businessId: seller.businessId,
        action: 'role.created',
        targetType: 'role',
      }),
      await insertAudit({
        occurredAt: same,
        actorUserId: other.userId,
        businessId: seller.businessId,
        action: 'price_list.created',
        targetType: 'price_list',
      }),
      await insertAudit({
        occurredAt: same,
        actorUserId: seller.admin.userId,
        businessId: seller.businessId,
        action: 'role.updated',
        targetType: 'role',
      }),
      await insertAudit({
        occurredAt: AT(95),
        actorUserId: other.userId,
        businessId: seller.businessId,
        action: 'role.updated',
        targetType: 'role',
      }),
      await insertAudit({
        occurredAt: AT(90),
        actorUserId: seller.admin.userId,
        businessId: seller.businessId,
        action: 'connection.cancelled',
        targetType: 'connection',
      }),
    ];
    const expected = [ids[4], ids[3], ids[2], ids[1], ids[0]];
    const window = { from: AT(200).toISOString(), to: NOW.toISOString() };

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = {
        ...window,
        limit: '2',
        ...(cursor === null ? {} : { cursor }),
      };
      const page = await tenantGet(seller.businessId, seller.admin.userId, query);
      expect(page.status, JSON.stringify(page.body)).toBe(200);
      seen.push(...items(page.body).map((item) => item.id));
      cursor = (page.body as AuditLogPageView).nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(expected);

    const multi = await tenantGet(seller.businessId, seller.admin.userId, {
      ...window,
      action: 'role.created,role.updated',
    });
    expect(items(multi.body).map((item) => item.id)).toEqual([ids[3], ids[2], ids[0]]);
    const byUser = await tenantGet(seller.businessId, seller.admin.userId, {
      ...window,
      actorUserId: other.userId,
    });
    expect(items(byUser.body).map((item) => item.id)).toEqual([ids[3], ids[1]]);
    const byDate = await tenantGet(seller.businessId, seller.admin.userId, {
      from: AT(100).toISOString(),
      to: AT(95).toISOString(),
    });
    expect(items(byDate.body).map((item) => item.id)).toEqual([ids[3], ids[2], ids[1]]);
  });

  it('F6.2-AC3 aralık audit.max_range_days (366) üstü, bilinmeyen işlem, bozuk imleç, from > to ve limit > 100 → 422', async () => {
    const seller = await newSeller(region);
    const get = async (query: Record<string, string>) =>
      await tenantGet(seller.businessId, seller.admin.userId, query);
    const tooLong = await get({
      from: new Date(NOW.getTime() - 367 * DAY).toISOString(),
      to: NOW.toISOString(),
    });
    expect(tooLong.status).toBe(422);
    expect(code(tooLong.body)).toBe('VALIDATION_FAILED');
    expect(
      (
        await get({
          from: new Date(NOW.getTime() - 366 * DAY).toISOString(),
          to: NOW.toISOString(),
        })
      ).status,
    ).toBe(200);
    expect((await get({ action: 'not.an_action' })).status).toBe(422);
    expect((await get({ cursor: 'bozuk' })).status).toBe(422);
    expect((await get({ from: NOW.toISOString(), to: AT(10).toISOString() })).status).toBe(422);
    expect((await get({ limit: '101' })).status).toBe(422);
    expect(
      (await adminGet(operations, { from: new Date(NOW.getTime() - 400 * DAY).toISOString() }))
        .status,
    ).toBe(422);
  });

  it('F6.2-AC4 🔒 alanlar maskeli, ip yok; platform aktörü kiracıda adsız ve before/after null (Q1); üye olmayan adsız, çıkarılmış üye adlı (Q3)', async () => {
    const seller = await newSeller(region);
    await platformRows("update users set full_name = 'Admin Ad' where id = $1", [
      seller.admin.userId,
    ]);
    const removed = await addMember(seller.businessId, 'seller_accountant');
    await platformRows("update users set full_name = 'Eski Üye' where id = $1", [removed.userId]);
    await platformRows("update memberships set status = 'removed' where id = $1", [
      removed.membershipId,
    ]);
    const stranger = (await newSeller(region)).admin.userId;
    const window = { from: AT(300).toISOString(), to: NOW.toISOString() };

    const masked = await insertAudit({
      occurredAt: AT(250),
      actorUserId: seller.admin.userId,
      businessId: seller.businessId,
      before: { phone_e164: '+994501234567', nested: { fullName: 'Gizli Ad' }, price: '10.00' },
      after: { phone_e164: '***', price: '12.00' },
      ip: '10.1.2.3',
    });
    const platformRow = await insertAudit({
      occurredAt: AT(240),
      actorType: 'platform',
      actorUserId: operations,
      businessId: seller.businessId,
      action: 'business.suspended',
      targetType: 'business',
      targetId: seller.businessId,
      after: { reason: 'fraud', note: 'İç not' },
    });
    const strangerRow = await insertAudit({
      occurredAt: AT(230),
      actorUserId: stranger,
      businessId: seller.businessId,
    });
    const removedRow = await insertAudit({
      occurredAt: AT(220),
      actorUserId: removed.userId,
      businessId: seller.businessId,
    });
    const systemRow = await insertAudit({
      occurredAt: AT(210),
      actorType: 'system',
      actorUserId: null,
      businessId: seller.businessId,
      action: 'business.dormant_deactivated',
      targetType: 'business',
    });

    const res = await tenantGet(seller.businessId, seller.admin.userId, window);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const byId = new Map(items(res.body).map((item) => [item.id, item] as const));
    const first = byId.get(masked);
    expect(first?.before).toEqual({
      phone_e164: '***',
      nested: { fullName: '***' },
      price: '10.00',
    });
    expect(first?.after).toEqual({ phone_e164: '***', price: '12.00' });
    expect(first?.actor).toEqual({ type: 'user', userId: seller.admin.userId, name: 'Admin Ad' });
    expect(JSON.stringify(res.body)).not.toContain('10.1.2.3');
    for (const item of items(res.body)) expect(item).not.toHaveProperty('ip');
    expect(byId.get(platformRow)).toMatchObject({
      action: 'business.suspended',
      actor: { type: 'platform', userId: null, name: null },
      before: null,
      after: null,
      businessName: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('İç not');
    expect(byId.get(strangerRow)?.actor).toEqual({ type: 'user', userId: stranger, name: null });
    expect(byId.get(removedRow)?.actor.name).toBe('Eski Üye');
    expect(byId.get(systemRow)?.actor).toEqual({ type: 'system', userId: null, name: null });

    // SQL düzeyinde de (Q1 DEFINER içinde): uygulamaya güvenilmez.
    const sqlRows = await appUserQuery(
      { businessId: seller.businessId, userId: seller.admin.userId },
      TENANT_PAGE_SQL,
      [window.from, window.to],
    );
    const platformSql = sqlRows.rows.find((row) => String(row.log_id) === platformRow);
    expect(platformSql).toMatchObject({
      log_actor_user_id: null,
      log_actor_name: null,
      log_before: null,
      log_after: null,
    });
    expect(Object.keys(sqlRows.rows[0] ?? {})).not.toContain('log_ip');

    // Platform ucunda aynı satır adı ve içeriğiyle (ip yine yok).
    const admin = await adminGet(support, { ...window, businessId: seller.businessId });
    const adminPlatform = items(admin.body).find((item) => item.id === platformRow);
    expect(adminPlatform).toMatchObject({
      actor: { type: 'platform', userId: operations },
      after: { reason: 'fraud', note: 'İç not' },
    });
    expect(JSON.stringify(admin.body)).not.toContain('10.1.2.3');
    expect(items(admin.body).find((item) => item.id === masked)?.before).toEqual({
      phone_e164: '***',
      nested: { fullName: '***' },
      price: '10.00',
    });
  });
});
