// F5.7b `GET /courier-cash/mine` izolasyonu (kart docs/tasks/F5.7b.md; F5.7b-AC4; #134 E8): kargocu
// yalnız kendi üyeliğinin nakdini görür; aynı toptancının başka kargocusu ve başka toptancının kargocusu
// görmez; kargocu süzgeci istemciden alınmaz. Mimar E2/E3: `courierName` toptancı listesinde dolu,
// `Payment.enteredByName` perakendeci yanıtında boş.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CourierCashListView, PaymentListView } from '@b2b/shared';
import { randomUUID } from 'node:crypto';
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
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld } from './order-fixtures';

const NOW = new Date('2026-12-26T09:00:00Z');
const BRANCH = { lat: 40.409264, lng: 49.867092 };

describe('F5.7b kargocu nakdi (mine) izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.7b mine');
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

  async function deliveredWithCash(amount: string) {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    const [order] = await businessRows<{ currency_code: string }>(
      placed.seller.businessId,
      'select currency_code from orders where id = $1',
      [placed.orderId],
    );
    const currency = order?.currency_code ?? 'AZN';
    const res = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    )
      .post(`/api/v1/deliveries/${deliveryId}/delivered`, {
        ...BRANCH,
        cashCollected: { amount, currency },
      })
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { placed, courier, deliveryId, currency };
  }

  it('F5.7b-AC4 kargocu /courier-cash/mine ile yalnız kendi nakdini ve toplamını görür; başka kargocu ve başka toptancı görmez; süzgeç istemciden alınmaz', async () => {
    const a = await deliveredWithCash('30');
    const b = await deliveredWithCash('7.50');
    const sameSellerCourier = await o.courier(a.placed.seller);

    const mine = await (
      await o.w.as(a.placed.seller.businessId, a.courier.userId)
    ).get('/api/v1/courier-cash/mine');
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    const view = mine.body as CourierCashListView;
    expect(view.items).toEqual([
      expect.objectContaining({
        deliveryId: a.deliveryId,
        courierMembershipId: a.courier.membershipId,
        amount: '30.00',
        status: 'held',
      }),
    ]);
    expect(view.items[0]?.courierName).toEqual(expect.any(String));
    expect(view.totals).toEqual([{ amount: '30.00', currency: a.currency }]);

    // Aynı toptancının başka kargocusu boş liste görür.
    const other = await (
      await o.w.as(a.placed.seller.businessId, sameSellerCourier.userId)
    ).get('/api/v1/courier-cash/mine');
    expect(other.status).toBe(200);
    expect((other.body as CourierCashListView).items).toEqual([]);
    expect((other.body as CourierCashListView).totals).toEqual([]);

    // Kargocu süzgeci gönderilemez (422); başka kargocunun kaydına ulaşılamaz.
    const filtered = await (
      await o.w.as(a.placed.seller.businessId, sameSellerCourier.userId)
    ).get(`/api/v1/courier-cash/mine?courierMembershipId=${a.courier.membershipId}`);
    expect(filtered.status).toBe(422);

    // Başka toptancının kargocusu kendi bağlamında yalnız kendi kaydını görür.
    const otherSeller = await (
      await o.w.as(b.placed.seller.businessId, b.courier.userId)
    ).get('/api/v1/courier-cash/mine');
    expect((otherSeller.body as CourierCashListView).items.map((c) => c.deliveryId)).toEqual([
      b.deliveryId,
    ]);
    // Başka toptancının bağlamını taşıyamaz (üyelik yok → 403).
    const crossTenant = await (
      await o.w.as(b.placed.seller.businessId, a.courier.userId)
    ).get('/api/v1/courier-cash/mine');
    expect(crossTenant.status).toBe(403);

    // `delivery.update_own` izni olmayan muhasebe /mine'ı kullanamaz.
    const accountant = await addMember(a.placed.seller.businessId, 'seller_accountant');
    const denied = await (
      await o.w.as(a.placed.seller.businessId, accountant.userId)
    ).get('/api/v1/courier-cash/mine');
    expect(denied.status).toBe(403);

    // Teslim alınınca "held" listeden düşer, handed_over süzgecinde görünür.
    const cashId = view.items[0]?.id ?? '';
    const handed = await (
      await o.w.as(a.placed.seller.businessId, accountant.userId)
    ).post(`/api/v1/courier-cash/${cashId}/hand-over`, {});
    expect(handed.status, JSON.stringify(handed.body)).toBe(200);
    const after = await (
      await o.w.as(a.placed.seller.businessId, a.courier.userId)
    ).get('/api/v1/courier-cash/mine?status=handed_over');
    expect((after.body as CourierCashListView).items.map((c) => c.id)).toEqual([cashId]);
  });

  it('F5.7b Mimar E2/E3: toptancı listesinde courierName ve enteredByName dolu; perakendeci yanıtında enteredByName boş', async () => {
    const a = await deliveredWithCash('12');
    const admin = a.placed.seller.admin.userId;
    const sellerApi = await o.w.as(a.placed.seller.businessId, admin);
    const cash = await sellerApi.get('/api/v1/courier-cash');
    expect(cash.status).toBe(200);
    const [row] = (cash.body as CourierCashListView).items;
    const [courierUser] = await businessRows<{ full_name: string }>(
      a.placed.seller.businessId,
      'select u.full_name from memberships m join users u on u.id = m.user_id where m.id = $1',
      [a.courier.membershipId],
    );
    expect(row?.courierName).toBe(courierUser?.full_name);

    const sellerPayments = await sellerApi.get('/api/v1/payments');
    expect(sellerPayments.status).toBe(200);
    const [sellerPayment] = (sellerPayments.body as PaymentListView).items;
    expect(sellerPayment?.enteredByName).toBe(courierUser?.full_name);

    const buyerApi = await o.w.as(a.placed.who.buyer.businessId, a.placed.who.buyer.admin.userId);
    const buyerPayments = await buyerApi.get('/api/v1/payments');
    expect(buyerPayments.status).toBe(200);
    const items = (buyerPayments.body as PaymentListView).items;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.enteredByName).toBeNull();
      expect(item.enteredByUserId).toBeNull();
    }
  });
});
