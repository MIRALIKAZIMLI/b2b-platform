// F3.12a2 ürün araması kiracı izolasyonu (R26, R27, R30; kart F3.12a2-ISO, -DOC, -503). İndeks
// yerine sahte indeks: "bozuk/bayat" indeksin döndürdüğü her aday kimlik veritabanında yeniden
// süzülmeli. Bağlantısız, bağlantısı bitmiş, askıdaki toptancının ve arşivlenmiş ürünün varyantı
// indeks döndürse bile listede görünmez; satıcı kümesi indekse sunucuda verilir.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { pgErrorCode } from '../../../../test/isolation';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { type Tx, withPlatformTx, withSystemTx, withTenantTx } from '../../../core/db';
import {
  type ProductSearchHits,
  ProductSearchIndex,
  type ProductSearchQuery,
} from '../../../core/ports/product-search-index';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { ProductSearchRepository } from '../search/product-search.repository';
import {
  activeConnection,
  businessRows,
  type Buyer,
  insertConnection,
  insertRequest,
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

/** Sahte indeks: verilen kimlikleri (süzgeçsiz) döndürür, çağrıları kaydeder. */
class SpyIndex extends ProductSearchIndex {
  ids: string[] = [];
  fail = false;
  readonly calls: ProductSearchQuery[] = [];

  search(query: ProductSearchQuery): Promise<ProductSearchHits> {
    this.calls.push(query);
    if (this.fail) return Promise.reject(new Error('meili kapalı'));
    const ids = this.ids.slice(query.offset, query.offset + query.limit);
    return Promise.resolve({ ids, hasMore: query.offset + query.limit < this.ids.length });
  }

  upsert(): Promise<void> {
    return Promise.resolve();
  }

  remove(): Promise<void> {
    return Promise.resolve();
  }

  rebuild(): Promise<void> {
    return Promise.resolve();
  }
}

interface Fixture {
  readonly seller: Seller;
  readonly productId: string;
  readonly variantId: string;
  readonly caseId: string;
}

async function errorCode(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

describe('F3.12a2 ürün araması kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let region: string;
  let cats: SeedCategories;
  let buyer: Buyer;
  let otherBuyer: Buyer;
  let branchId: string;
  let connected: Fixture;
  let archived: Fixture;
  let stranger: Fixture;
  let ended: Fixture;
  let suspended: Fixture;
  const index = new SpyIndex();

  const as = <T>(businessId: string, fn: (tx: Tx) => Promise<T>) =>
    withTenantTx({ businessId, userId: null }, fn);

  async function headers(businessId: string, userId: string) {
    return { ...(await h.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function publish(seller: Seller, listId: string, price: string): Promise<Fixture> {
    const set = await headers(seller.businessId, seller.admin.userId);
    const created = await h.http().post('/api/v1/products').set(set).send(productBody(cats.child));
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
      .put(`/api/v1/price-lists/${listId}/items`)
      .set(set)
      .send({ items: [{ packagingId: caseId, unitPrice: price }] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    return { seller, productId: product.id, variantId: product.variants[0]?.id ?? '', caseId };
  }

  async function fixture(seller?: Seller): Promise<Fixture> {
    const owner = seller ?? (await newSeller(region));
    const list = await h
      .http()
      .post('/api/v1/price-lists')
      .set(await headers(owner.businessId, owner.admin.userId))
      .send({ name: 'Liste', currency: 'AZN', vatIncluded: true, vatRate: '18' });
    expect(list.status, JSON.stringify(list.body)).toBe(201);
    return await publish(owner, (list.body as { id: string }).id, '9.99');
  }

  async function browse(params: Record<string, string>) {
    const search = new URLSearchParams({ branchId, ...params });
    return await h
      .http()
      .get(`/api/v1/browse/products?${search.toString()}`)
      .set(await headers(buyer.businessId, buyer.admin.userId));
  }

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.12a2 izolasyon');
    cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: ProductSearchIndex, useValue: index },
      ],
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
    archived = await fixture(connected.seller);
    stranger = await fixture();
    ended = await fixture();
    suspended = await fixture();
    await activeConnection(connected.seller, buyer, now);
    await activeConnection(connected.seller, otherBuyer, now);
    await activeConnection(stranger.seller, otherBuyer, now);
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
    const archive = await h
      .http()
      .patch(`/api/v1/products/${archived.productId}`)
      .set(await headers(connected.seller.businessId, connected.seller.admin.userId))
      .send({ status: 'archived' });
    expect(archive.status, JSON.stringify(archive.body)).toBe(200);
    // Diğer perakendecinin bağlı toptancıdaki özel fiyatı (R30).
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

  it('F3.12a2-ISO indeks yalnız aday: bayat/yabancı kimlikler veritabanında düşer; satıcı kümesi sunucuda', async () => {
    index.calls.length = 0;
    index.ids = [stranger, ended, suspended, archived, connected].map((item) => item.variantId);
    const res = await browse({ q: 'şampun' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const items = (res.body as { items: { variantId: string; price: unknown }[] }).items;
    expect(items.map((item) => item.variantId)).toEqual([connected.variantId]);
    // R30: diğer perakendecinin 1.11 özel fiyatı gelmez.
    expect(items[0]?.price).toMatchObject({
      source: 'default_list',
      finalUnitPrice: { amount: '9.9900', currency: 'AZN' },
    });
    // R27: indekse yalnız aktif bağlantılı satıcı gider.
    expect(index.calls.map((call) => call.sellerIds)).toEqual([[connected.seller.businessId]]);
  });

  it('F3.12a2-ISO bağlı olmayan toptancıyla daraltılan arama indekse gitmez, boş döner', async () => {
    index.calls.length = 0;
    index.ids = [stranger.variantId];
    for (const other of [stranger, ended, suspended]) {
      const res = await browse({ q: 'şampun', sellerId: other.seller.businessId });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    }
    expect(index.calls).toEqual([]);
  });

  it('F3.12a2-ISO 50den fazla bağlı toptancı: arama 500 vermez, indekse tam küme gider (Müfettiş #97 B1)', async () => {
    const many = await newBuyer(region);
    const manyBranch = randomUUID();
    await businessRows(
      many.businessId,
      `insert into branches (id, business_id, name, address_line) values ($1, $2, 'Merkez', 'Ünvan')`,
      [manyBranch, many.businessId],
    );
    const now = new Date();
    await activeConnection(connected.seller, many, now);
    for (let index = 0; index < 50; index += 1) {
      await activeConnection(await newSeller(region), many, now);
    }
    index.calls.length = 0;
    index.ids = [connected.variantId];
    const res = await h
      .http()
      .get(`/api/v1/browse/products?branchId=${manyBranch}&q=${encodeURIComponent('şampun')}`)
      .set(await headers(many.businessId, many.admin.userId));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { items: { variantId: string }[] }).items.map((i) => i.variantId)).toEqual([
      connected.variantId,
    ]);
    expect(index.calls[0]?.sellerIds).toHaveLength(51);
  }, 60_000);

  it('F3.12a2-ISO katlanınca boş kalan sorgu (yalnız ь/ъ) boş sonuç verir, indekse gitmez (N1)', async () => {
    index.calls.length = 0;
    index.ids = [connected.variantId];
    const res = await browse({ q: 'ьъ' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
    expect(index.calls).toEqual([]);
  });

  it('F3.12a2-503 indeks erişilemezse SEARCH_UNAVAILABLE; aramasız liste çalışır', async () => {
    index.fail = true;
    try {
      const res = await browse({ q: 'şampun' });
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ code: 'SEARCH_UNAVAILABLE' });
      const plain = await browse({});
      expect(plain.status).toBe(200);
    } finally {
      index.fail = false;
    }
  });

  it('F3.12a2-DOC indeks belgesi fonksiyonları yalnız bağlamsız sistem işleminde; kolonlar sabit', async () => {
    const repository = new ProductSearchRepository();
    const rows = await withSystemTx((tx) =>
      repository.documentsTx(tx, [connected.productId, archived.productId]),
    );
    expect(rows.map((row) => [row.variantId, row.indexable])).toEqual(
      expect.arrayContaining([
        [connected.variantId, true],
        [archived.variantId, false],
      ]),
    );
    const columns = await withSystemTx((tx) =>
      tx.execute<{ column_name: string }>(
        sql`select unnest(proargnames[2:]) as column_name from pg_proc
             where proname = 'product_search_documents'`,
      ),
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'variant_id',
      'product_id',
      'seller_id',
      'indexable',
      'name',
      'brand_id',
      'brand_name',
      'variant_sku',
      'attributes',
      'category_path',
    ]);
    const page = await withSystemTx((tx) => repository.pageTx(tx, null, 1000));
    expect(page).toContain(connected.productId);
    expect(page).not.toContain(archived.productId);

    const docs = sql`select * from product_search_documents(ARRAY[${connected.productId}::uuid])`;
    const pageCall = sql`select * from product_search_page(null, 10)`;
    for (const businessId of [buyer.businessId, connected.seller.businessId]) {
      expect(await errorCode(() => as(businessId, (tx) => tx.execute(docs)))).toBe('42501');
      expect(await errorCode(() => as(businessId, (tx) => tx.execute(pageCall)))).toBe('42501');
    }
    const platform = await withPlatformTx({ userId: randomUUID() }, (tx) => tx.execute(pageCall));
    expect(platform.rows.length).toBeGreaterThan(0);
  });
});
