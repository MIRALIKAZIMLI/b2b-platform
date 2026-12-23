// F4.5 eşzamanlı iptal (R51, R55). Gerçek PostgreSQL, ayrı bağlantılarla paralel HTTP istekleri:
// toptancı onaylarken perakendeci iptal eder → yalnız biri kazanır; toptancı bağlantıyı iptal
// ederken siparişi onaylar → sipariş ya onaylanır (rezervasyonla) ya iptal olur, ikisi birden değil.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { CartWorld, newRegion, runSeeds, seedCategories, TestHttp } from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-23T12:00:00Z');

describe('F4.5 eşzamanlı iptal (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.5 eşzamanlı');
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

  async function approveCall(placed: PlacedOrder) {
    return await (
      await o.w.seller$(placed.seller)
    )
      .post(`/api/v1/orders/${placed.orderId}/approve`, {})
      .set('Idempotency-Key', randomUUID());
  }

  async function expectConsistent(placed: PlacedOrder) {
    const status = await o.status(placed);
    const stock = await o.stock(placed);
    // Onaylandıysa 48 adet ayrılmış; iptal olduysa hiç ayrılmamış (yarım kalmaz).
    expect(
      status === 'approved' ? stock?.reserved === '48.000' : stock?.reserved === '0.000',
      `${status ?? '-'} ${JSON.stringify(stock)}`,
    ).toBe(true);
    return status;
  }

  it('F4.5-AC5 onay ve perakendeci iptali aynı anda: biri 200, öbürü 409; stok tutarlı', async () => {
    for (let round = 0; round < 3; round += 1) {
      const placed = await o.place({ stock: '1000' });
      const responses = await Promise.all([
        approveCall(placed),
        o.cancelAs(placed.who.buyer.businessId, placed.who.buyer.admin.userId, placed.orderId),
      ]);
      const statuses = responses.map((res) => res.status).sort();
      expect(statuses, JSON.stringify(responses.map((res): unknown => res.body))).toEqual([
        200, 409,
      ]);
      expect(responses.find((res) => res.status === 409)?.body).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
      });
      expect(['approved', 'cancelled']).toContain(await expectConsistent(placed));
    }
  }, 120_000);

  it('F4.5-R51 bağlantı iptali ve onay aynı anda: sipariş ya onaylı ya iptal; ikisi birden değil', async () => {
    for (let round = 0; round < 3; round += 1) {
      const placed = await o.place({ stock: '1000' });
      const [cancelled, approved] = await Promise.all([
        (await o.w.seller$(placed.seller)).post(
          `/api/v1/connections/${placed.connectionId}/cancel`,
          { reason: 'other', confirm: true },
        ),
        approveCall(placed),
      ]);
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      const status = await expectConsistent(placed);
      if (approved.status === 200) {
        expect(status).toBe('approved');
        expect(cancelled.body).toEqual({ cancelledOrders: 0 });
      } else {
        expect(approved.status).toBe(409);
        expect(status).toBe('cancelled');
        expect(cancelled.body).toEqual({ cancelledOrders: 1 });
      }
    }
  }, 120_000);
});
