// F4.5 sipariş iptali (state-machines §3; R44, R48; kullanıcı kararları S3 = A, S6 = A, K1 = A;
// plan T1, T2). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Kapsam / kiracı
// izolasyonu orders-cancel.isolation, eşzamanlılık orders-cancel.concurrency, bağlantı iptali
// connection-cancel-effects dosyasında.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OrderDecisionView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-23T09:00:00Z');

describe('F4.5 sipariş iptali (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.5 iptal');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), NOW);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const buyerCancel = (placed: PlacedOrder, body?: object) =>
    o.cancelAs(placed.who.buyer.businessId, placed.who.buyer.admin.userId, placed.orderId, body);
  const sellerCancel = (placed: PlacedOrder, body?: object) =>
    o.cancelAs(placed.seller.businessId, placed.seller.admin.userId, placed.orderId, body);

  async function cancelEvents(orderId: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'order.cancelled' and aggregate_id = $1
        order by payload->>'userId'`,
      [orderId],
    );
  }

  async function cancelledAt(placed: PlacedOrder) {
    const [row] = await businessRows<{ cancelled_at: Date | null }>(
      placed.seller.businessId,
      'select cancelled_at from orders where id = $1',
      [placed.orderId],
    );
    return row?.cancelled_at?.toISOString() ?? null;
  }

  it('F4.5-AC1 perakendeci submitted siparişi gerekçeyle iptal eder: durum, iptal anı, geçmiş notu, toptancıya bildirim', async () => {
    const placed = await o.place();
    const approver = await addMember(placed.seller.businessId, 'seller_business_admin');
    const res = await buyerCancel(placed, { reason: '  Səhv sifariş  ' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body as OrderDecisionView).toMatchObject({
      id: placed.orderId,
      status: 'cancelled',
      changedItemIds: [],
    });
    expect(await o.status(placed)).toBe('cancelled');
    expect(await cancelledAt(placed)).toBe(NOW.toISOString());
    expect((await o.history(placed)).at(-1)).toEqual({
      from_status: 'submitted',
      to_status: 'cancelled',
      actor_user_id: placed.who.buyer.admin.userId,
      actor_type: 'user',
      note: 'Səhv sifariş',
    });
    // K1 = A: toptancının `orders.approve` izinli aktif üyeleri.
    const expected = [placed.seller.admin.userId, approver.userId].sort();
    expect((await cancelEvents(placed.orderId)).map((event) => event.payload)).toEqual(
      expected.map((userId) => ({
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId,
        by: 'buyer',
      })),
    );

    // İkinci iptal ve iptalden sonra onay: 409.
    const again = await buyerCancel(placed);
    expect(again.status).toBe(409);
    expect((again.body as { code: string }).code).toBe('INVALID_STATE_TRANSITION');
    const approve = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/approve`, {});
    expect(approve.status).toBe(409);
  });

  it('F4.5-AC1 perakendeci onaylanmış siparişi iptal edemez (409); sipariş değişmez', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const res = await buyerCancel(placed);
    expect(res.status).toBe(409);
    expect((res.body as { code: string }).code).toBe('INVALID_STATE_TRANSITION');
    expect(await o.status(placed)).toBe('approved');
  });

  it('F4.5-AC2 toptancı approved siparişi iptal eder: rezervasyon siparişin deposuna geri bırakılır; alıcılara bildirim', async () => {
    const placed = await o.place({ stock: '100', qty: '2' });
    await o.approve(placed);
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '48.000' });

    const res = await sellerCancel(placed, { reason: 'Mal qalmayıb' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.status(placed)).toBe('cancelled');
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '0.000' });
    const moves = await businessRows<{
      type: string;
      warehouse_id: string;
      reserved_delta: string;
    }>(
      placed.seller.businessId,
      `select type, warehouse_id, reserved_delta::text from stock_movements where order_id = $1
        order by created_at, (type = 'reserve') desc`,
      [placed.orderId],
    );
    expect(moves.map((m) => [m.type, m.warehouse_id, m.reserved_delta])).toEqual([
      ['reserve', placed.warehouseId, '48.000'],
      ['release', placed.warehouseId, '-48.000'],
    ]);
    expect((await o.history(placed)).at(-1)).toMatchObject({
      from_status: 'approved',
      to_status: 'cancelled',
      actor_user_id: placed.seller.admin.userId,
      note: 'Mal qalmayıb',
    });
    // K1 = A: siparişi gönderen (+ şube onaylayıcıları; burada gönderen İşletme Admini).
    expect((await cancelEvents(placed.orderId)).map((event) => event.payload)).toEqual([
      {
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId: placed.who.buyer.admin.userId,
        by: 'seller',
      },
    ]);
  });

  it('F4.5-AC2 toptancı preparing siparişi iptal eder; submitted siparişi iptal edemez (onay/red yolu)', async () => {
    const preparing = await o.place({ stock: '100' });
    await o.approve(preparing);
    await o.prepare(preparing);
    const res = await sellerCancel(preparing);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.stock(preparing)).toEqual({ on_hand: '100.000', reserved: '0.000' });

    const submitted = await o.place();
    const early = await sellerCancel(submitted);
    expect(early.status).toBe(409);
    expect((early.body as { code: string }).code).toBe('INVALID_STATE_TRANSITION');
    expect(await o.status(submitted)).toBe('submitted');
  });

  it('F4.5-AC2 gerekçe zorunlu: boş, yalnız boşluk, 500+ ve fazladan alan 422', async () => {
    const placed = await o.place();
    for (const body of [
      {},
      { reason: '   ' },
      { reason: 'a'.repeat(501) },
      { reason: 'x', y: 1 },
    ]) {
      const res = await buyerCancel(placed, body);
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect((res.body as { code: string }).code).toBe('VALIDATION_FAILED');
    }
    expect(await o.status(placed)).toBe('submitted');
  });

  it('F4.5-AC3 S6: miktarlı moddan çıkıldıktan sonra iptal yine siparişin kendi rezervasyonunu bırakır', async () => {
    const placed = await o.place({ stock: '100' });
    await o.approve(placed);
    const off = await (
      await o.w.seller$(placed.seller)
    ).patch('/api/v1/business/seller-profile', { stockMode: 'availability' });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect((await sellerCancel(placed)).status).toBe(200);
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '0.000' });
  });

  it('F4.5-AC3 rezervasyonu olmayan sipariş (miktarsız mod) iptal edilir; stok hareketi yazılmaz', async () => {
    const placed = await o.place();
    await o.approve(placed);
    expect((await sellerCancel(placed)).status).toBe(200);
    const moves = await businessRows(
      placed.seller.businessId,
      'select 1 from stock_movements where order_id = $1',
      [placed.orderId],
    );
    expect(moves).toEqual([]);
  });

  it('F4.5-AC2 salt-okunur abonelik iptali engellemez', async () => {
    const placed = await o.place({ stock: '100' });
    await o.approve(placed);
    await platformRows(`update subscriptions set status = 'read_only' where business_id = $1`, [
      placed.seller.businessId,
    ]);
    expect((await sellerCancel(placed)).status).toBe(200);
  });
});
