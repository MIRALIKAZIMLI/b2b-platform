// F4.4a eşzamanlı onay (US-039 AC5, SF-05, R47, R55). Gerçek PostgreSQL, ayrı bağlantılarla
// paralel HTTP istekleri: iki toptancı kullanıcısı aynı son stoğu onaylar → yalnız biri başarılı;
// aynı sipariş iki kez onaylanır → yalnız biri, tek rezervasyon.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  type Seller,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-08T10:00:00Z');

describe('F4.4a eşzamanlı onay (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.4a eşzamanlı');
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
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function readyBuyer(): Promise<Who> {
    const who = await w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    return who;
  }

  /** Miktarlı modda toptancı: varsayılan depoda `stock` adet; ürün koli = 24 adet. */
  async function stockedSeller(stock: string) {
    const first = await readyBuyer();
    const base = await w.connectedProduct(first, { at: NOW, price: '10' });
    const api = await w.seller$(base.seller);
    const created = await api.post('/api/v1/warehouses', { name: 'Əsas anbar' });
    const warehouseId = (created.body as { id: string }).id;
    const received = await api.post('/api/v1/stock/movements', {
      warehouseId,
      variantId: base.product.variantId,
      type: 'receipt',
      qty: stock,
    });
    expect(received.status, JSON.stringify(received.body)).toBe(201);
    const mode = await api.post('/api/v1/stock-mode/quantity', { confirmUncounted: true });
    expect(mode.status, JSON.stringify(mode.body)).toBe(200);
    return { ...base, warehouseId, first };
  }

  async function order(who: Who, packagingId: string, qty: string): Promise<string> {
    const put = await w.putItem(who, packagingId, qty);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const sent = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const id = (sent.body as SubmitResultView).orders[0]?.id;
    if (id === undefined) throw new Error('sipariş yok');
    return id;
  }

  async function approveAs(
    seller: Seller,
    userId: string,
    orderId: string,
  ): Promise<{ status: number; body: unknown }> {
    return await (
      await w.as(seller.businessId, userId)
    )
      .post(`/api/v1/orders/${orderId}/approve`, {})
      .set('Idempotency-Key', randomUUID());
  }

  it('F4.4a-STK5 US-039 AC5: iki onay aynı anda son stoğu alır → biri 200, öbürü 409 STOCK_INSUFFICIENT', async () => {
    for (let round = 0; round < 3; round += 1) {
      // 48 adet = 2 koli; iki perakendeci ikişer koli ister.
      const s = await stockedSeller('48');
      const second = await readyBuyer();
      await activeConnection(s.seller, second.buyer, NOW);
      const orderA = await order(s.first, s.product.caseId, '2');
      const orderB = await order(second, s.product.caseId, '2');
      const manager = await addMember(s.seller.businessId, 'seller_business_admin');

      const responses = await Promise.all([
        approveAs(s.seller, s.seller.admin.userId, orderA),
        approveAs(s.seller, manager.userId, orderB),
      ]);
      const statuses = responses.map((res) => res.status).sort();
      expect(statuses, JSON.stringify(responses.map((res) => res.body))).toEqual([200, 409]);
      const loser = responses.find((res) => res.status === 409);
      expect(loser?.body).toMatchObject({ code: 'STOCK_INSUFFICIENT' });

      const [row] = await businessRows<{ on_hand: string; reserved: string }>(
        s.seller.businessId,
        'select on_hand::text, reserved::text from stock where warehouse_id = $1 and variant_id = $2',
        [s.warehouseId, s.product.variantId],
      );
      expect(row).toEqual({ on_hand: '48.000', reserved: '48.000' });
      const approved = await businessRows<{ n: number }>(
        s.seller.businessId,
        `select count(*)::int as n from orders where id = any($1::uuid[]) and status = 'approved'`,
        [[orderA, orderB]],
      );
      expect(approved[0]?.n).toBe(1);
    }
  }, 120_000);

  it('F4.4a-STK5 R55: aynı sipariş iki farklı anahtarla aynı anda onaylanır → biri 200, öbürü 409; tek rezervasyon', async () => {
    const s = await stockedSeller('240');
    const orderId = await order(s.first, s.product.caseId, '2');
    const manager = await addMember(s.seller.businessId, 'seller_business_admin');
    const responses = await Promise.all([
      approveAs(s.seller, s.seller.admin.userId, orderId),
      approveAs(s.seller, manager.userId, orderId),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(responses.find((res) => res.status === 409)?.body).toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
    });
    const moves = await businessRows<{ type: string }>(
      s.seller.businessId,
      'select type from stock_movements where order_id = $1',
      [orderId],
    );
    expect(moves).toEqual([{ type: 'reserve' }]);
  }, 60_000);
});
