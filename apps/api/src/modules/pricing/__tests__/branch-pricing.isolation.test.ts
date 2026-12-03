// F3.8a şube fiyatı ve şube indirimi kiracı izolasyonu (R30, R31, R39; kart F3.8a-ISO). Uçlar HTTP
// üzerinden; veritabanı kuralları doğrudan SQL ile, uygulama rolü app_user (RLS'e tabi). Başka satıcı
// kuralları göremez, değiştiremez, silemez; perakendeci tabloları okuyamaz; B perakendecisi A'nın
// şubesinin fiyatını hiçbir yoldan alamaz; şube D fonksiyonu yalnız aktif bağlantıda ve sabit kolonlarla.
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
  businessRows,
  type Buyer,
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  productBody,
  runSeeds,
  type SeedCategories,
  type Seller,
  seedCategories,
  TestHttp,
} from './pricing-fixtures';

async function errorCode(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

describe('F3.8a şube fiyatı ve şube indirimi kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let cats: SeedCategories;
  let sellerA: Seller;
  let sellerB: Seller;
  let buyer: Buyer;
  let otherBuyer: Buyer;
  let branch: string;
  let otherBranch: string;
  let packagingA: string;
  let discountId: string;

  const as = <T>(businessId: string, fn: (tx: Tx) => Promise<T>) =>
    withTenantTx({ businessId, userId: null }, fn);

  async function headers(who: { admin: { userId: string }; businessId: string }) {
    return { ...(await h.bearer(who.admin.userId)), 'X-Business-Id': who.businessId };
  }

  async function newBranch(who: Buyer): Promise<string> {
    const id = randomUUID();
    await businessRows(
      who.businessId,
      `insert into branches (id, business_id, name, address_line) values ($1, $2, 'Merkez', 'Ünvan')`,
      [id, who.businessId],
    );
    return id;
  }

  /** Varsayılan liste + yayınlanmış ürün (koli fiyatı 10). */
  async function setup(who: Seller): Promise<string> {
    const list = await h
      .http()
      .post('/api/v1/price-lists')
      .set(await headers(who))
      .send({ name: 'Əsas', currency: 'AZN', vatIncluded: true, vatRate: '18' });
    expect(list.status, JSON.stringify(list.body)).toBe(201);
    const created = await h
      .http()
      .post('/api/v1/products')
      .set(await headers(who))
      .send(productBody(cats.child));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { packaging: { id: string; level: string }[] }[];
    };
    const published = await h
      .http()
      .patch(`/api/v1/products/${product.id}`)
      .set(await headers(who))
      .send({ status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const packaging = product.variants[0]?.packaging.find((item) => item.level === 'case');
    if (packaging === undefined) throw new Error('ambalaj yok');
    const put = await h
      .http()
      .put(`/api/v1/price-lists/${(list.body as { id: string }).id}/items`)
      .set(await headers(who))
      .send({ items: [{ packagingId: packaging.id, unitPrice: '10' }] });
    expect(put.status).toBe(200);
    return packaging.id;
  }

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F3.8a izolasyon');
    cats = await seedCategories();
    sellerA = await newSeller(region);
    sellerB = await newSeller(region);
    buyer = await newBuyer(region);
    otherBuyer = await newBuyer(region);
    branch = await newBranch(buyer);
    otherBranch = await newBranch(otherBuyer);
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [{ provide: REDIS_CLIENT, useValue: redis.client }],
    });
    h = new TestHttp(app);
    packagingA = await setup(sellerA);
    await setup(sellerB);
    const connectionId = await activeConnection(sellerA, buyer, new Date());
    await activeConnection(sellerA, otherBuyer, new Date());
    await activeConnection(sellerB, otherBuyer, new Date());
    const a = await headers(sellerA);
    expect(
      (
        await h
          .http()
          .patch(`/api/v1/connections/${connectionId}/terms`)
          .set(a)
          .send({ branchPricingEnabled: true })
      ).status,
    ).toBe(200);
    const price = await h
      .http()
      .put('/api/v1/customer-prices')
      .set(a)
      .send({
        buyerId: buyer.businessId,
        branchId: branch,
        items: [{ packagingId: packagingA, unitPrice: '5' }],
      });
    expect(price.status, JSON.stringify(price.body)).toBe(200);
    const discount = await h
      .http()
      .post('/api/v1/branch-discounts')
      .set(a)
      .set('Idempotency-Key', randomUUID())
      .send({ buyerId: buyer.businessId, branchId: branch, target: 'all', percent: '10' });
    expect(discount.status, JSON.stringify(discount.body)).toBe(201);
    discountId = (discount.body as { id: string }).id;
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  it("F3.8a-ISO başka satıcı A'nın şube kurallarını ve şubelerini uçlarda göremez, değiştiremez, silemez", async () => {
    const b = await headers(sellerB);
    // B'nin bu perakendeciyle bağlantısı yok: şubeler ve kurallar 404.
    expect(
      (await h.http().get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`).set(b)).status,
    ).toBe(404);
    expect(
      (await h.http().get(`/api/v1/branch-discounts?buyerId=${buyer.businessId}`).set(b)).status,
    ).toBe(404);
    expect(
      (
        await h
          .http()
          .get(`/api/v1/customer-prices?buyerId=${buyer.businessId}&branchId=${branch}`)
          .set(b)
      ).status,
    ).toBe(404);
    expect(
      (await h.http().patch(`/api/v1/branch-discounts/${discountId}`).set(b).send({ percent: '1' }))
        .status,
    ).toBe(404);
    expect((await h.http().delete(`/api/v1/branch-discounts/${discountId}`).set(b)).status).toBe(
      404,
    );
    // B'nin bağlı olduğu perakendecide A'nın şubesi bilinmez (D fonksiyonu yalnız o perakendecinin şubeleri).
    const foreignBranch = await h
      .http()
      .post('/api/v1/branch-discounts')
      .set(b)
      .set('Idempotency-Key', randomUUID())
      .send({ buyerId: otherBuyer.businessId, branchId: branch, target: 'all', percent: '1' });
    expect(foreignBranch.status).toBe(422);
    expect(foreignBranch.body).toMatchObject({ details: { branchId: ['not_found'] } });
    const rows = await platformRows<{ percent: string }>(
      `select percent from branch_discounts where seller_id = $1`,
      [sellerA.businessId],
    );
    expect(rows).toEqual([{ percent: '10.00' }]);
  });

  it("F3.8a-ISO R30: B perakendecisi A'nın şubesiyle fiyat isteyemez; kendi şubesinde şube fiyatı/indirimi almaz; perakendeci uçları 403", async () => {
    const asOther = await headers(otherBuyer);
    expect(
      (await h.http().get(`/api/v1/browse/products?branchId=${branch}`).set(asOther)).status,
    ).toBe(404);
    const own = await h
      .http()
      .get(`/api/v1/browse/products?branchId=${otherBranch}&sellerId=${sellerA.businessId}`)
      .set(asOther);
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const item = (
      own.body as { items: { packagingId: string; price: Record<string, unknown> }[] }
    ).items.find((row) => row.packagingId === packagingA);
    expect(item?.price).toMatchObject({ source: 'default_list', branchDiscountPercent: null });
    // DEFINER fonksiyonu başka perakendecinin şubesini yok sayar.
    const inputs = await as(otherBuyer.businessId, (tx) =>
      tx.execute<{ kind: string }>(
        sql`select kind from buyer_price_inputs(ARRAY[${packagingA}::uuid], now(), ${branch}::uuid)`,
      ),
    );
    expect(inputs.rows.map((row) => row.kind)).toEqual(['default']);
    // A perakendecisi kendi şubesinde alır.
    const mine = await as(buyer.businessId, (tx) =>
      tx.execute<{ kind: string }>(
        sql`select kind from buyer_price_inputs(ARRAY[${packagingA}::uuid], now(), ${branch}::uuid)
             order by kind`,
      ),
    );
    expect(mine.rows.map((row) => row.kind)).toEqual(['branch', 'branch_discount', 'default']);

    const asBuyer = await headers(buyer);
    for (const url of [
      `/api/v1/branch-pricing?buyerId=${buyer.businessId}`,
      `/api/v1/branch-discounts?buyerId=${buyer.businessId}`,
    ]) {
      expect((await h.http().get(url).set(asBuyer)).status, url).toBe(403);
    }
  });

  it('F3.8a-ISO veritabanı: B ve perakendeci satır görmez; A adına yazılamaz; şube FK başka perakendecinin şubesini reddeder; eşleşme fonksiyonu yalnız kendi satırları', async () => {
    const count = (tx: Tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from branch_discounts`);
    expect((await as(sellerB.businessId, count)).rows[0]?.n).toBe(0);
    expect((await as(sellerA.businessId, count)).rows[0]?.n).toBe(1);
    expect((await as(buyer.businessId, count)).rows[0]?.n).toBe(0);
    const branchPrices = (tx: Tx) =>
      tx.execute<{ n: number }>(
        sql`select count(*)::int as n from customer_prices where branch_id is not null`,
      );
    expect((await as(buyer.businessId, branchPrices)).rows[0]?.n).toBe(0);
    expect((await as(sellerB.businessId, branchPrices)).rows[0]?.n).toBe(0);

    expect(
      await errorCode(() =>
        as(sellerB.businessId, (tx) =>
          tx.execute(sql`insert into branch_discounts (id, seller_id, buyer_id, branch_id, target,
                                                       percent, valid_from)
                         values (${randomUUID()}, ${sellerA.businessId}, ${buyer.businessId},
                                 ${branch}, 'all', 1, now())`),
        ),
      ),
    ).toBe('42501');
    expect(
      await errorCode(() =>
        as(sellerA.businessId, (tx) =>
          tx.execute(sql`insert into branch_discounts (id, seller_id, buyer_id, branch_id, target,
                                                       percent, valid_from)
                         values (${randomUUID()}, ${sellerA.businessId}, ${otherBuyer.businessId},
                                 ${branch}, 'all', 1, now())`),
        ),
      ),
    ).toBe('23503');
    expect(
      await errorCode(() =>
        as(sellerA.businessId, (tx) =>
          tx.execute(sql`insert into customer_prices (seller_id, buyer_id, branch_id, packaging_id,
                                                      unit_price, valid_from)
                         values (${sellerA.businessId}, ${otherBuyer.businessId}, ${branch},
                                 ${packagingA}, 1, now())`),
        ),
      ),
    ).toBe('23503');
    const updated = await as(sellerB.businessId, (tx) =>
      tx.execute(sql`update branch_discounts set percent = 1 where id = ${discountId}`),
    );
    expect(updated.rowCount).toBe(0);

    const matches = (businessId: string, sellerId: string) =>
      as(businessId, (tx) =>
        tx.execute<{ percent: string }>(
          sql`select percent from branch_discount_matches(${sellerId}::uuid, ${buyer.businessId}::uuid,
                ${branch}::uuid, ARRAY[${packagingA}::uuid], now())`,
        ),
      );
    expect((await matches(sellerA.businessId, sellerA.businessId)).rows).toEqual([
      { percent: '10.00' },
    ]);
    expect((await matches(sellerB.businessId, sellerA.businessId)).rows).toEqual([]);
    expect((await matches(buyer.businessId, sellerA.businessId)).rows).toEqual([]);
  });

  it('F3.8a-D connection_buyer_branches: yalnız aktif bağlantılı toptancı, sabit dört kolon, perakendeci ve bağlamsız 42501', async () => {
    const branches = (businessId: string, buyerId: string) =>
      as(businessId, (tx) =>
        tx.execute(sql`select * from connection_buyer_branches(${buyerId}::uuid)`),
      );
    const seen = await branches(sellerA.businessId, buyer.businessId);
    expect(seen.rows).toHaveLength(1);
    expect(Object.keys(seen.rows[0] ?? {}).sort()).toEqual(['id', 'name', 'region_id', 'status']);
    expect((await branches(sellerB.businessId, buyer.businessId)).rows).toEqual([]);
    expect(await errorCode(() => branches(otherBuyer.businessId, buyer.businessId))).toBe('42501');
    expect(
      await errorCode(() =>
        withPlatformTx({ userId: randomUUID() }, (tx) =>
          tx.execute(sql`select * from connection_buyer_branches(${buyer.businessId}::uuid)`),
        ),
      ),
    ).toBe('42501');
    const [result] = await platformRows<{ result: string }>(
      `select pg_get_function_result('connection_buyer_branches(uuid)'::regprocedure) as result`,
    );
    expect(result?.result).toBe('TABLE(id uuid, name text, region_id uuid, status text)');
  });

  it('F3.8a-ISO platform yalnız okur (R39); politika kümesi ve arşiv tetikleyicisi bekçisi', async () => {
    const platform = <T>(fn: (tx: Tx) => Promise<T>) =>
      withPlatformTx({ userId: randomUUID() }, fn);
    const seen = await platform((tx) =>
      tx.execute<{ n: number }>(
        sql`select count(*)::int as n from branch_discounts where seller_id = ${sellerA.businessId}`,
      ),
    );
    expect(seen.rows[0]?.n).toBe(1);
    expect(
      (
        await platform((tx) =>
          tx.execute(sql`update branch_discounts set percent = 1 where id = ${discountId}`),
        )
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await platform((tx) =>
          tx.execute(sql`delete from branch_discounts where id = ${discountId}`),
        )
      ).rowCount,
    ).toBe(0);

    const policies = await platformRows<{ policyname: string; cmd: string; roles: string[] }>(
      `select policyname, cmd, roles::text[] as roles from pg_policies
        where tablename = 'branch_discounts' order by policyname`,
    );
    expect(policies).toEqual([
      { policyname: 'branch_discounts_definer_archive', cmd: 'DELETE', roles: ['migrator'] },
      { policyname: 'branch_discounts_definer_select', cmd: 'SELECT', roles: ['migrator'] },
      { policyname: 'branch_discounts_platform_select', cmd: 'SELECT', roles: ['public'] },
      { policyname: 'branch_discounts_tenant', cmd: 'ALL', roles: ['public'] },
    ]);
    const triggers = await platformRows<{ tgname: string; tgenabled: string }>(
      `select tgname, tgenabled from pg_trigger
        where tgname in ('businesses_archived_clear_branch_discounts', 'branch_discounts_buyer_guard')
        order by tgname`,
    );
    expect(triggers).toEqual([
      { tgname: 'branch_discounts_buyer_guard', tgenabled: 'O' },
      { tgname: 'businesses_archived_clear_branch_discounts', tgenabled: 'O' },
    ]);
  });
});
