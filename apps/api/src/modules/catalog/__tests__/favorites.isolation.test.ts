// F3.14 favoriler kiracı izolasyonu (R26; kart F3.14-ISO). Uçlar HTTP üzerinden; veritabanı
// kuralları doğrudan SQL ile, uygulama rolü app_user (RLS'e tabi). Bağlantısız toptancının ürünü
// favori yoluyla dönmez ve eklenemez; başka perakendecinin veya başka üyenin favori satırı
// okunmaz, yazılmaz, silinmez; toptancı uçları çağıramaz.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { pgErrorCode } from '../../../../test/isolation';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { type Tx, withPlatformTx, withTenantTx } from '../../../core/db';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  businessRows,
  type Buyer,
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  productBody,
  runSeeds,
  type SeedCategories,
  seedCategories,
  type Seller,
  TestHttp,
} from './product-fixtures';

async function errorCode(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

describe('F3.14 favoriler kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let cats: SeedCategories;
  let connected: Seller;
  let stranger: Seller;
  let buyer: Buyer;
  let otherBuyer: Buyer;
  let branchId: string;
  let visibleProduct: string;
  let strangerProduct: string;

  const as = <T>(businessId: string, userId: string | null, fn: (tx: Tx) => Promise<T>) =>
    withTenantTx({ businessId, userId }, fn);

  async function headers(businessId: string, userId: string) {
    return { ...(await h.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function publish(seller: Seller): Promise<string> {
    const set = await headers(seller.businessId, seller.admin.userId);
    const created = await h
      .http()
      .post('/api/v1/products')
      .set(set)
      .set('Idempotency-Key', randomUUID())
      .send(productBody(cats.child));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = (created.body as { id: string }).id;
    const published = await h
      .http()
      .patch(`/api/v1/products/${id}`)
      .set(set)
      .send({ status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    return id;
  }

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F3.14 izolasyon');
    cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [{ provide: REDIS_CLIENT, useValue: redis.client }],
    });
    h = new TestHttp(app);

    connected = await newSeller(region);
    stranger = await newSeller(region);
    buyer = await newBuyer(region);
    otherBuyer = await newBuyer(region);
    branchId = randomUUID();
    await businessRows(
      buyer.businessId,
      `insert into branches (id, business_id, name, address_line, status)
       values ($1, $2, 'Şube', 'Ünvan', 'active')`,
      [branchId, buyer.businessId],
    );
    visibleProduct = await publish(connected);
    strangerProduct = await publish(stranger);
    await activeConnection(connected, buyer, new Date());
    // Başka perakendeci yabancı toptancıya bağlı; onun favorisi var.
    await activeConnection(stranger, otherBuyer, new Date());
    const res = await h
      .http()
      .put(`/api/v1/favorites/${strangerProduct}`)
      .set(await headers(otherBuyer.businessId, otherBuyer.admin.userId));
    expect(res.status).toBe(204);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  it('F3.14-ISO bağlantısız toptancının ürünü favoriye eklenemez (404) ve favori yoluyla dönmez', async () => {
    const set = await headers(buyer.businessId, buyer.admin.userId);
    const put = await h.http().put(`/api/v1/favorites/${strangerProduct}`).set(set);
    expect(put.status).toBe(404);
    expect((await h.http().put(`/api/v1/favorites/${visibleProduct}`).set(set)).status).toBe(204);

    // Doğrudan SQL ile yazılmış favori satırı bile listeye sızmaz (görünürlük fonksiyonu süzer).
    await as(buyer.businessId, buyer.admin.userId, (tx) =>
      tx.execute(sql`insert into favorites (buyer_id, user_id, product_id)
                     values (${buyer.businessId}, ${buyer.admin.userId}, ${strangerProduct})`),
    );
    const list = await h
      .http()
      .get(`/api/v1/browse/products?branchId=${branchId}&favorites=true`)
      .set(set);
    expect(list.status).toBe(200);
    const ids = (list.body as { items: { productId: string; sellerId: string }[] }).items;
    expect(ids.map((item) => item.productId)).toEqual([visibleProduct]);
    const strangerFiltered = await h
      .http()
      .get(
        `/api/v1/browse/products?branchId=${branchId}&favorites=true&sellerId=${stranger.businessId}`,
      )
      .set(set);
    expect((strangerFiltered.body as { items: unknown[] }).items).toEqual([]);
  });

  it('F3.14-ISO başka perakendecinin ve başka üyenin favori satırı okunmaz, yazılmaz, silinmez', async () => {
    const other = await as(buyer.businessId, buyer.admin.userId, (tx) =>
      tx.execute(sql`select 1 from favorites where buyer_id = ${otherBuyer.businessId}`),
    );
    expect(other.rows).toEqual([]);
    const removed = await as(buyer.businessId, buyer.admin.userId, (tx) =>
      tx.execute(sql`delete from favorites where buyer_id = ${otherBuyer.businessId}`),
    );
    expect(removed.rowCount).toBe(0);
    expect(
      await errorCode(() =>
        as(buyer.businessId, buyer.admin.userId, (tx) =>
          tx.execute(sql`insert into favorites (buyer_id, user_id, product_id)
                         values (${otherBuyer.businessId}, ${buyer.admin.userId}, ${visibleProduct})`),
        ),
      ),
    ).toBe('42501');
    // Aynı işletmenin başka üyesi adına yazılamaz, onun satırını göremez.
    const member = await addMember(buyer.businessId, 'buyer_purchaser');
    expect(
      await errorCode(() =>
        as(buyer.businessId, buyer.admin.userId, (tx) =>
          tx.execute(sql`insert into favorites (buyer_id, user_id, product_id)
                         values (${buyer.businessId}, ${member.userId}, ${visibleProduct})`),
        ),
      ),
    ).toBe('42501');
    const memberView = await as(buyer.businessId, member.userId, (tx) =>
      tx.execute(sql`select 1 from favorites`),
    );
    expect(memberView.rows).toEqual([]);
    // Toptancı bağlamı perakendecinin favorilerini görmez.
    const sellerView = await as(stranger.businessId, stranger.admin.userId, (tx) =>
      tx.execute(sql`select 1 from favorites`),
    );
    expect(sellerView.rows).toEqual([]);
    const still = await platformRows<{ n: number }>(
      'select count(*)::int as n from favorites where buyer_id = $1',
      [otherBuyer.businessId],
    );
    expect(still[0]?.n).toBe(1);
  });

  it('F3.14-ISO toptancı uçları çağıramaz (403); toptancı/platform bağlamı görünürlük fonksiyonunu çağıramaz', async () => {
    const set = await headers(connected.businessId, connected.admin.userId);
    expect((await h.http().put(`/api/v1/favorites/${visibleProduct}`).set(set)).status).toBe(403);
    expect((await h.http().delete(`/api/v1/favorites/${visibleProduct}`).set(set)).status).toBe(
      403,
    );
    const call = sql`select buyer_product_visible(${visibleProduct}::uuid)`;
    expect(
      await errorCode(() =>
        as(connected.businessId, connected.admin.userId, (tx) => tx.execute(call)),
      ),
    ).toBe('42501');
    expect(
      await errorCode(() => withPlatformTx({ userId: randomUUID() }, (tx) => tx.execute(call))),
    ).toBe('42501');
  });

  it('F3.14-ISO platform yalnız okur; politika kümesi ve arşiv tetikleyicisi bekçisi', async () => {
    const platform = <T>(fn: (tx: Tx) => Promise<T>) =>
      withPlatformTx({ userId: randomUUID() }, fn);
    const seen = await platform((tx) =>
      tx.execute<{ n: number }>(
        sql`select count(*)::int as n from favorites where buyer_id = ${otherBuyer.businessId}`,
      ),
    );
    expect(seen.rows[0]?.n).toBe(1);
    const remove = await platform((tx) =>
      tx.execute(sql`delete from favorites where buyer_id = ${otherBuyer.businessId}`),
    );
    expect(remove.rowCount).toBe(0);

    const policies = await platformRows<{ policyname: string; cmd: string; roles: string[] }>(
      `select policyname, cmd, roles::text[] as roles from pg_policies
        where tablename = 'favorites' order by policyname`,
    );
    expect(policies).toEqual([
      { policyname: 'favorites_definer_archive', cmd: 'DELETE', roles: ['migrator'] },
      { policyname: 'favorites_definer_select', cmd: 'SELECT', roles: ['migrator'] },
      { policyname: 'favorites_platform_select', cmd: 'SELECT', roles: ['public'] },
      { policyname: 'favorites_tenant', cmd: 'ALL', roles: ['public'] },
    ]);
    const triggers = await platformRows<{ tgenabled: string }>(
      `select tgenabled from pg_trigger
        where tgname = 'businesses_archived_clear_favorites'
          and tgrelid = 'businesses'::regclass`,
    );
    expect(triggers).toEqual([{ tgenabled: 'O' }]);
    // T6: elle yazılan FK'lar (ürün ve kullanıcı silinince satır gider) ve GRANT'lar.
    const fks = await platformRows<{ name: string; on_delete: string }>(
      `select conname as name, confdeltype::text as on_delete from pg_constraint
        where conrelid = 'favorites'::regclass and contype = 'f' order by conname`,
    );
    expect(fks).toEqual([
      { name: 'favorites_buyer_id_businesses_id_fk', on_delete: 'a' },
      { name: 'favorites_product_id_products_id_fk', on_delete: 'c' },
      { name: 'favorites_user_id_users_id_fk', on_delete: 'c' },
    ]);
    const [grants] = await platformRows<Record<string, boolean>>(
      `select has_table_privilege('app_user', 'favorites', 'SELECT') as can_select,
              has_table_privilege('app_user', 'favorites', 'INSERT') as can_insert,
              has_table_privilege('app_user', 'favorites', 'DELETE') as can_delete,
              has_any_column_privilege('app_user', 'favorites', 'UPDATE') as can_update`,
    );
    expect(grants).toEqual({
      can_select: true,
      can_insert: true,
      can_delete: true,
      can_update: false,
    });
  });
});
