// F6.2 audit okuma testlerinin kurulumu (modül sınırı: platform-admin test fikstürlerinin kısaltılmış
// kopyası): seed'ler, bölge, toptancı / perakendeci, üyeler, platform kullanıcısı. Audit satırları
// tablo sahibi `migrator` ile doğrudan eklenir (zaman ve içerik testte belirlenir); okuma yalnız HTTP
// uçları ve DEFINER fonksiyonlarıyla sınanır.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { connectAsAppUser, connectAsMigrator } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { insertTestUser, insertTestUsers, randomTestPhone } from '../../../../test/users';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { seedAccess } from '../../../modules/access';
import { seedBilling } from '../../../modules/billing';
import { seedBusinesses } from '../../../modules/businesses';
import { seedI18n } from '../../../modules/i18n';
import { TokenService } from '../../../modules/identity';
import { Clock, FixedClock, SystemClock } from '../../clock';
import { UuidV7IdGenerator } from '../../id-generator';

const ids = new UuidV7IdGenerator(new SystemClock());

export const NOW = new Date('2026-12-27T10:00:00.000Z');

export async function runSeeds(): Promise<void> {
  const client = await connectAsMigrator();
  try {
    await seedI18n(client);
    await seedBusinesses(client);
    await seedBilling(client, () => ids.next());
    await seedAccess(client, () => ids.next());
  } finally {
    await client.end();
  }
}

/** Platform bağlamında (migrator, `app.is_platform`) sorgu. */
export async function platformRows<Row extends Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<Row[]> {
  return await contextRows({ platform: true }, text, params);
}

async function contextRows<Row extends Record<string, unknown>>(
  context: { readonly platform?: boolean; readonly businessId?: string },
  text: string,
  params: unknown[],
): Promise<Row[]> {
  const client = await connectAsMigrator();
  try {
    await client.query('begin');
    if (context.platform === true) {
      await client.query("select set_config('app.is_platform', 'true', true)");
    }
    if (context.businessId !== undefined) {
      await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
    }
    const result = await client.query<Row>(text, params);
    await client.query('commit');
    return result.rows;
  } finally {
    await client.end();
  }
}

export async function newRegion(name: string, parentId?: string): Promise<string> {
  const [row] = await platformRows<{ id: string }>(
    `insert into regions (country_code, type, parent_id, name)
     values ('AZ', $1, $2, $3::jsonb) returning id`,
    [parentId === undefined ? 'city' : 'district', parentId ?? null, JSON.stringify({ az: name })],
  );
  if (row === undefined) throw new Error('bölge eklenemedi');
  return row.id;
}

export interface Member {
  readonly userId: string;
  readonly membershipId: string;
}

/** İşletmeye şablondan rol + üyelik; isteğe bağlı temsilci bölgeleri. */
export async function addMember(
  businessId: string,
  templateCode: string,
  regionIds: readonly string[] = [],
): Promise<Member> {
  const userId = randomUUID();
  await insertTestUser({ id: userId, phone: randomTestPhone() });
  await platformRows(
    `insert into roles (id, business_id, name, capability, is_business_admin, source_template_id)
     select $1, $2, name, capability, is_business_admin, id from role_templates where code = $3
     on conflict (business_id, source_template_id)
       where source_template_id is not null and not is_custom do nothing`,
    [randomUUID(), businessId, templateCode],
  );
  const [role] = await platformRows<{ id: string }>(
    `select r.id from roles r join role_templates t on t.id = r.source_template_id
      where r.business_id = $1 and t.code = $2 and not r.is_custom`,
    [businessId, templateCode],
  );
  if (role === undefined) throw new Error(`rol yok: ${templateCode}`);
  await platformRows(
    `insert into role_permissions (role_id, permission_code, scope)
     select $1, p.permission_code, p.default_scope
       from role_template_permissions p join role_templates t on t.id = p.template_id
      where t.code = $2
     on conflict do nothing`,
    [role.id, templateCode],
  );
  const membershipId = randomUUID();
  await platformRows(
    `insert into memberships (id, user_id, business_id, role_id, job_title_id)
     select $1, $2, $3, $4, j.id
       from job_titles j join role_templates t on t.id = j.role_template_id
      where t.code = $5 and j.code = t.code`,
    [membershipId, userId, businessId, role.id, templateCode],
  );
  for (const regionId of regionIds) {
    await platformRows(
      'insert into membership_regions (membership_id, region_id) values ($1, $2)',
      [membershipId, regionId],
    );
  }
  return { userId, membershipId };
}

async function startSubscription(businessId: string, planCode: string): Promise<void> {
  await platformRows(
    `insert into subscriptions
       (id, business_id, plan_id, status, current_period_start, current_period_end)
     select $1, $2, id, 'active', current_date, current_date + 30 from plans where code = $3`,
    [randomUUID(), businessId, planCode],
  );
}

export interface Seller {
  readonly businessId: string;
  readonly admin: Member;
}

/** Onaylı, aktif toptancı + admin + `pilot` aboneliği (haklar sınırsız). */
export async function newSeller(regionId: string): Promise<Seller> {
  const businessId = randomUUID();
  await platformRows(
    `insert into businesses (id, legal_name, region_id, timezone, created_via)
     values ($1, $2, $3, 'Asia/Baku', 'admin')`,
    [businessId, `Toptan ${businessId.slice(0, 8)}`, regionId],
  );
  await platformRows(
    `insert into business_capabilities (business_id, capability, status, approved_at)
     values ($1, 'seller', 'approved', now())`,
    [businessId],
  );
  await platformRows('insert into seller_profiles (business_id) values ($1)', [businessId]);
  await startSubscription(businessId, 'pilot');
  return { businessId, admin: await addMember(businessId, 'seller_business_admin') };
}

