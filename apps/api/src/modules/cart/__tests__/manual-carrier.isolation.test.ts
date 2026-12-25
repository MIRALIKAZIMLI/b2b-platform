// F5.5-AC3 / AC5 dış kargo DB bekçileri ve kiracı izolasyonu (US-049; R58, R59; K2 = A; Mimar E1, E2;
// test-strategy §3.2). Veritabanı (app_user, doğrudan SQL, sonunda geri alınır): `preparing`'de stok
// `ship` yalnız dış kargo teslimatı yoldayken; dış kargo satırı firma + takip no ister ve yalnız
// hazırlanan siparişe; kanıt türleri sağlayıcıya bağlı; kanıtsız teslim yok. Uç: başka işletme 404.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DeliveryView } from '@b2b/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { CartWorld, newRegion, runSeeds, seedCategories, TestHttp } from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-25T13:00:00Z');
const CARRIER = { provider: 'manual_carrier', carrierName: 'AzərPoçt', trackingNo: 'AZ987' };

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

/** app_user bağlantısında tek işlem; sonunda geri alınır. Hata kodu döner (başarıda 'ok'). */
async function sqlAs(
  context: { businessId?: string; userId?: string; platform?: boolean },
  work: (client: Client) => Promise<unknown>,
): Promise<string | undefined> {
  const client = await connectAsAppUser();
  try {
    await client.query('begin');
    if (context.platform === true) {
      await client.query("select set_config('app.is_platform', 'true', true)");
    }
    if (context.businessId !== undefined) {
      await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
    }
    if (context.userId !== undefined) {
      await client.query("select set_config('app.user_id', $1, true)", [context.userId]);
    }
    await work(client);
    return 'ok';
  } catch (error) {
    return (error as { code?: string }).code;
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

describe('F5.5-ISO dış kargo bekçileri ve kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.5 izolasyon');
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

  const sellerCtx = (placed: PlacedOrder) => ({
    businessId: placed.seller.businessId,
    userId: placed.seller.admin.userId,
  });
  const buyerCtx = (placed: PlacedOrder) => ({
    businessId: placed.who.buyer.businessId,
    userId: placed.who.buyer.admin.userId,
  });

  const shipSql = (placed: PlacedOrder) =>
    `insert into stock_movements (id, seller_id, warehouse_id, variant_id, type, on_hand_delta,
       reserved_delta, order_id, created_by, created_at)
     values ('${randomUUID()}', '${placed.seller.businessId}', '${placed.warehouseId}',
       '${placed.product.variantId}', 'ship', -48, -48, '${placed.orderId}',
       '${placed.seller.admin.userId}', now())`;
  const manualSql = (
    placed: PlacedOrder,
    options: { id?: string; trackingNo?: string | null; status?: string } = {},
  ) =>
    `insert into deliveries (id, order_id, seller_id, buyer_id, provider, status, carrier_name,
       tracking_no, assigned_at, departed_at, assigned_by, created_at, updated_at)
     values ('${options.id ?? randomUUID()}', '${placed.orderId}', '${placed.seller.businessId}',
       '${placed.who.buyer.businessId}', 'manual_carrier', '${options.status ?? 'in_transit'}',
       'AzərPoçt', ${options.trackingNo === null ? 'null' : `'${options.trackingNo ?? 'AZ1'}'`},
       now(), now(), '${placed.seller.admin.userId}', now(), now())`;
  const proofSql = (
    placed: PlacedOrder,
    deliveryId: string,
    options: { kind?: string; userId?: string; geo?: boolean } = {},
  ) =>
    `insert into delivery_proofs (id, delivery_id, seller_id, buyer_id, kind, geo_lat, geo_lng,
       user_id, reported_at, created_at)
     values ('${randomUUID()}', '${deliveryId}', '${placed.seller.businessId}',
       '${placed.who.buyer.businessId}', '${options.kind ?? 'seller_delivered'}',
       ${options.geo === true ? '40.4, 49.8' : 'null, null'},
       '${options.userId ?? placed.seller.admin.userId}', now(), now())`;

  async function shipped(stock?: string) {
    const placed = await o.preparing(stock === undefined ? {} : { stock });
    const res = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, CARRIER);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return { placed, deliveryId: (res.body as DeliveryView).id };
  }

  it('F5.5-AC3 DB: preparing siparişte ship yalnız dış kargo teslimatı yoldayken; dış kargo satırı takip no ister ve yalnız hazırlanan siparişe; sevk geçişi teslimatsız yok', async () => {
    const placed = await o.preparing({ stock: '100' });
    // R58: teslimatsız `preparing` siparişte ship reddedilir.
    expect(await sqlAs(sellerCtx(placed), (c) => c.query(shipSql(placed)))).toBe('23514');
    // Teslimatsız `preparing → shipped` reddedilir.
    expect(
      await sqlAs(sellerCtx(placed), (c) =>
        c.query(`update orders set status = 'shipped', shipped_at = now() where id = $1`, [
          placed.orderId,
        ]),
      ),
    ).toBe('23514');
    // Takip nosuz ya da `assigned` dış kargo satırı reddedilir (CHECK / bekçi).
    expect(
      await sqlAs(sellerCtx(placed), (c) => c.query(manualSql(placed, { trackingNo: null }))),
    ).toBe('23514');
    expect(
      await sqlAs(sellerCtx(placed), (c) => c.query(manualSql(placed, { trackingNo: ' AZ1' }))),
    ).toBe('23514');
    expect(
      await sqlAs(sellerCtx(placed), (c) => c.query(manualSql(placed, { status: 'assigned' }))),
    ).toBe('23514');
    // Alıcı dış kargo satırı yazamaz.
    expect(await sqlAs(buyerCtx(placed), (c) => c.query(manualSql(placed)))).not.toBe('ok');
    // Sıra doğruysa (teslimat → ship → sevk) geçer (geri alınır).
    expect(
      await sqlAs(sellerCtx(placed), async (c) => {
        await c.query(manualSql(placed));
        await c.query(shipSql(placed));
        await c.query(`update orders set status = 'shipped', shipped_at = now() where id = $1`, [
          placed.orderId,
        ]);
      }),
    ).toBe('ok');

    // Kendi kargocu atanmış (`ready_to_ship`) siparişe dış kargo satırı yok (E2).
    const ready = await o.preparing({ stock: '100' });
    const courier = await o.courier(ready.seller);
    await o.assign(ready, courier.membershipId);
    expect(await sqlAs(sellerCtx(ready), (c) => c.query(manualSql(ready)))).not.toBe('ok');
  });

  it('F5.5-AC3 DB: kanıt türü sağlayıcıya bağlı; seller_delivered konumsuz ve tek; kanıtsız ya da başkasının kanıtıyla teslim yok; iptal deneme istemez', async () => {
    const { placed, deliveryId } = await shipped('100');
    // Dış kargoda `courier_delivered` yok; `seller_delivered` konumlu olamaz; alıcı yazamaz.
    expect(
      await sqlAs(sellerCtx(placed), (c) =>
        c.query(proofSql(placed, deliveryId, { kind: 'courier_delivered' })),
      ),
    ).not.toBe('ok');
    expect(
      await sqlAs(sellerCtx(placed), (c) => c.query(proofSql(placed, deliveryId, { geo: true }))),
    ).toBe('23514');
    expect(
      await sqlAs(buyerCtx(placed), (c) =>
        c.query(proofSql(placed, deliveryId, { userId: placed.who.buyer.admin.userId })),
      ),
    ).toBe('42501');
    // Teslimat başına tek teslim kanıtı (benzersiz indeks).
    expect(
      await sqlAs(sellerCtx(placed), async (c) => {
        await c.query(proofSql(placed, deliveryId));
        await c.query(proofSql(placed, deliveryId));
      }),
    ).toBe('23505');
    const delivered = (c: Awaited<ReturnType<typeof connectAsAppUser>>) =>
      c.query(
        `update deliveries set status = 'delivered_pending', delivered_at = now(),
           auto_confirm_at = now() + interval '1 day' where id = $1`,
        [deliveryId],
      );
    // Kanıtsız teslim reddedilir; kanıtı yazan başka kullanıcıysa da.
    expect(await sqlAs(sellerCtx(placed), delivered)).toBe('42501');
    const other = await o.courier(placed.seller);
    expect(
      await sqlAs(sellerCtx(placed), async (c) => {
        await c.query(proofSql(placed, deliveryId));
        await c.query("select set_config('app.user_id', $1, true)", [other.userId]);
        await delivered(c);
      }),
    ).toBe('42501');
    // Doğru sıra geçer (geri alınır).
    expect(
      await sqlAs(sellerCtx(placed), async (c) => {
        await c.query(proofSql(placed, deliveryId));
        await delivered(c);
        await c.query(`update orders set status = 'delivered_pending_confirmation' where id = $1`, [
          placed.orderId,
        ]);
      }),
    ).toBe('ok');
    // K2 = A: dış kargoda teslimat iptali deneme istemez (geri alınır).
    expect(
      await sqlAs(sellerCtx(placed), (c) =>
        c.query(`update deliveries set status = 'cancelled' where id = $1`, [deliveryId]),
      ),
    ).toBe('ok');

    // Kendi kargocu teslimatında `seller_delivered` yok.
    const own = await o.preparing();
    const courier = await o.courier(own.seller);
    const ownDelivery = await o.assign(own, courier.membershipId);
    expect((await o.departAs(own, ownDelivery, courier.userId)).status).toBe(200);
    expect(await sqlAs(sellerCtx(own), (c) => c.query(proofSql(own, ownDelivery)))).toBe('23514');
  });

  it('F5.5-AC5 başka işletme: dış kargoya verme ve Teslim edildi 404; teslimat ve sipariş değişmez', async () => {
    const { placed, deliveryId } = await shipped();
    const stranger = await o.preparing();
    const api = await o.w.seller$(stranger.seller);
    const carrierDelivered = await api.post(
      `/api/v1/deliveries/${deliveryId}/carrier-delivered`,
      {},
    );
    expect(carrierDelivered.status).toBe(404);
    const foreignOrder = await api.post(`/api/v1/orders/${placed.orderId}/delivery`, CARRIER);
    expect(foreignOrder.status).toBe(404);
    expect(await o.status(placed)).toBe('shipped');
  });
});
