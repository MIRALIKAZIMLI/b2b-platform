// F5.1a-ISO teslimatın kiracı izolasyonu ve kapsamı (R57, R59; US-046 AC4; Mimar V1; test-strategy
// §3.2). Uç: başka kargocunun teslimatı (liste, yola çıkış, sipariş detayı) 404; başka işletme 404.
// Veritabanı (app_user, doğrudan SQL): yabancı satıcı, alıcı ve platform `deliveries` yazamaz;
// bekçiler durum eşleşmesini ve kargocuyu zorlar; DEFINER'lar yalnız taraflara. #117 L1 (AC10).
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DeliveryListView } from '@b2b/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  addMember,
  CartWorld,
  newRegion,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-24T10:00:00Z');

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

describe('F5.1a-ISO teslimat kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.1a izolasyon');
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
  const seller = (placed: PlacedOrder) => ({
    businessId: placed.seller.businessId,
    userId: placed.seller.admin.userId,
  });
  const insertDelivery = (placed: PlacedOrder, membershipId: string, sellerId?: string) =>
    `insert into deliveries (id, order_id, seller_id, buyer_id, provider, courier_membership_id,
       status, assigned_at, created_at, updated_at)
     values ('${randomUUID()}', '${placed.orderId}', '${sellerId ?? placed.seller.businessId}',
       '${placed.who.buyer.businessId}', 'own_courier', '${membershipId}', 'assigned', now(), now(), now())`;

  it('US-046-AC4 başka kargocunun teslimatı: liste, yola çıkış, sipariş detayı 404; kendi atandığı siparişi görür (V1)', async () => {
    const placed = await o.preparing();
    const mineCourier = await o.courier(placed.seller);
    const otherCourier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, mineCourier.membershipId);

    const other = await o.w.as(placed.seller.businessId, otherCourier.userId);
    const list = await other.get('/api/v1/deliveries/mine');
    expect(list.status).toBe(200);
    expect((list.body as { items: unknown[] }).items).toEqual([]);
    const depart = await o.departAs(placed, deliveryId, otherCourier.userId);
    expect(depart.status).toBe(404);
    expect(code(depart.body)).toBe('NOT_FOUND');
    expect((await other.get(`/api/v1/orders/${placed.orderId}`)).status).toBe(404);
    const otherOrders = await other.get('/api/v1/orders');
    expect((otherOrders.body as { items: unknown[] }).items).toEqual([]);
    expect(await o.status(placed)).toBe('ready_to_ship');

    // V1: atanan kargocu siparişi (satırlar ve fiyatlar dahil) görür; listede yalnız o.
    const own = await o.w.as(placed.seller.businessId, mineCourier.userId);
    const detail = await own.get(`/api/v1/orders/${placed.orderId}`);
    expect(detail.status, JSON.stringify(detail.body)).toBe(200);
    expect((detail.body as { items: unknown[] }).items.length).toBeGreaterThan(0);
    const ownOrders = (await own.get('/api/v1/orders')).body as { items: { id: string }[] };
    expect(ownOrders.items.map((item) => item.id)).toEqual([placed.orderId]);
  });

  it('US-046-AC4 başka işletme: atama, yola çıkış, listeler 404 / boş', async () => {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const stranger = await o.preparing();
    const strangerApi = await o.w.seller$(stranger.seller);

    const assign = await strangerApi.post(`/api/v1/orders/${placed.orderId}/delivery`, {
      provider: 'own_courier',
      courierMembershipId: stranger.seller.admin.membershipId,
    });
    expect(assign.status).toBe(404);
    const depart = await strangerApi.post(`/api/v1/deliveries/${deliveryId}/depart`, {});
    expect(depart.status).toBe(404);
    const list = (await strangerApi.get('/api/v1/deliveries')).body as DeliveryListView;
    expect(list.items.map((d) => d.id)).not.toContain(deliveryId);
    const mine = (await strangerApi.get('/api/v1/deliveries/mine')).body as DeliveryListView;
    expect(mine.items).toEqual([]);
    // Perakendeci teslimat uçlarına izinsiz (seller yeteneği / izin yok): 403.
    const buyerApi = await o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId);
    expect((await buyerApi.get('/api/v1/deliveries/mine')).status).toBe(403);
    expect((await buyerApi.post(`/api/v1/deliveries/${deliveryId}/depart`, {})).status).toBe(403);
  });

  it('US-046-AC4 DB: yabancı satıcı, alıcı ve platform deliveries yazamaz; yabancı satıcı göremez', async () => {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const stranger = await o.preparing();
    // Yabancı satıcı bu siparişe kendi adına ya da sahibi adına teslimat ekleyemez.
    expect(
      await sqlAs(seller(stranger), (c) =>
        c.query(
          insertDelivery(placed, stranger.seller.admin.membershipId, stranger.seller.businessId),
        ),
      ),
    ).toBe('23503');
    expect(
      await sqlAs(seller(stranger), (c) => c.query(insertDelivery(placed, courier.membershipId))),
    ).toBe('42501');
    // Alıcı ve platform eklenemez (politika yok).
    expect(
      await sqlAs(
        { businessId: placed.who.buyer.businessId, userId: placed.who.buyer.admin.userId },
        (c) => c.query(insertDelivery(placed, courier.membershipId)),
      ),
    ).toBe('42501');
    expect(
      await sqlAs({ platform: true }, (c) => c.query(insertDelivery(placed, courier.membershipId))),
    ).toBe('42501');

    const deliveryId = await o.assign(placed, courier.membershipId);
    let seen: unknown[] = ['x'];
    let updated = -1;
    expect(
      await sqlAs(seller(stranger), async (c) => {
        seen = (await c.query('select id from deliveries where id = $1', [deliveryId])).rows;
        updated =
          (await c.query(`update deliveries set status = 'in_transit' where id = $1`, [deliveryId]))
            .rowCount ?? -1;
      }),
    ).toBe('ok');
    expect(seen).toEqual([]);
    expect(updated).toBe(0);
    // Alıcı okur; F5.3a'dan beri yalnız onay/itiraz geçişini güncelleyebilir (bekçi), başka kolon 23514.
    let buyerSeen: unknown[] = [];
    const buyer = {
      businessId: placed.who.buyer.businessId,
      userId: placed.who.buyer.admin.userId,
    };
    expect(
      await sqlAs(buyer, async (c) => {
        buyerSeen = (await c.query('select id from deliveries where id = $1', [deliveryId])).rows;
      }),
    ).toBe('ok');
    expect(buyerSeen).toHaveLength(1);
    expect(
      await sqlAs(buyer, (c) =>
        c.query(`update deliveries set departed_at = now() where id = $1`, [deliveryId]),
      ),
    ).toBe('23514');
    // Silme izni yok.
    expect(
      await sqlAs(seller(placed), (c) =>
        c.query('delete from deliveries where id = $1', [deliveryId]),
      ),
    ).toBe('42501');
  });

  it('F5.1a-GRD bekçiler: hazırlanmamış siparişe teslimat, teslimatsız sevke hazır, kargocu olmayanın yola çıkışı reddedilir', async () => {
    const approved = await o.place();
    await o.approve(approved);
    const courier = await o.courier(approved.seller);
    expect(
      await sqlAs(seller(approved), (c) => c.query(insertDelivery(approved, courier.membershipId))),
    ).toBe('23514');

    await o.prepare(approved);
    // Teslimat olmadan sipariş `ready_to_ship` olamaz.
    expect(
      await sqlAs(seller(approved), (c) =>
        c.query(`update orders set status = 'ready_to_ship' where id = $1`, [approved.orderId]),
      ),
    ).toBe('23514');
    // Uygun olmayan üye (Muhasebe şablonu delivery.update_own taşımaz) bekçide de reddedilir.
    const accountant = await addMember(approved.seller.businessId, 'seller_accountant');
    expect(
      await sqlAs(seller(approved), (c) =>
        c.query(insertDelivery(approved, accountant.membershipId)),
      ),
    ).toBe('23514');

    const deliveryId = await o.assign(approved, courier.membershipId);
    // Toptancı admini (kargocu değil) teslimatı yola çıkaramaz; sipariş de sevk edilemez.
    expect(
      await sqlAs(seller(approved), (c) =>
        c.query(`update deliveries set status = 'in_transit', departed_at = now() where id = $1`, [
          deliveryId,
        ]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs(seller(approved), (c) =>
        c.query(`update orders set status = 'shipped', shipped_at = now() where id = $1`, [
          approved.orderId,
        ]),
      ),
    ).toBe('42501');
    // Kargocu bile önce sipariş, sonra teslimat sırasıyla yazamaz (teslimat `in_transit` değil).
    const asCourier = { businessId: approved.seller.businessId, userId: courier.userId };
    expect(
      await sqlAs(asCourier, (c) =>
        c.query(`update orders set status = 'shipped', shipped_at = now() where id = $1`, [
          approved.orderId,
        ]),
      ),
    ).toBe('42501');
    // Yola çıkışta başka kolon değişmez; geçersiz geçiş reddedilir.
    expect(
      await sqlAs(asCourier, (c) =>
        c.query(
          `update deliveries set status = 'in_transit', departed_at = now(), assigned_at = now() - interval '1 day' where id = $1`,
          [deliveryId],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(asCourier, (c) =>
        c.query(`update deliveries set status = 'delivered_pending' where id = $1`, [deliveryId]),
      ),
    ).toBe('23514');
    // Doğru sıra (teslimat → sipariş) kargocuda geçer.
    expect(
      await sqlAs(asCourier, async (c) => {
        await c.query(
          `update deliveries set status = 'in_transit', departed_at = now() where id = $1`,
          [deliveryId],
        );
        await c.query(`update orders set status = 'shipped', shipped_at = now() where id = $1`, [
          approved.orderId,
        ]);
      }),
    ).toBe('ok');
  });

  it('F5.1a-ISO DEFINER: kargocu adları üçüncü işletmeye boş, platforma 42501; uygunluk yalnız kendi bağlamında', async () => {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const stranger = await o.preparing();

    let rows: unknown[] = ['x'];
    expect(
      await sqlAs(seller(stranger), async (c) => {
        rows = (await c.query('select * from delivery_courier_names($1)', [[deliveryId]])).rows;
      }),
    ).toBe('ok');
    expect(rows).toEqual([]);
    let buyerRows: unknown[] = [];
    expect(
      await sqlAs({ businessId: placed.who.buyer.businessId }, async (c) => {
        buyerRows = (await c.query('select * from delivery_courier_names($1)', [[deliveryId]]))
          .rows;
      }),
    ).toBe('ok');
    expect(buyerRows).toHaveLength(1);
    expect(
      await sqlAs({ platform: true }, (c) =>
        c.query('select * from delivery_courier_names($1)', [[deliveryId]]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs(seller(stranger), (c) =>
        c.query('select delivery_courier_user($1, $2)', [
          placed.seller.businessId,
          courier.membershipId,
        ]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs({ platform: true }, (c) => c.query('select * from delivery_couriers()')),
    ).toBe('42501');
    let couriers: { membership_id: string }[] = [];
    expect(
      await sqlAs(seller(stranger), async (c) => {
        couriers = (await c.query<{ membership_id: string }>('select * from delivery_couriers()'))
          .rows;
      }),
    ).toBe('ok');
    expect(couriers.map((row) => row.membership_id)).not.toContain(courier.membershipId);
    const tooMany = Array.from({ length: 101 }, () => randomUUID());
    expect(
      await sqlAs(seller(placed), (c) =>
        c.query('select * from delivery_courier_names($1)', [tooMany]),
      ),
    ).toBe('22023');
  });

  it('F5.1a-AC10 gerekçesiz alıcı iptali (geçmiş notu boş) DB bekçisinde reddedilir; gerekçeli geçer', async () => {
    const placed = await o.place();
    const buyer = {
      businessId: placed.who.buyer.businessId,
      userId: placed.who.buyer.admin.userId,
    };
    const cancel = `update orders set status = 'cancelled', cancelled_at = now() where id = '${placed.orderId}'`;
    const history = (note: string | null) =>
      `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status, to_status,
         actor_user_id, actor_type, note, created_at)
       values ('${randomUUID()}', '${placed.orderId}', '${placed.seller.businessId}',
         '${placed.who.buyer.businessId}', 'submitted', 'cancelled', '${buyer.userId}', 'user',
         ${note === null ? 'null' : `'${note}'`}, now())`;
    for (const note of [null, '   ']) {
      expect(
        await sqlAs(buyer, async (c) => {
          await c.query(cancel);
          await c.query(history(note));
        }),
        String(note),
      ).toBe('23514');
    }
    expect(
      await sqlAs(buyer, async (c) => {
        await c.query(cancel);
        await c.query(history('Səhv sifariş'));
      }),
    ).toBe('ok');
    // Uçtan da gerekçe zorunlu (uygulama kuralı değişmedi).
    const res = await o.cancelAs(buyer.businessId, buyer.userId, placed.orderId, {});
    expect(res.status).toBe(422);
  });
});
