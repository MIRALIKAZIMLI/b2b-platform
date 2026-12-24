// F5.1a eşzamanlı yola çıkış (R58, R59). Gerçek PostgreSQL, ayrı bağlantılarla paralel HTTP istekleri:
// aynı teslimata iki "Yola çıktım" → biri 200, öbürü 409 ve tek `ship` hareketi; yeniden atama ile
// yola çıkış aynı anda → ya yola çıkar ya kargocu değişir, ikisi birden değil (kilit sırası sipariş → teslimat).
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  businessRows,
  CartWorld,
  newRegion,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-24T11:00:00Z');

describe('F5.1a eşzamanlı yola çıkış (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.1a eşzamanlı');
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

  async function shipMovements(placed: PlacedOrder) {
    return await businessRows<{ id: string }>(
      placed.seller.businessId,
      `select id from stock_movements where order_id = $1 and type = 'ship'`,
      [placed.orderId],
    );
  }

  it('F5.1a-AC8 eşzamanlı iki "yola çıktım": biri 200, diğeri 409; tek ship hareketi', async () => {
    for (let round = 0; round < 3; round += 1) {
      const placed = await o.preparing({ stock: '1000' });
      const courier = await o.courier(placed.seller);
      const deliveryId = await o.assign(placed, courier.membershipId);
      const responses = await Promise.all([
        o.departAs(placed, deliveryId, courier.userId),
        o.departAs(placed, deliveryId, courier.userId),
      ]);
      const statuses = responses.map((res) => res.status).sort();
      expect(statuses, JSON.stringify(responses.map((res): unknown => res.body))).toEqual([
        200, 409,
      ]);
      expect(responses.find((res) => res.status === 409)?.body).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
      });
      expect(await o.status(placed)).toBe('shipped');
      expect(await shipMovements(placed)).toHaveLength(1);
      expect(await o.stock(placed)).toEqual({ on_hand: '952.000', reserved: '0.000' });
    }
  }, 120_000);

  it('F5.1a-AC8 yeniden atama ve yola çıkış aynı anda: ya yola çıkar ya kargocu değişir', async () => {
    for (let round = 0; round < 3; round += 1) {
      const placed = await o.preparing({ stock: '1000' });
      const first = await o.courier(placed.seller);
      const second = await o.courier(placed.seller);
      const deliveryId = await o.assign(placed, first.membershipId);
      const [departed, reassigned] = await Promise.all([
        o.departAs(placed, deliveryId, first.userId),
        o.assignAs(placed, second.membershipId),
      ]);
      const [row] = await businessRows<{ status: string; courier_membership_id: string }>(
        placed.seller.businessId,
        'select status, courier_membership_id from deliveries where id = $1',
        [deliveryId],
      );
      if (departed.status === 200) {
        expect(reassigned.status, JSON.stringify(reassigned.body)).toBe(409);
        expect(row).toEqual({ status: 'in_transit', courier_membership_id: first.membershipId });
        expect(await shipMovements(placed)).toHaveLength(1);
      } else {
        expect(departed.status, JSON.stringify(departed.body)).toBe(404);
        expect(reassigned.status, JSON.stringify(reassigned.body)).toBe(200);
        expect(row).toEqual({ status: 'assigned', courier_membership_id: second.membershipId });
        expect(await shipMovements(placed)).toHaveLength(0);
      }
    }
  }, 120_000);
});
