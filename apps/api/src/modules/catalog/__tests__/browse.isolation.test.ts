// F3.12a perakendeci ürün listesi kiracı izolasyonu (R26, R30; kart F3.12a-ISO). Uçlar HTTP
// üzerinden; DEFINER fonksiyonları doğrudan SQL ile, uygulama rolü app_user (RLS'e tabi).
// Bağlantısı olmayan, bağlantısı bitmiş veya askıya alınmış toptancının ürünü hiçbir süzgeç,
// `sellerId` veya `gtin` ile dönmez; perakendeci başka perakendecinin müşteri fiyatını alamaz.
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
  insertConnection,
  insertRequest,
  newActiveBrand,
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

interface Fixture {
  readonly seller: Seller;
  readonly productId: string;
  readonly variantId: string;
  readonly caseId: string;
  readonly gtin: string;
  readonly brandId: string;
}

/** 12 haneye GS1 kontrol hanesi eklenmiş GTIN-13. */
function gtin13(base: string): string {
  let sum = 0;
  for (let index = 0; index < base.length; index += 1) {
    sum += Number(base.charAt(index)) * (index % 2 === 0 ? 1 : 3);
  }
  return `${base}${String((10 - (sum % 10)) % 10)}`;
}

async function errorCode(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

describe('F3.12a perakendeci ürün listesi kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let region: string;
  let cats: SeedCategories;
  let buyer: Buyer;
  let otherBuyer: Buyer;
  let branchId: string;
  let connected: Fixture;
  let stranger: Fixture;
  let ended: Fixture;
  let suspended: Fixture;
  let gtinSeq = 0;

  const as = <T>(businessId: string, fn: (tx: Tx) => Promise<T>) =>
    withTenantTx({ businessId, userId: null }, fn);

  async function headers(businessId: string, userId: string) {
    return { ...(await h.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function fixture(): Promise<Fixture> {
    const seller = await newSeller(region);
    const set = await headers(seller.businessId, seller.admin.userId);
    const list = await h
      .http()
      .post('/api/v1/price-lists')
      .set(set)
      .send({ name: 'Gizli liste', currency: 'AZN', vatIncluded: true, vatRate: '18' });
    expect(list.status, JSON.stringify(list.body)).toBe(201);
    gtinSeq += 1;
    const gtin = gtin13(`4006381${String(gtinSeq).padStart(5, '0')}`);
    const brandId = await newActiveBrand();
    const body = productBody(cats.child, { brandId });
    const variant = (body.variants as Record<string, unknown>[])[0];
    if (variant !== undefined) variant.gtin = gtin;
    const created = await h.http().post('/api/v1/products').set(set).send(body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { id: string; packaging: { id: string; level: string }[] }[];
    };
    const published = await h
      .http()
      .patch(`/api/v1/products/${product.id}`)
      .set(set)
      .send({ status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const caseId = product.variants[0]?.packaging.find((item) => item.level === 'case')?.id ?? '';
    const put = await h
      .http()
      .put(`/api/v1/price-lists/${(list.body as { id: string }).id}/items`)
      .set(set)
      .send({ items: [{ packagingId: caseId, unitPrice: '9.99' }] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    return {
      seller,
      productId: product.id,
      variantId: product.variants[0]?.id ?? '',
      caseId,
      gtin,
      brandId,
    };
  }

  async function browse(params: Record<string, string | string[]>) {
    const search = new URLSearchParams({ branchId });
    for (const [key, value] of Object.entries(params)) {
      for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
    }
    const res = await h
      .http()
      .get(`/api/v1/browse/products?${search.toString()}`)
      .set(await headers(buyer.businessId, buyer.admin.userId));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body as { items: { variantId: string; sellerId: string }[] }).items;
  }

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.12a izolasyon');
    cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [{ provide: REDIS_CLIENT, useValue: redis.client }],
    });
    h = new TestHttp(app);

    buyer = await newBuyer(region);
    otherBuyer = await newBuyer(region);
    branchId = randomUUID();
    await businessRows(
      buyer.businessId,
      `insert into branches (id, business_id, name, address_line) values ($1, $2, 'Merkez', 'Ünvan')`,
      [branchId, buyer.businessId],
    );
    const now = new Date();
    connected = await fixture();
    stranger = await fixture();
    ended = await fixture();
    suspended = await fixture();
    await activeConnection(connected.seller, buyer, now);
    await activeConnection(stranger.seller, otherBuyer, now);
    await activeConnection(connected.seller, otherBuyer, now);
    await activeConnection(suspended.seller, buyer, now);
    await platformRows(`update businesses set status = 'suspended' where id = $1`, [
      suspended.seller.businessId,
    ]);
    const requestId = await insertRequest({
      sellerId: ended.seller.businessId,
      buyerId: buyer.businessId,
      sentByUserId: ended.seller.admin.userId,
      status: 'accepted',
      createdAt: now,
      sellerLocalDate: now.toISOString().slice(0, 10),
    });
    await insertConnection({
      sellerId: ended.seller.businessId,
      buyerId: buyer.businessId,
      requestId,
      startedAt: now,
      cancelled: { at: now, by: 'seller' },
    });
    // Diğer perakendecinin bağlı toptancıdaki özel fiyatı.
    const customer = await h
      .http()
      .put('/api/v1/customer-prices')
      .set(await headers(connected.seller.businessId, connected.seller.admin.userId))
      .send({
        buyerId: otherBuyer.businessId,
        items: [{ packagingId: connected.caseId, unitPrice: '1.11' }],
      });
    expect(customer.status, JSON.stringify(customer.body)).toBe(200);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const hidden = () => [stranger, ended, suspended];

  it('F3.12a-ISO bağlantısız, bağlantısı bitmiş ve askıdaki toptancının ürünü hiçbir süzgeçle dönmez', async () => {
    const all = await browse({});
    expect(new Set(all.map((item) => item.sellerId))).toEqual(
      new Set([connected.seller.businessId]),
    );
    expect(all.map((item) => item.variantId)).toContain(connected.variantId);

    for (const other of hidden()) {
      expect(await browse({ sellerId: other.seller.businessId })).toEqual([]);
      expect(await browse({ gtin: other.gtin })).toEqual([]);
      expect(await browse({ brandId: other.brandId })).toEqual([]);
      expect(
        await browse({ sellerId: other.seller.businessId, categoryId: cats.root, inStock: 'true' }),
      ).toEqual([]);
    }
    expect((await browse({ gtin: connected.gtin })).map((item) => item.variantId)).toEqual([
      connected.variantId,
    ]);
  });

  it('F3.12b-ISO seçenekler yalnız kendi şubelerini ve aktif bağlantılı toptancıları döndürür', async () => {
    const res = await h
      .http()
      .get('/api/v1/browse/options')
      .set(await headers(buyer.businessId, buyer.admin.userId));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as { branches: { id: string }[]; sellers: { id: string }[] };
    expect(body.branches.map((branch) => branch.id)).toEqual([branchId]);
    expect(body.sellers.map((seller) => seller.id)).toEqual([connected.seller.businessId]);
    const other = await h
      .http()
      .get('/api/v1/browse/options')
      .set(await headers(otherBuyer.businessId, otherBuyer.admin.userId));
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    const otherBody = other.body as { branches: { id: string }[]; sellers: { id: string }[] };
    expect(otherBody.branches).toEqual([]);
    expect(new Set(otherBody.sellers.map((seller) => seller.id))).toEqual(
      new Set([connected.seller.businessId, stranger.seller.businessId]),
    );
  });

  it('F3.12a-ISO DEFINER fonksiyonları yalnız çağıranın bağlantılarını ve kendi müşteri fiyatını döndürür', async () => {
    const visible = await as(buyer.businessId, async (tx) =>
      tx.execute<{ seller_id: string }>(
        sql`select seller_id from buyer_visible_products(null, null, null, null, null, null, null, null, 101, null, null, null)`,
      ),
    );
    expect(new Set(visible.rows.map((row) => row.seller_id))).toEqual(
      new Set([connected.seller.businessId]),
    );
    const sellers = await as(buyer.businessId, async (tx) =>
      tx.execute<{ seller_id: string }>(sql`select seller_id from buyer_browse_sellers()`),
    );
    expect(sellers.rows.map((row) => row.seller_id)).toEqual([connected.seller.businessId]);

    const packagings = [connected.caseId, ...hidden().map((other) => other.caseId)];
    const array = sql`ARRAY[${sql.join(
      packagings.map((id) => sql`${id}::uuid`),
      sql`, `,
    )}]::uuid[]`;
    const prices = await as(buyer.businessId, async (tx) =>
      tx.execute<{ packaging_id: string; kind: string; unit_price: string }>(
        sql`select packaging_id, kind, unit_price from buyer_price_inputs(${array}, now())`,
      ),
    );
    // Yalnız bağlı toptancının liste fiyatı; diğer perakendecinin 1.11 özel fiyatı yok.
    expect(prices.rows).toEqual([
      { packaging_id: connected.caseId, kind: 'default', unit_price: '9.9900' },
    ]);
    const otherPrices = await as(otherBuyer.businessId, async (tx) =>
      tx.execute<{ packaging_id: string; kind: string }>(
        sql`select packaging_id, kind from buyer_price_inputs(${array}, now()) order by kind`,
      ),
    );
    expect(otherPrices.rows.map((row) => `${row.packaging_id}:${row.kind}`).sort()).toEqual(
      [
        `${connected.caseId}:customer`,
        `${connected.caseId}:default`,
        `${stranger.caseId}:default`,
      ].sort(),
    );
  });

  it('F3.12a-ISO perakendeci satıcı tablolarını doğrudan okuyamaz; satıcı/platform bağlamı fonksiyonları çağıramaz; iç yardımcı kapalı', async () => {
    for (const table of [
      'products',
      'product_variants',
      'product_packaging',
      'product_visibility',
      'product_images',
      'price_lists',
      'price_list_items',
      'customer_prices',
      'tier_prices',
      'stock',
      'warehouses',
    ]) {
      const rows = await as(buyer.businessId, async (tx) =>
        tx.execute(sql`select 1 from ${sql.identifier(table)} limit 1`),
      );
      expect(rows.rows, table).toEqual([]);
    }
    const call = sql`select * from buyer_visible_products(null, null, null, null, null, null, null, null, 10, null, null, null)`;
    expect(await errorCode(() => as(connected.seller.businessId, (tx) => tx.execute(call)))).toBe(
      '42501',
    );
    expect(
      await errorCode(() =>
        withPlatformTx({ userId: randomUUID() }, (tx) =>
          tx.execute(sql`select * from buyer_browse_sellers()`),
        ),
      ),
    ).toBe('42501');
    expect(
      await errorCode(() =>
        as(buyer.businessId, (tx) =>
          tx.execute(sql`select * from browse_visible_variants(${buyer.businessId}::uuid)`),
        ),
      ),
    ).toBe('42501');
    expect(
      await errorCode(() =>
        as(buyer.businessId, (tx) =>
          tx.execute(sql`select * from buyer_price_inputs(ARRAY[${connected.caseId}::uuid], null)`),
        ),
      ),
    ).toBe('22023');
  });
});
