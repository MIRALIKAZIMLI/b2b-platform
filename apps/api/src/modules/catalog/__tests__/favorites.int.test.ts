// F3.14 favoriler (US-045 AC2; kart F3.14; kullanıcı kararları S1 = A, S2 = A). Gerçek PostgreSQL;
// uygulama bağlantısı RLS'e tabi app_user. Paylaşılan veritabanında her test kendi toptancısını
// `sellerId` süzgeciyle ayırır. Kiracı izolasyonu favorites.isolation dosyasında.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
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

const NOW = new Date('2026-11-10T08:00:00Z');

interface BrowseItem {
  productId: string;
  variantId: string;
  isFavorite: boolean;
}

interface BrowsePage {
  items: BrowseItem[];
  nextCursor: string | null;
}

interface Who {
  readonly buyer: Buyer;
  readonly branchId: string;
}

describe('F3.14 favoriler (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let region: string;
  let cats: SeedCategories;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.14 favoriler');
    cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    h = new TestHttp(app);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function headers(businessId: string, userId: string) {
    return { ...(await h.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function sellerCall(seller: Seller) {
    const set = await headers(seller.businessId, seller.admin.userId);
    return {
      post: (url: string, body: object) =>
        h.http().post(url).set(set).set('Idempotency-Key', randomUUID()).send(body),
      patch: (url: string, body: object) => h.http().patch(url).set(set).send(body),
      put: (url: string, body: object) => h.http().put(url).set(set).send(body),
    };
  }

  async function buyerWithBranch(): Promise<Who> {
    const buyer = await newBuyer(region);
    const branchId = randomUUID();
    await businessRows(
      buyer.businessId,
      `insert into branches (id, business_id, name, address_line, status)
       values ($1, $2, $3, 'Ünvan', 'active')`,
      [branchId, buyer.businessId, `Şube ${branchId.slice(0, 6)}`],
    );
    return { buyer, branchId };
  }

  /** Yayınlanmış ürün + varsayılan listede koli fiyatı. */
  async function publish(seller: Seller, listId: string, overrides: Record<string, unknown> = {}) {
    const api = await sellerCall(seller);
    const created = await api.post('/api/v1/products', productBody(cats.child, overrides));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { id: string; packaging: { id: string; level: string }[] }[];
    };
    const published = await api.patch(`/api/v1/products/${product.id}`, { status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const caseId = product.variants[0]?.packaging.find((item) => item.level === 'case')?.id;
    if (caseId === undefined) throw new Error('ambalaj yok');
    const price = await api.put(`/api/v1/price-lists/${listId}/items`, {
      items: [{ packagingId: caseId, unitPrice: '10' }],
    });
    expect(price.status, JSON.stringify(price.body)).toBe(200);
    return product.id;
  }

  async function sellerWithProducts(count: number) {
    const seller = await newSeller(region);
    const api = await sellerCall(seller);
    const list = await api.post('/api/v1/price-lists', {
      name: 'Əsas',
      currency: 'AZN',
      vatIncluded: true,
      vatRate: '18',
    });
    expect(list.status, JSON.stringify(list.body)).toBe(201);
    const listId = (list.body as { id: string }).id;
    const products: string[] = [];
    for (let index = 0; index < count; index += 1) products.push(await publish(seller, listId));
    return { seller, listId, products };
  }

  async function favorite(
    method: 'put' | 'delete',
    who: Who,
    productId: string,
    userId = who.buyer.admin.userId,
  ) {
    return await h
      .http()
      [method](`/api/v1/favorites/${productId}`)
      .set(await headers(who.buyer.businessId, userId));
  }

  async function page(
    who: Who,
    params: Record<string, string>,
    userId = who.buyer.admin.userId,
  ): Promise<BrowsePage> {
    const search = new URLSearchParams({ branchId: who.branchId, ...params });
    const res = await h
      .http()
      .get(`/api/v1/browse/products?${search.toString()}`)
      .set(await headers(who.buyer.businessId, userId));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as BrowsePage;
  }

  const productIds = (result: BrowsePage) => result.items.map((item) => item.productId).sort();

  it('F3.14-AC1 favoriye eklenen ürün "Favorilerim" süzgecinde görünür, çıkarılan görünmez; isFavorite doğru', async () => {
    const { seller, products } = await sellerWithProducts(2);
    const [liked, other] = products as [string, string];
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const own = { sellerId: seller.businessId };

    expect((await page(who, { ...own, favorites: 'true' })).items).toEqual([]);
    expect((await favorite('put', who, liked)).status).toBe(204);

    const favorites = await page(who, { ...own, favorites: 'true' });
    expect(productIds(favorites)).toEqual([liked]);
    expect(favorites.items[0]?.isFavorite).toBe(true);
    const all = await page(who, own);
    expect(
      Object.fromEntries(all.items.map((item) => [item.productId, item.isFavorite])),
    ).toEqual({ [liked]: true, [other]: false });

    expect((await favorite('delete', who, liked)).status).toBe(204);
    expect((await page(who, { ...own, favorites: 'true' })).items).toEqual([]);
    expect((await page(who, own)).items.every((item) => !item.isFavorite)).toBe(true);
  });

  it('F3.14-AC2 PUT ve DELETE tekrarında 204; görünmeyen, olmayan ürün 404; geçersiz kimlik 422', async () => {
    const { seller, products } = await sellerWithProducts(1);
    const [productId] = products as [string];
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);

    expect((await favorite('put', who, productId)).status).toBe(204);
    expect((await favorite('put', who, productId)).status).toBe(204);
    const rows = await platformRows<{ n: number }>(
      'select count(*)::int as n from favorites where buyer_id = $1',
      [who.buyer.businessId],
    );
    expect(rows[0]?.n).toBe(1);
    expect((await favorite('delete', who, productId)).status).toBe(204);
    expect((await favorite('delete', who, productId)).status).toBe(204);

    // Taslak ürün (yayında değil) ve olmayan ürün aynı 404.
    const draft = await (
      await sellerCall(seller)
    ).post('/api/v1/products', productBody(cats.child));
    expect(draft.status).toBe(201);
    const missing = await favorite('put', who, randomUUID());
    const hidden = await favorite('put', who, (draft.body as { id: string }).id);
    expect(missing.status).toBe(404);
    expect(hidden.status).toBe(404);
    const { code, message } = missing.body as { code: string; message: string };
    expect(hidden.body).toMatchObject({ code, message });
    expect((await favorite('put', who, 'not-a-uuid')).status).toBe(422);
  });

  it('F3.14-AC3 favori kullanıcıya özeldir: aynı işletmenin başka üyesi görmez', async () => {
    const { seller, products } = await sellerWithProducts(1);
    const [productId] = products as [string];
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const purchaser = await addMember(who.buyer.businessId, 'buyer_purchaser');
    await platformRows('update memberships set branch_id = $2 where id = $1', [
      purchaser.membershipId,
      who.branchId,
    ]);

    expect((await favorite('put', who, productId)).status).toBe(204);
    const own = { sellerId: seller.businessId };
    expect(
      (await page(who, { ...own, favorites: 'true' }, purchaser.userId)).items,
    ).toEqual([]);
    expect((await page(who, own, purchaser.userId)).items[0]?.isFavorite).toBe(false);
    // Üyenin çıkarması yöneticinin favorisini silmez.
    expect((await favorite('delete', who, productId, purchaser.userId)).status).toBe(204);
    expect(productIds(await page(who, { ...own, favorites: 'true' }))).toEqual([productId]);
  });

  it('F3.14-AC4 süzgeç diğer süzgeçlerle birlikte çalışır (toptancı, stokta, yeni)', async () => {
    const first = await sellerWithProducts(1);
    const second = await sellerWithProducts(1);
    const who = await buyerWithBranch();
    await activeConnection(first.seller, who.buyer, NOW);
    await activeConnection(second.seller, who.buyer, NOW);
    const [a] = first.products as [string];
    const [b] = second.products as [string];
    expect((await favorite('put', who, a)).status).toBe(204);
    expect((await favorite('put', who, b)).status).toBe(204);

    const both = { sellerId: [first.seller.businessId, second.seller.businessId] };
    const search = new URLSearchParams({ branchId: who.branchId, favorites: 'true' });
    for (const id of both.sellerId) search.append('sellerId', id);
    const res = await h
      .http()
      .get(`/api/v1/browse/products?${search.toString()}`)
      .set(await headers(who.buyer.businessId, who.buyer.admin.userId));
    expect(res.status).toBe(200);
    expect(productIds(res.body as BrowsePage)).toEqual([a, b].sort());
    expect(
      productIds(await page(who, { sellerId: second.seller.businessId, favorites: 'true' })),
    ).toEqual([b]);
    expect(
      productIds(
        await page(who, {
          sellerId: first.seller.businessId,
          favorites: 'true',
          inStock: 'true',
          isNew: 'true',
        }),
      ),
    ).toEqual([a]);
  });

  it('F3.14-AC1 S1 = A: bağlantı bitince favori görünmez, kayıt kalır; ürün pasifleşince de görünmez', async () => {
    const { seller, products } = await sellerWithProducts(2);
    const [kept, paused] = products as [string, string];
    const who = await buyerWithBranch();
    const connectionId = await activeConnection(seller, who.buyer, NOW);
    expect((await favorite('put', who, kept)).status).toBe(204);
    expect((await favorite('put', who, paused)).status).toBe(204);
    const own = { sellerId: seller.businessId, favorites: 'true' };

    const archived = await (
      await sellerCall(seller)
    ).patch(`/api/v1/products/${paused}`, { status: 'archived' });
    expect(archived.status, JSON.stringify(archived.body)).toBe(200);
    expect(productIds(await page(who, own))).toEqual([kept]);

    await businessRows(
      seller.businessId,
      `update connections set status = 'cancelled', ended_at = now(), ended_by_side = 'seller',
              end_reason = 'other', ended_by_user_id = $2
        where id = $1`,
      [connectionId, seller.admin.userId],
    );
    expect((await page(who, own)).items).toEqual([]);
    // Görünmeyen ürün yeniden eklenemez (404); eski kayıt silinmez (S1 = A).
    expect((await favorite('put', who, kept)).status).toBe(404);
    const rows = await platformRows<{ product_id: string }>(
      'select product_id from favorites where buyer_id = $1 order by product_id',
      [who.buyer.businessId],
    );
    expect(rows.map((row) => row.product_id)).toEqual([kept, paused].sort());
  });

  it('F3.14-ARC perakendeci arşivlenince favorileri silinir (R40)', async () => {
    const { seller, products } = await sellerWithProducts(1);
    const [productId] = products as [string];
    const who = await buyerWithBranch();
    const keep = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    await activeConnection(seller, keep.buyer, NOW);
    expect((await favorite('put', who, productId)).status).toBe(204);
    expect((await favorite('put', keep, productId)).status).toBe(204);

    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      who.buyer.businessId,
    ]);
    const rows = await platformRows<{ buyer_id: string }>(
      'select buyer_id from favorites where product_id = $1',
      [productId],
    );
    expect(rows.map((row) => row.buyer_id)).toEqual([keep.buyer.businessId]);
  });
});
