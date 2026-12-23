// F4.8-ISO tekrar siparişin kiracı izolasyonu ve kapsamı (R42, R50; plan T1, T2; test-strategy
// §3.2). Başka perakendecinin siparişi 404; `branch` kapsamlı üye başka şubenin siparişini
// tekrarlayamaz (404); toptancı (siparişin tarafı da olsa) 403; hiçbir durumda sepete satır yazılmaz.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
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
import { OrderWorld } from './order-fixtures';

const NOW = new Date('2026-12-23T14:30:00Z');

describe('F4.8-ISO tekrar sipariş kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.8 izolasyon');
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

  const code = (body: unknown) => (body as { code: string }).code;

  async function reorderAs(businessId: string, userId: string, orderId: string) {
    return await (await o.w.as(businessId, userId)).post(`/api/v1/orders/${orderId}/reorder`, {});
  }

  async function cartItemCount(buyerId: string): Promise<number> {
    const [row] = await businessRows<{ total: number }>(
      buyerId,
      'select count(*)::int as total from cart_items where buyer_id = $1',
      [buyerId],
    );
    return row?.total ?? 0;
  }

  it('F4.8-AC4 başka perakendecinin siparişi ve olmayan sipariş 404; iki sepet de değişmez', async () => {
    const placed = await o.place();
    const other = await o.readyBuyer();
    const res = await reorderAs(other.buyer.businessId, other.buyer.admin.userId, placed.orderId);
    expect(res.status).toBe(404);
    expect(code(res.body)).toBe('NOT_FOUND');
    const missing = await reorderAs(other.buyer.businessId, other.buyer.admin.userId, randomUUID());
    expect(missing.status).toBe(404);
    expect(await cartItemCount(other.buyer.businessId)).toBe(0);
    expect(await cartItemCount(placed.who.buyer.businessId)).toBe(0);
  });

  it('F4.8-AC4 şube kapsamlı üye başka şubenin siparişini tekrarlayamaz (404); kendi şubesi 200', async () => {
    const placed = await o.place();
    const otherBranch = await o.w.newBranch(placed.who.buyer);
    const outsider = await o.w.branchMember(placed.who, 'buyer_purchaser', otherBranch);
    const denied = await reorderAs(placed.who.buyer.businessId, outsider.userId, placed.orderId);
    expect(denied.status).toBe(404);
    expect(code(denied.body)).toBe('NOT_FOUND');
    expect(await cartItemCount(placed.who.buyer.businessId)).toBe(0);

    const insider = await o.w.branchMember(placed.who, 'buyer_purchaser');
    const allowed = await reorderAs(placed.who.buyer.businessId, insider.userId, placed.orderId);
    expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
    expect(await cartItemCount(placed.who.buyer.businessId)).toBe(1);
  });

  it('F4.8-AC4 toptancı kendi siparişini de tekrarlayamaz (403 cart.edit yok)', async () => {
    const placed = await o.place();
    const res = await reorderAs(
      placed.seller.businessId,
      placed.seller.admin.userId,
      placed.orderId,
    );
    expect(res.status).toBe(403);
    expect(await cartItemCount(placed.who.buyer.businessId)).toBe(0);
  });
});
