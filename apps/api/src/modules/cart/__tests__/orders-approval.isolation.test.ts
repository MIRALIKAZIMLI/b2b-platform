// F4.4a-ISO toptancı kararının kiracı izolasyonu (R44, test-strategy §3.2): kararı yalnız siparişin
// satıcısı verir (perakendeci 403, başka toptancı 404); app_user doğrudan SQL ile alıcı olarak
// sipariş/satır güncelleyemez, satıcı alıcı alanlarını değiştiremez ve tablodaki geçişler dışında
// durum yazamaz; `order_item_changes` iki tarafa açık, üçüncüye kapalı, yalnız satıcı ekler;
// platform yazamaz; hareket türü delta CHECK'leri (F4.4a-CHK); bildirim alıcıları DEFINER'ı yalnız
// siparişin satıcısına çalışır.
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

const NOW = new Date('2026-12-08T11:00:00Z');

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

async function asApp<T>(
  context: { businessId?: string; userId?: string; platform?: boolean },
  work: (client: Client) => Promise<T>,
): Promise<T> {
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
    return await work(client);
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

describe('F4.4a-ISO toptancı kararı kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;
  let who: Who;
  let s: Awaited<ReturnType<CartWorld['connectedProduct']>>;
  let warehouseId: string;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.4a izolasyon');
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
    s = await w.connectedProduct(who, { at: NOW, price: '10' });
    const created = await (await w.seller$(s.seller)).post('/api/v1/warehouses', { name: 'Anbar' });
    warehouseId = (created.body as { id: string }).id;
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function newOrder(): Promise<{ orderId: string; itemId: string }> {
    const put = await w.putItem(who, s.product.caseId, '4');
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const res = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const orderId = (res.body as SubmitResultView).orders[0]?.id ?? '';
    const [item] = await businessRows<{ id: string }>(
      who.buyer.businessId,
      'select id from order_items where order_id = $1',
      [orderId],
    );
    return { orderId, itemId: item?.id ?? '' };
  }

  async function approve(orderId: string) {
    return await (
      await w.seller$(s.seller)
    )
      .post(`/api/v1/orders/${orderId}/approve`, {
        lines: [],
      })
      .set('Idempotency-Key', randomUUID());
  }

  it('F4.4a-ISO perakendeci karar uçlarını çağıramaz (403); başka toptancı siparişi görmez (404)', async () => {
    const { orderId } = await newOrder();
    const buyerApi = await w.as(who.buyer.businessId, who.buyer.admin.userId);
    for (const path of ['approve', 'reject', 'prepare']) {
      const res = await buyerApi.post(`/api/v1/orders/${orderId}/${path}`, { reason: 'x' });
      expect(res.status, path).toBe(403);
    }
    const stranger = await newSeller(w.region);
    const strangerApi = await w.seller$(stranger);
    for (const [path, body] of [
      ['approve', {}],
      ['reject', { reason: 'x' }],
      ['prepare', {}],
    ] as const) {
      const res = await strangerApi.post(`/api/v1/orders/${orderId}/${path}`, body);
      expect(res.status, path).toBe(404);
    }
    const [row] = await businessRows<{ status: string }>(
      who.buyer.businessId,
      'select status from orders where id = $1',
      [orderId],
    );
    expect(row?.status).toBe('submitted');
  });

  it('F4.4a-ISO alıcı siparişi onaylayamaz (guard 42501), satırı güncelleyemez (0 satır); satıcı alıcı alanlarını ve fiyatı değiştiremez', async () => {
    const { orderId, itemId } = await newOrder();
    const buyerCtx = { businessId: who.buyer.businessId, userId: who.buyer.admin.userId };
    const sellerCtx = { businessId: s.seller.businessId, userId: s.seller.admin.userId };
    // F4.5: alıcının kendi siparişinde UPDATE politikası var (iptal); iptal dışı güncellemeyi
    // `orders_guard` reddeder. Satırda alıcı politikası yok (0 satır).
    await expect(
      asApp(buyerCtx, (c) =>
        c.query(`update orders set status = 'approved', approved_at = now() where id = $1`, [
          orderId,
        ]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    const itemRes = await asApp(buyerCtx, (c) =>
      c.query(`update order_items set qty_approved = 1 where order_id = $1`, [orderId]),
    );
    expect(itemRes.rowCount).toBe(0);
    for (const statement of [
      `update orders set branch_id = branch_id where id = $1`,
      `update orders set delivery_snapshot = '{}'::jsonb where id = $1`,
      `update order_items set unit_price = 0 where order_id = $1`,
      `update order_items set qty_ordered = 1 where order_id = $1`,
      `delete from order_items where order_id = $1`,
      `delete from orders where id = $1`,
    ]) {
      await expect(
        asApp(sellerCtx, (c) => c.query(statement, [orderId])),
        statement,
      ).rejects.toMatchObject({ code: '42501' });
    }
    expect(itemId).not.toBe('');
  });

  it('F4.4a-ISO satıcı guard dışı geçiş yazamaz: submitted → delivered, boş gerekçeli red, toplam artırma', async () => {
    const { orderId } = await newOrder();
    const sellerCtx = { businessId: s.seller.businessId, userId: s.seller.admin.userId };
    for (const statement of [
      `update orders set status = 'delivered' where id = $1`,
      `update orders set status = 'rejected', seller_decided_by_user_id = '${s.seller.admin.userId}' where id = $1`,
      `update orders set status = 'approved', approved_at = now(),
              seller_decided_by_user_id = '${s.seller.admin.userId}',
              fulfillment_warehouse_id = '${warehouseId}', total = total + 1 where id = $1`,
      // Karar veren işlemi yapan kullanıcı olmalı.
      `update orders set status = 'approved', approved_at = now(),
              seller_decided_by_user_id = '${who.buyer.admin.userId}',
              fulfillment_warehouse_id = '${warehouseId}' where id = $1`,
    ]) {
      await expect(
        asApp(sellerCtx, (c) => c.query(statement, [orderId])),
        statement,
      ).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('F4.4a-ISO M2 onayda indirim toplamı yuvarlamayla artabilir (bilgi alanı; toplamlar artmaz)', async () => {
    // Taban 1,0050 / son 1,0049: 2 adette indirim 0,00, 1 adette 0,01 (Müfettiş #113 M2).
    const { orderId } = await newOrder();
    const sellerCtx = { businessId: s.seller.businessId, userId: s.seller.admin.userId };
    const result = await asApp(sellerCtx, (c) =>
      c.query(
        `update orders set status = 'approved', approved_at = now(),
                seller_decided_by_user_id = '${s.seller.admin.userId}',
                discount_total = discount_total + 0.01 where id = $1`,
        [orderId],
      ),
    );
    expect(result.rowCount).toBe(1);
  });

  it('F4.4a-ISO order_item_changes: iki taraf okur, üçüncü okumaz; alıcı ve platform ekleyemez', async () => {
    const { orderId, itemId } = await newOrder();
    const res = await (
      await w.seller$(s.seller)
    )
      .post(`/api/v1/orders/${orderId}/approve`, { lines: [{ itemId, qtyApproved: '2' }] })
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const stranger = await newSeller(w.region);
    const other = await w.buyerWithBranch();
    for (const [businessId, expected] of [
      [who.buyer.businessId, 1],
      [s.seller.businessId, 1],
      [stranger.businessId, 0],
      [other.buyer.businessId, 0],
    ] as const) {
      const rows = await asApp({ businessId }, (c) =>
        c.query('select id from order_item_changes where order_id = $1', [orderId]),
      );
      expect(rows.rowCount, businessId).toBe(expected);
    }
    const insert = `insert into order_item_changes
        (id, order_item_id, order_id, seller_id, buyer_id, old_qty, new_qty, user_id, created_at)
      values ($1, $2, $3, $4, $5, 4, 1, $6, now())`;
    const params = [
      randomUUID(),
      itemId,
      orderId,
      s.seller.businessId,
      who.buyer.businessId,
      who.buyer.admin.userId,
    ];
    await expect(
      asApp({ businessId: who.buyer.businessId, userId: who.buyer.admin.userId }, (c) =>
        c.query(insert, params),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(asApp({ platform: true }, (c) => c.query(insert, params))).rejects.toMatchObject({
      code: '42501',
    });
    // Satıcı da onaylanmış siparişe yeni değişiklik yazamaz (guard: yalnız submitted).
    await expect(
      asApp({ businessId: s.seller.businessId, userId: s.seller.admin.userId }, (c) =>
        c.query(insert, [...params.slice(0, 5), s.seller.admin.userId]),
      ),
    ).rejects.toMatchObject({ code: '23514' });
    for (const statement of [
      `update order_item_changes set new_qty = 0 where order_id = $1`,
      `delete from order_item_changes where order_id = $1`,
    ]) {
      await expect(
        asApp({ businessId: s.seller.businessId }, (c) => c.query(statement, [orderId])),
        statement,
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('F4.4a-ISO platform siparişi onaylayamaz ve satırı güncelleyemez', async () => {
    const { orderId } = await newOrder();
    for (const statement of [
      `update orders set status = 'approved' where id = $1`,
      `update order_items set qty_approved = 1 where order_id = $1`,
    ]) {
      const res = await asApp({ platform: true }, (c) => c.query(statement, [orderId]));
      expect(res.rowCount, statement).toBe(0);
    }
  });

  it('F4.4a-ISO order_decision_recipients yalnız siparişin satıcısına sonuç verir', async () => {
    const { orderId } = await newOrder();
    expect((await approve(orderId)).status).toBe(200);
    const stranger = await newSeller(w.region);
    const call = 'select user_id from order_decision_recipients($1::uuid)';
    const own = await asApp({ businessId: s.seller.businessId }, (c) => c.query(call, [orderId]));
    expect(own.rows).toEqual([{ user_id: who.buyer.admin.userId }]);
    for (const businessId of [who.buyer.businessId, stranger.businessId]) {
      const res = await asApp({ businessId }, (c) => c.query(call, [orderId]));
      expect(res.rowCount).toBe(0);
    }
    await expect(asApp({ platform: true }, (c) => c.query(call, [orderId]))).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('F4.4a-CHK hareket türü delta kuralları: yanlış delta veya siparişsiz rezervasyon reddedilir', async () => {
    const { orderId } = await newOrder();
    const insert = `insert into stock_movements
        (id, seller_id, warehouse_id, variant_id, type, on_hand_delta, reserved_delta, order_id, created_at)
      values ($1, $2, $3, $4, $5, $6, $7, $8, now())`;
    for (const [type, onHand, reserved, order] of [
      ['reserve', '1', '1', orderId],
      ['reserve', '0', '0', orderId],
      ['reserve', '0', '1', null],
      ['release', '0', '1', orderId],
      ['release', '-1', '-1', orderId],
      ['ship', '-1', '-2', orderId],
      ['ship', '1', '1', orderId],
      ['ship', '-1', '-1', null],
    ] as const) {
      await expect(
        asApp({ businessId: s.seller.businessId }, (c) =>
          c.query(insert, [
            randomUUID(),
            s.seller.businessId,
            warehouseId,
            s.product.variantId,
            type,
            onHand,
            reserved,
            order,
          ]),
        ),
        `${type} ${onHand} ${reserved} ${String(order)}`,
      ).rejects.toMatchObject({ code: '23514' });
    }
    // Hareketin siparişi aynı satıcının olmalı (bileşik FK).
    const stranger = await newSeller(w.region);
    const created = await (await w.seller$(stranger)).post('/api/v1/warehouses', { name: 'B' });
    const product = await w.publish(stranger);
    const strangerWarehouse = (created.body as { id: string }).id;
    const received = await (
      await w.seller$(stranger)
    ).post('/api/v1/stock/movements', {
      warehouseId: strangerWarehouse,
      variantId: product.variantId,
      type: 'receipt',
      qty: '10',
    });
    expect(received.status, JSON.stringify(received.body)).toBe(201);
    await expect(
      asApp({ businessId: stranger.businessId }, (c) =>
        c.query(insert, [
          randomUUID(),
          stranger.businessId,
          strangerWarehouse,
          product.variantId,
          'reserve',
          '0',
          '1',
          orderId,
        ]),
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
