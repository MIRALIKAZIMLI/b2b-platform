// F4.3a-ISO sipariş tablolarının kiracı izolasyonu (R44, R50; test-strategy §3.2): toptancı ve
// perakendeci yalnız kendi siparişini okur; siparişi yalnız alıcı ekler (toptancı ve platform
// ekleyemez); app_user siparişi güncelleyemez, durum geçmişini değiştiremez/silemez; numara sayacı
// perakendeciye kapalı; DEFINER fonksiyonları yalnız çağıranın kendi çiftinde çalışır; şube kapsamlı
// üye başka şubenin sepetini gönderemez (404); toptancı bağlamı 403.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  businessRows,
  CartWorld,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-04T08:00:00Z');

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

describe('F4.3a-ISO sipariş kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;
  let who: Who;
  let seller: Awaited<ReturnType<CartWorld['connectedProduct']>>;
  let orderId: string;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.3a izolasyon');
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
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'none', approval_threshold = null where id = $1`,
      [who.branchId],
    );
    seller = await w.connectedProduct(who, { at: NOW, price: '10' });
    const put = await w.putItem(who, seller.product.caseId, '2');
    expect(put.status).toBe(200);
    const api = await w.as(who.buyer.businessId, who.buyer.admin.userId);
    const res = await api.post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = (res.body as SubmitResultView).orders[0]?.id;
    if (id === undefined) throw new Error('sipariş oluşmadı');
    orderId = id;
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const COUNTS = `select (select count(*) from orders where id = $1)::text as orders,
                         (select count(*) from order_items where order_id = $1)::text as items,
                         (select count(*) from order_status_history where order_id = $1)::text as history`;

  it('F4.3a-ISO toptancı ve perakendeci kendi siparişini okur; başka toptancı ve perakendeci okumaz', async () => {
    const stranger = await newSeller(w.region);
    const other = await w.buyerWithBranch();
    for (const [businessId, expected] of [
      [who.buyer.businessId, '1'],
      [seller.seller.businessId, '1'],
      [stranger.businessId, '0'],
      [other.buyer.businessId, '0'],
    ] as const) {
      const rows = await asApp({ businessId }, (c) => c.query(COUNTS, [orderId]));
      expect(rows.rows[0], businessId).toEqual({
        orders: expected,
        items: expected,
        history: expected,
      });
    }
  });

  it('F4.3a-ISO toptancı ve platform sipariş ekleyemez; perakendeci başkası adına ekleyemez', async () => {
    const insert = `insert into orders (id, number, seller_id, buyer_id, branch_id, connection_id,
                      currency_code, language_code, status, vat_included, subtotal, discount_total,
                      vat_total, total, payment_term_days, delivery_snapshot, submitted_by_user_id,
                      submitted_at, created_at, updated_at)
                    values ($1, '2026-999999', $2, $3, $4, $5, 'AZN', 'az', 'submitted', true, 0, 0,
                            0, 0, 0, '{}', $6, now(), now(), now())`;
    const params = [
      randomUUID(),
      seller.seller.businessId,
      who.buyer.businessId,
      who.branchId,
      seller.connectionId,
      who.buyer.admin.userId,
    ];
    await expect(
      asApp({ businessId: seller.seller.businessId }, (c) => c.query(insert, params)),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(asApp({ platform: true }, (c) => c.query(insert, params))).rejects.toMatchObject({
      code: '42501',
    });
    const other = await w.buyerWithBranch();
    await expect(
      asApp({ businessId: other.buyer.businessId }, (c) => c.query(insert, params)),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('F4.3a-ISO app_user siparişi güncelleyemez; durum geçmişini değiştiremez ve silemez (yalnız ekleme)', async () => {
    // F4.4a: `app_user` karar kolonlarında (ör. `total`) UPDATE iznine sahip; politika yalnız
    // satıcıya açık olduğundan alıcının güncellemesi 0 satır etkiler, değer değişmez.
    const buyerUpdate = await asApp({ businessId: who.buyer.businessId }, (c) =>
      c.query(`update orders set total = 0 where id = $1`, [orderId]),
    );
    expect(buyerUpdate.rowCount).toBe(0);
    for (const statement of [
      `update orders set number = '2026-999999' where id = $1`,
      `delete from orders where id = $1`,
      `update order_items set unit_price = 0 where order_id = $1`,
      `update order_status_history set note = 'x' where order_id = $1`,
      `delete from order_status_history where order_id = $1`,
    ]) {
      await expect(
        asApp({ businessId: who.buyer.businessId }, (c) => c.query(statement, [orderId])),
        statement,
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('F4.3a-ISO toptancı sahte "submitted" geçmişi ve satır ekleyemez (guard)', async () => {
    await expect(
      asApp({ businessId: seller.seller.businessId }, (c) =>
        c.query(
          `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status,
             to_status, actor_user_id, actor_type, created_at)
           values ($1, $2, $3, $4, null, 'submitted', $5, 'user', now())`,
          [
            randomUUID(),
            orderId,
            seller.seller.businessId,
            who.buyer.businessId,
            seller.seller.admin.userId,
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      asApp({ businessId: seller.seller.businessId }, (c) =>
        c.query(
          `insert into order_items (id, order_id, seller_id, buyer_id, variant_id, packaging_id,
             name_snapshot, unit_code, base_qty_per_unit, qty_ordered, unit_price, base_unit_price,
             price_source, line_total, vat_rate, vat_included, created_at)
           values ($1, $2, $3, $4, $5, $6, '{}', 'XCT', 24, 1, 1, 1, 'price_list', 1, 18, true, now())`,
          [
            randomUUID(),
            orderId,
            seller.seller.businessId,
            who.buyer.businessId,
            seller.product.variantId,
            seller.product.caseId,
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('F4.3a-ISO bu adımda geçiş kaydı (from_status dolu) yazılamaz; geçmişi olan siparişe satır eklenemez (guard)', async () => {
    const fakeTransition = (businessId: string, actorUserId: string, from: string) =>
      asApp({ businessId }, (c) =>
        c.query(
          `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status,
             to_status, actor_user_id, actor_type, created_at)
           values ($1, $2, $3, $4, $5, 'submitted', $6, 'user', now())`,
          [
            randomUUID(),
            orderId,
            seller.seller.businessId,
            who.buyer.businessId,
            from,
            actorUserId,
          ],
        ),
      );
    await expect(
      fakeTransition(seller.seller.businessId, seller.seller.admin.userId, 'approved'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      fakeTransition(who.buyer.businessId, who.buyer.admin.userId, 'approved'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      asApp({ businessId: who.buyer.businessId }, (c) =>
        c.query(
          `insert into order_items (id, order_id, seller_id, buyer_id, variant_id, packaging_id,
             name_snapshot, unit_code, base_qty_per_unit, qty_ordered, unit_price, base_unit_price,
             price_source, line_total, vat_rate, vat_included, created_at)
           values ($1, $2, $3, $4, $5, $6, '{}', 'XCT', 24, 1, 1, 1, 'price_list', 1, 18, true, now())`,
          [
            randomUUID(),
            orderId,
            seller.seller.businessId,
            who.buyer.businessId,
            seller.product.variantId,
            seller.product.caseId,
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('F4.3a-ISO numara sayacı perakendeciye kapalı; bağlantısız toptancı için numara alınamaz', async () => {
    const visible = await asApp({ businessId: who.buyer.businessId }, (c) =>
      c.query('select count(*)::text as n from seller_sequences where seller_id = $1', [
        seller.seller.businessId,
      ]),
    );
    expect(visible.rows[0]).toEqual({ n: '0' });
    const own = await asApp({ businessId: seller.seller.businessId }, (c) =>
      c.query('select count(*)::text as n from seller_sequences where seller_id = $1', [
        seller.seller.businessId,
      ]),
    );
    expect(own.rows[0]).toEqual({ n: '1' });
    const stranger = await newSeller(w.region);
    await expect(
      asApp({ businessId: who.buyer.businessId }, (c) =>
        c.query('select order_next_number($1, now())', [stranger.businessId]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    // Toptancı bağlamı perakendeci çağıranı değildir.
    await expect(
      asApp({ businessId: seller.seller.businessId }, (c) =>
        c.query('select order_next_number($1, now())', [seller.seller.businessId]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('F4.3a-ISO bildirim alıcıları yalnız siparişin alıcısına döner', async () => {
    const own = await asApp({ businessId: who.buyer.businessId }, (c) =>
      c.query('select user_id from order_submitted_recipients($1)', [orderId]),
    );
    expect(own.rows).toEqual([{ user_id: seller.seller.admin.userId }]);
    const other = await w.buyerWithBranch();
    const foreign = await asApp({ businessId: other.buyer.businessId }, (c) =>
      c.query('select user_id from order_submitted_recipients($1)', [orderId]),
    );
    expect(foreign.rows).toEqual([]);
  });

  it('F4.3a-ISO şube kapsamlı üye başka şubenin sepetini gönderemez (404); toptancı bağlamı 403', async () => {
    const otherBranch = await w.newBranch(who.buyer);
    const purchaser = await w.branchMember(who, 'buyer_purchaser');
    const api = await w.as(who.buyer.businessId, purchaser.userId);
    const foreign = await api.post('/api/v1/cart/submit', { branchId: otherBranch });
    expect(foreign.status).toBe(404);
    const missing = await api.post('/api/v1/cart/submit', { branchId: randomUUID() });
    expect(missing.status).toBe(404);
    const sellerApi = await w.seller$(seller.seller);
    const asSeller = await sellerApi.post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(asSeller.status).toBe(403);
  });
});
