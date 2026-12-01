// F3.12a2 ürün araması (US-032 AC3; kart F3.12a2-AC3, -IDX, -PAGE). Gerçek PostgreSQL ve gerçek
// Meilisearch (CI `integration` işinde servis container'ı, MEILI_URL; yerelde yoksa atlanır).
// İndeks rastgele önekle açılır; outbox dağıtıcısı testte çalışmadığı için belge tüketicinin
// kullandığı `ProductSearchIndexer.refresh` ile yazılır (olayın yazıldığı ayrıca doğrulanır).
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Meilisearch } from 'meilisearch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { SystemClock } from '../../../core/clock';
import { ProductSearchIndex } from '../../../core/ports/product-search-index';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { MeiliProductSearchIndex } from '../../../infrastructure/search';
import {
  ProductSearchIndexer,
  ProductSearchRebuildTracker,
} from '../search/product-search-indexer';
import { ProductSearchRepository } from '../search/product-search.repository';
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
  seedCategories,
  type Seller,
  sku,
  TestHttp,
} from './product-fixtures';

const url = process.env.MEILI_URL;
const runs = url !== undefined || process.env.CI === 'true';

interface Page {
  items: { variantId: string; name: string; sku: string }[];
  nextCursor: string | null;
}

describe.runIf(runs)('F3.12a2 ürün araması (Meilisearch)', () => {
  const host = url ?? 'http://127.0.0.1:7700';
  const apiKey = process.env.MEILI_MASTER_KEY;
  const prefix = `t${randomUUID().slice(0, 8)}_`;
  const index = new MeiliProductSearchIndex(
    { url: host, indexPrefix: prefix, ...(apiKey === undefined ? {} : { apiKey }) },
    new SystemClock(),
  );
  const client = new Meilisearch({ host, ...(apiKey === undefined ? {} : { apiKey }) });
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let indexer: ProductSearchIndexer;
  let region: string;
  let cats: SeedCategories;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.12a2 arama');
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
    indexer = new ProductSearchIndexer(
      index,
      new ProductSearchRepository(),
      new ProductSearchRebuildTracker(redis.client),
    );
  });

  afterAll(async () => {
    const { results } = await client.getRawIndexes({ limit: 1000 });
    for (const raw of results.filter((r) => r.uid.startsWith(prefix))) {
      await client.deleteIndex(raw.uid).waitTask();
    }
    await redis.cleanup();
    await app.close();
  });

  async function headers(businessId: string, userId: string) {
    return { ...(await h.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function newList(seller: Seller): Promise<string> {
    const res = await h
      .http()
      .post('/api/v1/price-lists')
      .set(await headers(seller.businessId, seller.admin.userId))
      .send({ name: 'Əsas', currency: 'AZN', vatIncluded: true, vatRate: '18' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  }

  /** Ürün açılır, yayınlanır, koli fiyatı yazılır, indekslenir. */
  async function publish(
    seller: Seller,
    listId: string,
    overrides: Record<string, unknown>,
    price = '5',
  ): Promise<{ productId: string; variantId: string; variantSku: string }> {
    const set = await headers(seller.businessId, seller.admin.userId);
    const body = productBody(cats.child, overrides);
    const created = await h.http().post('/api/v1/products').set(set).send(body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { id: string; sku: string; packaging: { id: string; level: string }[] }[];
    };
    const published = await h
      .http()
      .patch(`/api/v1/products/${product.id}`)
      .set(set)
      .send({ status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const variant = product.variants[0];
    const caseId = variant?.packaging.find((item) => item.level === 'case')?.id ?? '';
    const put = await h
      .http()
      .put(`/api/v1/price-lists/${listId}/items`)
      .set(set)
      .send({ items: [{ packagingId: caseId, unitPrice: price }] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    await indexer.refresh([product.id]);
    return { productId: product.id, variantId: variant?.id ?? '', variantSku: variant?.sku ?? '' };
  }

  async function connectedBuyer(seller: Seller): Promise<{ buyer: Buyer; branchId: string }> {
    const buyer = await newBuyer(region);
    const branchId = randomUUID();
    await businessRows(
      buyer.businessId,
      `insert into branches (id, business_id, name, address_line) values ($1, $2, 'Merkez', 'Ünvan')`,
      [branchId, buyer.businessId],
    );
    await activeConnection(seller, buyer, new Date());
    return { buyer, branchId };
  }

  async function browse(who: { buyer: Buyer; branchId: string }, params: Record<string, string>) {
    const search = new URLSearchParams({ branchId: who.branchId, ...params });
    return await h
      .http()
      .get(`/api/v1/browse/products?${search.toString()}`)
      .set(await headers(who.buyer.businessId, who.buyer.admin.userId));
  }

  async function page(who: { buyer: Buyer; branchId: string }, params: Record<string, string>) {
    const res = await browse(who, params);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as Page;
  }

  const found = async (who: { buyer: Buyer; branchId: string }, q: string) =>
    (await page(who, { q })).items.map((item) => item.variantId).sort();

  it('F3.12a2-AC3 Kiril/Latin ve az/ru adla aynı ürün bulunur; marka, SKU ve özellik değeriyle de', async () => {
    const seller = await newSeller(region);
    const list = await newList(seller);
    const shampoo = await publish(seller, list, {
      name: { az: 'Şampun 400 ml', ru: 'Шампунь 400 мл', tr: 'Şampuan 400 ml' },
    });
    const gel = await publish(seller, list, {
      name: { az: 'Duş geli', ru: 'Гель для душа' },
      variants: [
        {
          sku: sku('V'),
          attributes: { aroma: 'Lavanda' },
          packaging: [
            { level: 'unit', unitCode: 'H87', baseQty: '1' },
            { level: 'case', unitCode: 'XCT', baseQty: '12', isSalesUnit: true },
          ],
        },
      ],
    });
    const who = await connectedBuyer(seller);

    for (const q of ['шампунь', 'Шампунь', 'şampun', 'ŞAMPUN', 'şampuan']) {
      expect(await found(who, q), q).toEqual([shampoo.variantId]);
    }
    for (const q of ['гель', 'geli', 'душа', 'duşa']) {
      expect(await found(who, q), q).toEqual([gel.variantId]);
    }
    expect(await found(who, 'lavanda')).toEqual([gel.variantId]);
    expect(await found(who, shampoo.variantSku)).toEqual([shampoo.variantId]);

    // Yanıt yine veritabanından: ad isteğin dilinde.
    const ru = await h
      .http()
      .get(`/api/v1/browse/products?branchId=${who.branchId}&q=${encodeURIComponent('şampun')}`)
      .set({
        ...(await headers(who.buyer.businessId, who.buyer.admin.userId)),
        'Accept-Language': 'ru',
      });
    expect((ru.body as Page).items[0]?.name).toBe('Шампунь 400 мл');

    // Kısa sorgu 422; yalnız boşluk = arama yok.
    const short = await browse(who, { q: ' ş ' });
    expect(short.status).toBe(422);
    expect(short.body).toMatchObject({ details: { q: ['too_short'] } });
    expect((await page(who, { q: '   ' })).items.length).toBe(2);
  });

  it('F3.12a2-IDX yayın/arşiv outbox olayı yazar; arşivlenen ürün indeksten silinir; rebuild geri kurar', async () => {
    const seller = await newSeller(region);
    const list = await newList(seller);
    const name = `Krem${randomUUID().slice(0, 6)}`;
    const item = await publish(seller, list, { name: { az: name } });
    const events = await platformRows<{ count: string }>(
      `select count(*)::text as count from outbox_events
        where type = 'product.search_changed' and aggregate_id = $1`,
      [item.productId],
    );
    expect(Number(events[0]?.count)).toBeGreaterThanOrEqual(1);
    const who = await connectedBuyer(seller);
    expect(await found(who, name)).toEqual([item.variantId]);

    const archived = await h
      .http()
      .patch(`/api/v1/products/${item.productId}`)
      .set(await headers(seller.businessId, seller.admin.userId))
      .send({ status: 'archived' });
    expect(archived.status, JSON.stringify(archived.body)).toBe(200);
    await indexer.refresh([item.productId]);
    const direct = await index.search({
      q: name,
      sellerIds: [seller.businessId],
      brandId: undefined,
      categoryId: undefined,
      offset: 0,
      limit: 10,
    });
    expect(direct.ids).toEqual([]);

    // Geri al + yayınla: tam yeniden kurma belgeyi açar (olay işlenmeden).
    const set = await headers(seller.businessId, seller.admin.userId);
    expect(
      (
        await h
          .http()
          .patch(`/api/v1/products/${item.productId}`)
          .set(set)
          .send({ status: 'draft' })
      ).status,
    ).toBe(200);
    expect(
      (
        await h
          .http()
          .patch(`/api/v1/products/${item.productId}`)
          .set(set)
          .send({ status: 'active' })
      ).status,
    ).toBe(200);
    const rebuilt = await indexer.rebuild(500);
    expect(rebuilt.indexed).toBeGreaterThanOrEqual(1);
    expect(await found(who, name)).toEqual([item.variantId]);
  });

  it('F3.12a2-PAGE imleç devamı; başka q ile imleç 422; fiyat süzgecinde kısa sayfa + nextCursor', async () => {
    const seller = await newSeller(region);
    const list = await newList(seller);
    const word = `Sabun${randomUUID().slice(0, 6)}`;
    const made = [];
    for (const suffix of ['A', 'B', 'C', 'D']) {
      made.push(await publish(seller, list, { name: { az: `${word} ${suffix}` } }, '5'));
    }
    const who = await connectedBuyer(seller);

    const first = await page(who, { q: word, limit: '3' });
    expect(first.items).toHaveLength(3);
    expect(first.nextCursor).not.toBeNull();
    const second = await page(who, { q: word, limit: '3', cursor: first.nextCursor ?? '' });
    expect(second.nextCursor).toBeNull();
    const all = [...first.items, ...second.items].map((item) => item.variantId).sort();
    expect(all).toEqual(made.map((item) => item.variantId).sort());

    const wrong = await browse(who, { q: 'başqa', cursor: first.nextCursor ?? '' });
    expect(wrong.status).toBe(422);
    const timeCursor = await browse(who, { cursor: first.nextCursor ?? '' });
    expect(timeCursor.status).toBe(422);

    // Hiçbiri 10'dan pahalı değil: 3 parti (limit 1) okunur, sayfa boş ama devam imleci var.
    const short = await page(who, { q: word, limit: '1', priceMin: '10' });
    expect(short.items).toEqual([]);
    expect(short.nextCursor).not.toBeNull();
    const rest = await page(who, {
      q: word,
      limit: '1',
      priceMin: '10',
      cursor: short.nextCursor ?? '',
    });
    expect(rest).toEqual({ items: [], nextCursor: null });
  });
});
