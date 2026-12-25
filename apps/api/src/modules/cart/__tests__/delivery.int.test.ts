// F5.1a teslimat çekirdeği (kart docs/tasks/F5.1a.md; state-machines §3–§4; US-046, US-039 AC3;
// R57–R59, R68; kullanıcı kararları S1 = A, S7 = A; Mimar V2, V3, E2). Gerçek PostgreSQL; uygulama
// bağlantısı RLS'e tabi app_user. Kiracı izolasyonu delivery.isolation, eşzamanlılık
// delivery.concurrency dosyasında. Sipariş fikstürü F4.5 ile ortak (cart/__tests__, modül sınırı).
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type {
  CourierDeliveryListView,
  CourierListView,
  DeliveryListView,
  DeliveryView,
  OrderDetailView,
  OrderListView,
} from '@b2b/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-24T09:00:00Z');

describe('F5.1a teslimat çekirdeği (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.1a teslimat');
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

  async function deliveryRow(placed: PlacedOrder) {
    const [row] = await businessRows<{
      id: string;
      provider: string;
      status: string;
      courier_membership_id: string | null;
      assigned_at: Date;
      departed_at: Date | null;
    }>(
      placed.seller.businessId,
      `select id, provider, status, courier_membership_id, assigned_at, departed_at
         from deliveries where order_id = $1`,
      [placed.orderId],
    );
    return row;
  }

  async function events(type: string, aggregateId: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and aggregate_id = $2
        order by payload->>'userId'`,
      [type, aggregateId],
    );
  }

  async function movements(placed: PlacedOrder) {
    return await businessRows<{ type: string; on_hand_delta: string; reserved_delta: string }>(
      placed.seller.businessId,
      `select type, on_hand_delta::text, reserved_delta::text from stock_movements
        where order_id = $1 order by created_at, id`,
      [placed.orderId],
    );
  }

  async function mine(placed: PlacedOrder, userId: string, query = '') {
    const res = await (
      await o.w.as(placed.seller.businessId, userId)
    ).get(`/api/v1/deliveries/mine${query}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as CourierDeliveryListView;
  }

  it('US-046-AC1 preparing siparişe kargocu atanır: deliveries own_courier/assigned, sipariş ready_to_ship, geçmiş satırı, kargocuya bildirim', async () => {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const res = await o.assignAs(placed, courier.membershipId);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = res.body as DeliveryView;
    expect(view).toMatchObject({
      provider: 'own_courier',
      status: 'assigned',
      orderId: placed.orderId,
      orderStatus: 'ready_to_ship',
      courierMembershipId: courier.membershipId,
      assignedAt: NOW.toISOString(),
      departedAt: null,
      buyerId: placed.who.buyer.businessId,
    });
    expect(typeof view.courierName).toBe('string');

    expect(await deliveryRow(placed)).toMatchObject({
      id: view.id,
      provider: 'own_courier',
      status: 'assigned',
      courier_membership_id: courier.membershipId,
    });
    expect(await o.status(placed)).toBe('ready_to_ship');
    expect((await o.history(placed)).at(-1)).toEqual({
      from_status: 'preparing',
      to_status: 'ready_to_ship',
      actor_user_id: placed.seller.admin.userId,
      actor_type: 'user',
      note: null,
    });
    expect((await events('delivery.assigned', view.id)).map((e) => e.payload)).toEqual([
      {
        deliveryId: view.id,
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        userId: courier.userId,
      },
    ]);
    const [audit] = await businessRows<{ action: string; after: unknown }>(
      placed.seller.businessId,
      `select action, after from audit_logs where target_type = 'delivery' and target_id = $1`,
      [view.id],
    );
    expect(audit).toEqual({
      action: 'delivery.assigned',
      after: { orderId: placed.orderId, courierMembershipId: courier.membershipId },
    });

    // Sipariş detayı ve listesi teslimat özetini taşır (iki taraf; alıcı kargocu adını görür).
    for (const [businessId, userId] of [
      [placed.seller.businessId, placed.seller.admin.userId],
      [placed.who.buyer.businessId, placed.who.buyer.admin.userId],
    ] as const) {
      const api = await o.w.as(businessId, userId);
      const detail = await api.get(`/api/v1/orders/${placed.orderId}`);
      expect(detail.status, JSON.stringify(detail.body)).toBe(200);
      // F5.2a: teslim/deneme alanları iki tarafa; V7 konum alanları yalnız toptancıya.
      const sellerSide = businessId === placed.seller.businessId;
      expect((detail.body as OrderDetailView).delivery).toEqual({
        id: view.id,
        provider: 'own_courier',
        status: 'assigned',
        courierName: view.courierName,
        assignedAt: NOW.toISOString(),
        departedAt: null,
        deliveredAt: null,
        autoConfirmAt: null,
        attemptCount: 0,
        photoUrl: null,
        ...(sellerSide ? { locationMismatch: false, distanceM: null } : {}),
      });
      const list = await api.get('/api/v1/orders');
      const row = (list.body as OrderListView).items.find((item) => item.id === placed.orderId);
      expect(row?.delivery?.id).toBe(view.id);
    }
  });

  it('US-046-AC2 US-039-AC3 yola çıktım: shipped, shipped_at, ship hareketi rezervasyon kadar (on_hand ve reserved düşer), perakendeci alıcılarına order.shipped', async () => {
    const placed = await o.preparing({ stock: '100' });
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '48.000' });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const approver = await addMember(placed.who.buyer.businessId, 'buyer_business_admin');

    const res = await o.departAs(placed, deliveryId, courier.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body as DeliveryView).toMatchObject({
      id: deliveryId,
      status: 'in_transit',
      orderStatus: 'shipped',
      departedAt: NOW.toISOString(),
    });
    expect(await deliveryRow(placed)).toMatchObject({ status: 'in_transit', departed_at: NOW });
    const [order] = await businessRows<{ status: string; shipped_at: Date | null }>(
      placed.seller.businessId,
      'select status, shipped_at from orders where id = $1',
      [placed.orderId],
    );
    expect(order).toEqual({ status: 'shipped', shipped_at: NOW });
    expect(await o.stock(placed)).toEqual({ on_hand: '52.000', reserved: '0.000' });
    expect(
      (await movements(placed)).map((m) => [m.type, m.on_hand_delta, m.reserved_delta]),
    ).toEqual([
      ['reserve', '0.000', '48.000'],
      ['ship', '-48.000', '-48.000'],
    ]);
    expect((await o.history(placed)).at(-1)).toEqual({
      from_status: 'ready_to_ship',
      to_status: 'shipped',
      actor_user_id: courier.userId,
      actor_type: 'user',
      note: null,
    });
    // V13: gönderen + şube onaylayıcıları (kapsam dahil; `order_decision_recipients`).
    const expected = [placed.who.buyer.admin.userId, approver.userId].sort();
    expect((await events('order.shipped', placed.orderId)).map((e) => e.payload)).toEqual(
      expected.map((userId) => ({
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId,
      })),
    );

    // İkinci "Yola çıktım" 409; tek ship hareketi.
    const again = await o.departAs(placed, deliveryId, courier.userId);
    expect(again.status).toBe(409);
    expect(code(again.body)).toBe('INVALID_STATE_TRANSITION');
    expect(await movements(placed)).toHaveLength(2);
  });

  it('US-046-AC2 miktarsız modda yola çıkışta stok hareketi yok', async () => {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const res = await o.departAs(placed, deliveryId, courier.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.status(placed)).toBe('shipped');
    expect(await movements(placed)).toEqual([]);
  });

  it('US-046-AC3 kargocu listesi yalnız kendi teslim edilmemiş teslimatları; adres, telefon, tutar = total (S1 = A); arşivli perakendecide iletişim boş', async () => {
    const placed = await o.preparing({ qty: '3' });
    const courier = await o.courier(placed.seller);
    const other = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    // Aynı toptancının başka kargocuya atanmış siparişi listede görünmez.
    const second = { ...placed, orderId: await o.submit(placed.who, placed.product.caseId, '1') };
    await o.approve(second);
    await o.prepare(second);
    const foreignId = await o.assign(second, other.membershipId);

    const [order] = await businessRows<{
      number: string;
      total: string;
      currency_code: string;
      delivery_snapshot: Record<string, unknown>;
    }>(
      placed.seller.businessId,
      'select number, total::text, currency_code, delivery_snapshot from orders where id = $1',
      [placed.orderId],
    );
    const [buyer] = await platformRows<{ legal_name: string }>(
      'select legal_name from businesses where id = $1',
      [placed.who.buyer.businessId],
    );
    const list = await mine(placed, courier.userId);
    expect(list.items).toEqual([
      {
        id: deliveryId,
        status: 'assigned',
        orderId: placed.orderId,
        orderNumber: order?.number,
        buyerName: buyer?.legal_name,
        branchName: order?.delivery_snapshot.branchName,
        addressLine: order?.delivery_snapshot.addressLine,
        regionId: order?.delivery_snapshot.regionId ?? null,
        geoLat: order?.delivery_snapshot.geoLat ?? null,
        geoLng: order?.delivery_snapshot.geoLng ?? null,
        contactName: order?.delivery_snapshot.contactName,
        contactPhone: order?.delivery_snapshot.contactPhone,
        amountToCollect: order?.total,
        currency: order?.currency_code,
        assignedAt: NOW.toISOString(),
        departedAt: null,
        requireDeliveryPhoto: false,
      },
    ]);
    expect(list.items.map((item) => item.id)).not.toContain(foreignId);
    expect(order?.total).toBe('30.00');
    expect(typeof list.items[0]?.contactPhone).toBe('string');

    // Yola çıkınca da listede (teslim edilmedi); süzgeç durumla.
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    expect(
      (await mine(placed, courier.userId, '?status=in_transit')).items.map((i) => i.id),
    ).toEqual([deliveryId]);
    expect((await mine(placed, courier.userId, '?status=assigned')).items).toEqual([]);
    const bad = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    ).get('/api/v1/deliveries/mine?status=delivered_pending');
    expect(bad.status).toBe(422);

    // R52: arşivlenen perakendecide iletişim boş; adres kalır.
    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      placed.who.buyer.businessId,
    ]);
    const [item] = (await mine(placed, courier.userId)).items;
    expect(item).toMatchObject({ contactName: null, contactPhone: null });
    expect(item?.addressLine).toBe(order?.delivery_snapshot.addressLine);
  });

  it('F5.1a-AC6 approved siparişe ship DB bekçisinde reddedilir; preparing ve ready_to_ship kabul', async () => {
    const placed = await o.place({ stock: '100' });
    await o.approve(placed);
    const insert = `insert into stock_movements (id, seller_id, warehouse_id, variant_id, type,
        on_hand_delta, reserved_delta, order_id, created_by, created_at)
      values ($1, $2, $3, $4, 'ship', -1, -1, $5, $6, now())`;
    const attempt = async () => {
      const client = await connectAsAppUser();
      try {
        await client.query('begin');
        await client.query("select set_config('app.business_id', $1, true)", [
          placed.seller.businessId,
        ]);
        await client.query("select set_config('app.user_id', $1, true)", [
          placed.seller.admin.userId,
        ]);
        await client.query(insert, [
          randomUUID(),
          placed.seller.businessId,
          placed.warehouseId,
          placed.product.variantId,
          placed.orderId,
          placed.seller.admin.userId,
        ]);
        return 'ok';
      } catch (error) {
        return (error as { code?: string }).code;
      } finally {
        await client.query('rollback').catch(() => undefined);
        await client.end();
      }
    };
    expect(await attempt()).toBe('23514');
    await o.prepare(placed);
    expect(await attempt()).toBe('ok');
    await o.assign(placed, (await o.courier(placed.seller)).membershipId);
    expect(await attempt()).toBe('ok');
  });

  it('F5.1a-AC7 kargocu uygun değil 422 (başka işletme, pasif, izinsiz); manual_carrier 422; sipariş değişmez', async () => {
    const placed = await o.preparing();
    const stranger = await newSeller(o.w.region);
    const removed = await o.courier(placed.seller);
    await platformRows(`update memberships set status = 'removed' where id = $1`, [
      removed.membershipId,
    ]);
    const accountant = await addMember(placed.seller.businessId, 'seller_accountant');
    for (const membershipId of [
      stranger.admin.membershipId,
      removed.membershipId,
      accountant.membershipId,
      randomUUID(),
    ]) {
      const res = await o.assignAs(placed, membershipId);
      expect(res.status, membershipId).toBe(422);
      expect(code(res.body)).toBe('COURIER_NOT_ELIGIBLE');
    }
    const manual = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, {
      provider: 'manual_carrier',
      carrierName: 'Azərpoçt',
      trackingNo: 'AZ123',
    });
    expect(manual.status).toBe(422);
    expect(code(manual.body)).toBe('DELIVERY_PROVIDER_NOT_AVAILABLE');
    expect(await o.status(placed)).toBe('preparing');
    expect(await deliveryRow(placed)).toBeUndefined();

    // İşletme Admini de `delivery.update_own` taşır (şablon): kendine atanabilir (V2: rol değil izin).
    expect((await o.assignAs(placed, placed.seller.admin.membershipId)).status).toBe(201);
  });

  it('F5.1a-AC7 approved (hazırlanmamış) siparişe atama 409; Depo Sorumlusu başka deponun siparişine 404, kendi deposununkine atar', async () => {
    const approved = await o.place({ stock: '100' });
    await o.approve(approved);
    const courier = await o.courier(approved.seller);
    const early = await o.assignAs(approved, courier.membershipId);
    expect(early.status).toBe(409);
    expect(code(early.body)).toBe('INVALID_STATE_TRANSITION');

    await o.prepare(approved);
    const api = await o.w.seller$(approved.seller);
    const other = await api.post('/api/v1/warehouses', { name: 'İkinci anbar' });
    expect(other.status, JSON.stringify(other.body)).toBe(201);
    const keeper = await addMember(approved.seller.businessId, 'seller_warehouse');
    const setKeeperWarehouse = (warehouseId: string) =>
      platformRows('update memberships set warehouse_id = $2 where id = $1', [
        keeper.membershipId,
        warehouseId,
      ]);
    await setKeeperWarehouse((other.body as { id: string }).id);
    const denied = await o.assignAs(approved, courier.membershipId, keeper.userId);
    expect(denied.status).toBe(404);
    expect(code(denied.body)).toBe('NOT_FOUND');
    await setKeeperWarehouse(approved.warehouseId);
    expect((await o.assignAs(approved, courier.membershipId, keeper.userId)).status).toBe(201);

    // Kargocu (delivery.assign yok) atayamaz: 403.
    const self = await o.assignAs(approved, courier.membershipId, courier.userId);
    expect(self.status).toBe(403);
  });

  it('F5.1a-AC7 yeniden atama assigned iken çalışır (eski kargocu listeden düşer, audit), ekipten çıkarılan kargocu yola çıkamaz; in_transit iken 409', async () => {
    const placed = await o.preparing();
    const first = await o.courier(placed.seller);
    const second = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, first.membershipId);

    // Mimar notu 3: atanan kargocu ekipten çıkarılırsa yola çıkamaz; yeniden atama açık kalır.
    await platformRows(`update memberships set status = 'removed' where id = $1`, [
      first.membershipId,
    ]);
    const blocked = await o.departAs(placed, deliveryId, first.userId);
    expect(blocked.status).toBe(403);
    expect(await o.status(placed)).toBe('ready_to_ship');

    const res = await o.assignAs(placed, second.membershipId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body as DeliveryView).toMatchObject({
      id: deliveryId,
      status: 'assigned',
      courierMembershipId: second.membershipId,
      orderStatus: 'ready_to_ship',
    });
    const [audit] = await businessRows<{ before: unknown; after: unknown }>(
      placed.seller.businessId,
      `select before, after from audit_logs where action = 'delivery.reassigned' and target_id = $1`,
      [deliveryId],
    );
    expect(audit).toEqual({
      before: { courierMembershipId: first.membershipId },
      after: { courierMembershipId: second.membershipId },
    });
    expect((await events('delivery.assigned', deliveryId)).map((e) => e.payload.userId)).toEqual(
      [first.userId, second.userId].sort(),
    );
    // Aynı kargocuyla tekrar: değişiklik yok (200, yeni olay yok).
    expect((await o.assignAs(placed, second.membershipId)).status).toBe(200);
    expect(await events('delivery.assigned', deliveryId)).toHaveLength(2);

    // Eski kargocu ekibe geri dönse de teslimat artık onun değil: 404.
    await platformRows(`update memberships set status = 'active' where id = $1`, [
      first.membershipId,
    ]);
    expect((await mine(placed, first.userId)).items).toEqual([]);
    expect((await o.departAs(placed, deliveryId, first.userId)).status).toBe(404);
    expect((await mine(placed, second.userId)).items.map((i) => i.id)).toEqual([deliveryId]);

    expect((await o.departAs(placed, deliveryId, second.userId)).status).toBe(200);
    const late = await o.assignAs(placed, first.membershipId);
    expect(late.status).toBe(409);
    expect(code(late.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('F5.1a-AC9 bağlantısı iptal edilmiş preparing sipariş atanır ve yola çıkar (R68)', async () => {
    const placed = await o.preparing({ stock: '100' });
    const cancelled = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/connections/${placed.connectionId}/cancel`, { reason: 'other', confirm: true });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(await o.status(placed)).toBe('preparing');
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    expect(await o.status(placed)).toBe('shipped');
    expect(await o.stock(placed)).toEqual({ on_hand: '52.000', reserved: '0.000' });
  });

  it('F5.1a-LIST toptancı listesi ve kargocu seçici: delivery.view kapsamı, süzgeç, telefon yok', async () => {
    const placed = await o.preparing({ stock: '100' });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const api = await o.w.seller$(placed.seller);

    const couriers = await api.get('/api/v1/deliveries/couriers');
    expect(couriers.status, JSON.stringify(couriers.body)).toBe(200);
    const items = (couriers.body as CourierListView).items;
    expect(items.map((c) => c.membershipId)).toEqual(
      expect.arrayContaining([courier.membershipId, placed.seller.admin.membershipId]),
    );
    for (const item of items)
      expect(Object.keys(item).sort()).toEqual(['fullName', 'membershipId']);

    const list = await api.get(`/api/v1/deliveries?courierMembershipId=${courier.membershipId}`);
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect((list.body as DeliveryListView).items.map((d) => d.id)).toEqual([deliveryId]);
    expect(
      ((await api.get('/api/v1/deliveries?status=in_transit')).body as DeliveryListView).items,
    ).toEqual([]);

    // Depo Sorumlusu yalnız kendi deposunun siparişlerinin teslimatlarını görür.
    const keeper = await addMember(placed.seller.businessId, 'seller_warehouse');
    const keeperApi = await o.w.as(placed.seller.businessId, keeper.userId);
    expect(((await keeperApi.get('/api/v1/deliveries')).body as DeliveryListView).items).toEqual(
      [],
    );
    await platformRows('update memberships set warehouse_id = $2 where id = $1', [
      keeper.membershipId,
      placed.warehouseId,
    ]);
    expect(
      ((await keeperApi.get('/api/v1/deliveries')).body as DeliveryListView).items.map((d) => d.id),
    ).toEqual([deliveryId]);

    // Kargocu toptancı listesini göremez (delivery.view yok): 403.
    const courierApi = await o.w.as(placed.seller.businessId, courier.userId);
    expect((await courierApi.get('/api/v1/deliveries')).status).toBe(403);
    expect((await courierApi.get('/api/v1/deliveries/couriers')).status).toBe(403);
  });

  it('F5.1a-SUB salt-okunur abonelik atamayı ve yola çıkışı engellemez (E3)', async () => {
    const placed = await o.preparing();
    const updated = await platformRows(
      `update subscriptions set status = 'read_only' where business_id = $1 returning id`,
      [placed.seller.businessId],
    );
    expect(updated).toHaveLength(1);
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
  });
});