export interface Buyer {
  readonly businessId: string;
  readonly admin: Member;
}

/** Onaylı `buyer` yetenekli perakendeci + admin; dizinde görünürlüğü ayarlanabilir. */
export async function newBuyer(regionId: string, listed = true): Promise<Buyer> {
  const businessId = randomUUID();
  await platformRows(
    `insert into businesses (id, legal_name, region_id, timezone, created_via)
     values ($1, $2, $3, 'Asia/Baku', 'self_signup')`,
    [businessId, `Market ${businessId.slice(0, 8)}`, regionId],
  );
  await platformRows(
    `insert into business_capabilities (business_id, capability, status, approved_at)
     values ($1, 'buyer', 'approved', now())`,
    [businessId],
  );
  await platformRows(
    `insert into buyer_profiles (business_id, activity_type_id, listed_in_directory)
     select $1, id, $2 from activity_types order by sort_order, id limit 1`,
    [businessId, listed],
  );
  await platformRows('insert into business_privacy (business_id) values ($1)', [businessId]);
  return { businessId, admin: await addMember(businessId, 'buyer_business_admin') };
}

export type PlatformRoleName = 'super_admin' | 'operations' | 'support' | 'content';

/** Platform ekibinden kullanıcı (platform_staff S tablosu; migrator ile). */
export async function platformUser(role: PlatformRoleName | null): Promise<string> {
  const userId = randomUUID();
  await insertTestUsers(userId);
  if (role === null) return userId;
  const client = await connectAsMigrator();
  try {
    await client.query('insert into platform_staff (user_id, role) values ($1, $2)', [
      userId,
      role,
    ]);
  } finally {
    await client.end();
  }
  return userId;
}

export class AuditHttp {
  constructor(private readonly app: NestFastifyApplication) {}

  http() {
    return request(this.app.getHttpServer());
  }

  async bearer(userId: string): Promise<{ Authorization: string }> {
    const signed = await this.app.get(TokenService).signAccess({ userId, sessionId: randomUUID() });
    return { Authorization: `Bearer ${signed.token}` };
  }
}

export interface AuditSeed {
  readonly occurredAt: Date;
  readonly actorType?: 'user' | 'system' | 'platform';
  readonly actorUserId?: string | null;
  readonly businessId: string | null;
  readonly action?: string;
  readonly targetType?: string;
  readonly targetId?: string;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly ip?: string | null;
  readonly impersonationSessionId?: string | null;
}

/** Audit satırı ekler (migrator; ham değer, maskelenmeden); kimliği döner. */
export async function insertAudit(seed: AuditSeed): Promise<string> {
  const client = await connectAsMigrator();
  try {
    const result = await client.query<{ id: string }>(
      `insert into audit_logs (occurred_at, actor_type, actor_user_id, business_id, action,
         target_type, target_id, before, after, ip, impersonation_session_id, request_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'req-test')
       returning id::text`,
      [
        seed.occurredAt,
        seed.actorType ?? 'user',
        seed.actorUserId ?? null,
        seed.businessId,
        seed.action ?? 'setting.updated',
        seed.targetType ?? 'setting',
        seed.targetId ?? 'target',
        seed.before === undefined ? null : JSON.stringify(seed.before),
        seed.after === undefined ? null : JSON.stringify(seed.after),
        seed.ip ?? null,
        seed.impersonationSessionId ?? null,
      ],
    );
    const id = result.rows[0]?.id;
    if (id === undefined) throw new Error('audit satırı eklenmedi');
    return id;
  } finally {
    await client.end();
  }
}

/**
 * `app_user` bağlantısında, verilen bağlamla tek ifade (işlem geri alınır). Hata yakalanıp döner:
 * DEFINER bağlam denetimi ve doğrudan tablo erişimi (42501) sınanır.
 */
export async function appUserQuery(
  context: { businessId?: string; userId?: string; platform?: boolean },
  text: string,
  params: unknown[] = [],
): Promise<{ rows: Record<string, unknown>[]; error: unknown }> {
  const client = await connectAsAppUser();
  try {
    await client.query('begin');
    if (context.businessId !== undefined) {
      await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
    }
    if (context.userId !== undefined) {
      await client.query("select set_config('app.user_id', $1, true)", [context.userId]);
    }
    if (context.platform === true) {
      await client.query("select set_config('app.is_platform', 'true', true)");
    }
    try {
      const result = await client.query<Record<string, unknown>>(text, params);
      return { rows: result.rows, error: undefined };
    } catch (error: unknown) {
      return { rows: [], error };
    }
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

export const TENANT_PAGE_SQL = `select * from audit_log_page(null, null, $1::timestamptz,
  $2::timestamptz, null, null, 100)`;
export const PLATFORM_PAGE_SQL = `select * from audit_log_platform_page(null, null, null,
  $1::timestamptz, $2::timestamptz, null, null, 100)`;

export interface AuditApp {
  readonly app: NestFastifyApplication;
  readonly redis: TestRedis;
  readonly api: AuditHttp;
}

export async function startAuditApp(): Promise<AuditApp> {
  const redis = createTestRedis();
  const app = await createTestApp({
    env: { REDIS_URL: process.env.REDIS_URL ?? '' },
    overrides: [
      { provide: Clock, useValue: new FixedClock(NOW) },
      { provide: REDIS_CLIENT, useValue: redis.client },
    ],
  });
  return { app, redis, api: new AuditHttp(app) };
}
