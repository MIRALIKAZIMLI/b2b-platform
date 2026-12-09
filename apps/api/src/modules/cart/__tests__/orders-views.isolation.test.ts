// F4.6a-ISO sipariş listesi/detayının kiracı izolasyonu (R50, R53, test-strategy §3.2): başka
// toptancı ve başka perakendeci siparişi listede görmez, detayda `404` alır; `order_party_names`
// DEFINER'ı yalnız çağıranı ve ortak siparişli işletmeyi döner, bağlamsız ve platform çağrısını
// reddeder; `buyer_visible_products`'ın `p_purchased_branch` süzgeci başka perakendecinin
// siparişini saymaz.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OrderListView, SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  businessRows,
  CartWorld,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  seedCategories,
  type Seller,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-09T11:00:00Z');

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

async function asApp<T>(
  context: { businessId?: string; platform?: boolean },
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = await connectAsAppUser();
  try {
    await client.query('begin');
    if (context.businessId !== undefined) {
      await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
    }
    if (context.platform === true) {
      await client.query("select set_config('app.is_platform', 'true', true)");
    }
    return await work(client);
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

describe('F4.6a-ISO sipariş okuma kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;
  let who: Who;
  let stranger: Who;
  let otherSeller: Seller;
  let s: Awaited<ReturnType<CartWorld['connectedProduct']>>;
  let orderId: string;

  async function voen(target: Who) {
    await platformRows('update businesses set voen = $2 where id = $1', [
      target.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
  }

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.6a izolasyon');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    w = new CartWorld(new TestHttp(app), region, cats);
    who = await w.buyerWithBranch();
    stranger = await w.buyerWithBranch();
    await voen(who);
    await voen(stranger);
    s = await w.connectedProduct(who, { at: NOW, price: '10' });
    otherSeller = await newSeller(region);
    // Yabancı perakendeci aynı toptancıya bağlı ama bu siparişin tarafı değil.
    await activeConnection(s.seller, stranger.buyer, NOW);

    const put = await w.putItem(who, s.product.caseId, '2');
    expect(put.status).toBe(200);
    const sent = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    orderId = (sent.body as SubmitResultView).orders[0]?.id ?? '';
    const approved = await (
      await w.seller$(s.seller)
    )
      .post(`/api/v1/orders/${orderId}/approve`, {})
      .set('Idempotency-Key', randomUUID());
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  it('F4.6a-ISO başka toptancı ve başka perakendeci siparişi listede görmez, detayda 404 alır', async () => {
    for (const [businessId, userId] of [
      [otherSeller.businessId, otherSeller.admin.userId],
      [stranger.buyer.businessId, stranger.buyer.admin.userId],
    ] as const) {
      const api = await w.as(businessId, userId);
      const listed = await api.get('/api/v1/orders');
      expect(listed.status, JSON.stringify(listed.body)).toBe(200);
      expect((listed.body as OrderListView).items.map((item) => item.id)).not.toContain(orderId);
      expect((await api.get(`/api/v1/orders/${orderId}`)).status).toBe(404);
    }
    // Karşı tarafı süzmek de başka işletmenin siparişini açmaz.
    const probe = await (
      await w.as(stranger.buyer.businessId, stranger.buyer.admin.userId)
    ).get(`/api/v1/orders?counterpartyId=${s.seller.businessId}`);
    expect((probe.body as OrderListView).items).toEqual([]);
  });

  it('F4.6a-ISO order_party_names yalnız çağıranı ve ortak siparişli işletmeyi döner', async () => {
    const asked = [who.buyer.businessId, s.seller.businessId, stranger.buyer.businessId];
    const names = async (businessId: string) =>
      await asApp({ businessId }, async (client) =>
        (
          await client.query<{ id: string }>('select id from order_party_names($1::uuid[])', [
            asked,
          ])
        ).rows
          .map((row) => row.id)
          .sort(),
      );
    expect(await names(who.buyer.businessId)).toEqual(
      [who.buyer.businessId, s.seller.businessId].sort(),
    );
    expect(await names(s.seller.businessId)).toEqual(
      [who.buyer.businessId, s.seller.businessId].sort(),
    );
    // Bağlantısı var ama ortak siparişi yok: yalnız kendisi.
    expect(await names(stranger.buyer.businessId)).toEqual([stranger.buyer.businessId]);
    expect(await names(otherSeller.businessId)).toEqual([]);

    await expect(
      asApp({}, async (client) => await client.query('select * from order_party_names(null)')),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      asApp(
        { businessId: who.buyer.businessId, platform: true },
        async (client) => await client.query('select * from order_party_names(null)'),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    const tooMany = Array.from({ length: 101 }, () => randomUUID());
    await expect(
      asApp(
        { businessId: who.buyer.businessId },
        async (client) =>
          await client.query('select * from order_party_names($1::uuid[])', [tooMany]),
      ),
    ).rejects.toMatchObject({ code: '22023' });
  });

  it('F4.6a-ISO purchasedBefore başka perakendecinin siparişini saymaz', async () => {
    // Yabancı perakendecinin şubesine, bu perakendecinin şube kimliğiyle sorgu: kendi siparişi yok.
    const rows = await businessRows<{ variant_id: string }>(
      stranger.buyer.businessId,
      `select variant_id from buyer_visible_products(null, null, null, null, null, null, null, null,
         101, null, null, $1::uuid)`,
      [who.branchId],
    );
    expect(rows).toEqual([]);
    const own = await businessRows<{ variant_id: string }>(
      who.buyer.businessId,
      `select variant_id from buyer_visible_products(null, null, null, null, null, null, null, null,
         101, null, null, $1::uuid)`,
      [who.branchId],
    );
    expect(own.map((row) => row.variant_id)).toEqual([s.product.variantId]);
  });
});
