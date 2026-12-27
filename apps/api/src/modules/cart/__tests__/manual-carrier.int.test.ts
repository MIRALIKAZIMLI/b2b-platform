// F5.5 manuel dış kargo (kart docs/tasks/F5.5.md; US-049; state-machines §3–§4; R58, R59; kullanıcı
// kararları K1 = A, K2 = A; Mimar E1–E4). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user.
// DB bekçileri ve kiracı izolasyonu manual-carrier.isolation dosyasında. Sipariş fikstürü F5.1a ile ortak.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DeliveryView, OrderDetailView } from '@b2b/shared';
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
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-25T12:00:00Z');
const HOUR = 3_600_000;
const CARRIER = { provider: 'manual_carrier', carrierName: 'AzərPoçt', trackingNo: 'AZ123456789' };

describe('F5.5 manuel dış kargo (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.5 dış kargo');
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

  async function shipManualAs(
    placed: PlacedOrder,
    body: object = CARRIER,
    userId = placed.seller.admin.userId,
  ) {
    return await (
      await o.w.as(placed.seller.businessId, userId)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, body);
  }

  async function shipped(stock?: string) {
    const placed = await o.preparing(stock === undefined ? {} : { stock });
    const res = await shipManualAs(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return { placed, deliveryId: (res.body as DeliveryView).id };
  }

  async function carrierDeliveredAs(
    placed: PlacedOrder,
    deliveryId: string,
    userId = placed.seller.admin.userId,
    key?: string,
  ) {
    const req = (await o.w.as(placed.seller.businessId, userId)).post(
      `/api/v1/deliveries/${deliveryId}/carrier-delivered`,
      {},
    );
    return await (key === undefined ? req : req.set('Idempotency-Key', key));
  }

  async function detailAs(businessId: string, userId: string, orderId: string) {
    const res = await (await o.w.as(businessId, userId)).get(`/api/v1/orders/${orderId}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as OrderDetailView;
  }

  async function movements(placed: PlacedOrder) {
    return await businessRows<{ type: string; on_hand_delta: string; reserved_delta: string }>(
      placed.seller.businessId,
      `select type, on_hand_delta::text, reserved_delta::text from stock_movements
        where order_id = $1 order by created_at, id`,
      [placed.orderId],
    );
  }

  async function events(type: string, aggregateId: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and aggregate_id = $2
        order by payload->>'userId'`,
      [type, aggregateId],
    );
  }

  it('US-049-AC1 preparing siparişte firma + takip no: teslimat manual_carrier/in_transit, sipariş shipped, stok ship bir kez, geçmiş, order.shipped, audit', async () => {
    const placed = await o.preparing({ stock: '100' });
    const approver = await addMember(placed.who.buyer.businessId, 'buyer_business_admin');
    const res = await shipManualAs(placed, {
      ...CARRIER,
      carrierName: '  AzərPoçt ',
      trackingNo: ' AZ123456789  ',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = res.body as DeliveryView;
    expect(view).toMatchObject({
      provider: 'manual_carrier',
      status: 'in_transit',
      orderStatus: 'shipped',
      courierName: null,
      courierMembershipId: null,
      carrierName: 'AzərPoçt',
      trackingNo: 'AZ123456789',
      assignedAt: NOW.toISOString(),
      departedAt: NOW.toISOString(),
    });
    const [row] = await businessRows<Record<string, unknown>>(
      placed.seller.businessId,
      `select provider, status, carrier_name, tracking_no, courier_membership_id, departed_at, assigned_by
         from deliveries where id = $1`,
      [view.id],
    );
    expect(row).toEqual({
      provider: 'manual_carrier',
      status: 'in_transit',
      carrier_name: 'AzərPoçt',
      tracking_no: 'AZ123456789',
      courier_membership_id: null,
      departed_at: NOW,
      assigned_by: placed.seller.admin.userId,
    });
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
      from_status: 'preparing',
      to_status: 'shipped',
      actor_user_id: placed.seller.admin.userId,
      actor_type: 'user',
      note: null,
    });
    // E4: bildirim aynı (`order.shipped`; yükte firma/takip no yok).
    const expected = [placed.who.buyer.admin.userId, approver.userId].sort();
    expect((await events('order.shipped', placed.orderId)).map((e) => e.payload)).toEqual(
      expected.map((userId) => ({
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId,
      })),
    );
    const [audit] = await businessRows<{ action: string; after: unknown }>(
      placed.seller.businessId,
      `select action, after from audit_logs where target_type = 'delivery' and target_id = $1`,
      [view.id],
    );
    expect(audit).toEqual({
      action: 'delivery.shipped_manual',
      after: { orderId: placed.orderId, provider: 'manual_carrier' },
    });
    // Toptancı teslimat listesinde sağlayıcı ve firma.
    const list = await (await o.w.seller$(placed.seller)).get('/api/v1/deliveries');
    const item = (list.body as { items: DeliveryView[] }).items.find((i) => i.id === view.id);
    expect(item).toMatchObject({ provider: 'manual_carrier', carrierName: 'AzərPoçt' });
  });

  it('US-049-AC1 miktarsız modda stok hareketi yok; boş / 100 karakterden uzun firma veya takip no 422', async () => {
    const placed = await o.preparing();
    for (const bad of [
      { ...CARRIER, carrierName: '   ' },
      { ...CARRIER, trackingNo: '' },
      { ...CARRIER, trackingNo: 'x'.repeat(101) },
      { provider: 'manual_carrier', carrierName: 'AzərPoçt' },
    ]) {
      const res = await shipManualAs(placed, bad);
      expect(res.status, JSON.stringify(bad)).toBe(422);
      expect(code(res.body)).toBe('VALIDATION_FAILED');
    }
    expect(await o.status(placed)).toBe('preparing');
    const res = await shipManualAs(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await movements(placed)).toEqual([]);
    expect(await o.status(placed)).toBe('shipped');
  });

  it('F6.2-AC5 Teslim edildi aynı işlemde audit delivery.carrier_delivered yazar (after yalnız sipariş; US-057 AC1)', async () => {
    const { placed, deliveryId } = await shipped();
    const res = await carrierDeliveredAs(placed, deliveryId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = await businessRows<Record<string, unknown>>(
      placed.seller.businessId,
      `select actor_type, actor_user_id, business_id, after from audit_logs
        where action = 'delivery.carrier_delivered' and target_id = $1`,
      [deliveryId],
    );
    expect(rows).toEqual([
      {
        actor_type: 'user',
        actor_user_id: placed.seller.admin.userId,
        business_id: placed.seller.businessId,
        after: { orderId: placed.orderId },
      },
    ]);
  });

  it('US-049-AC2 Teslim edildi: kanıt seller_delivered, delivered_pending_confirmation, auto_confirm_at = sunucu zamanı + ayar, şube onaylayıcılarına order.delivered_pending', async () => {
    const { placed, deliveryId } = await shipped();
    const approver = await addMember(placed.who.buyer.businessId, 'buyer_business_admin');
    const res = await carrierDeliveredAs(placed, deliveryId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const autoConfirmAt = new Date(NOW.getTime() + 48 * HOUR).toISOString();
    expect(res.body as DeliveryView).toMatchObject({
      id: deliveryId,
      status: 'delivered_pending',
      orderStatus: 'delivered_pending_confirmation',
      deliveredAt: NOW.toISOString(),
      autoConfirmAt,
      locationMismatch: false,
      distanceM: null,
    });
    const proofs = await businessRows<Record<string, unknown>>(
      placed.seller.businessId,
      `select kind, file_id, geo_lat, distance_m, user_id, reported_at, created_at
         from delivery_proofs where delivery_id = $1`,
      [deliveryId],
    );
    expect(proofs).toEqual([
      {
        kind: 'seller_delivered',
        file_id: null,
        geo_lat: null,
        distance_m: null,
        user_id: placed.seller.admin.userId,
        reported_at: NOW,
        created_at: NOW,
      },
    ]);
    expect(await o.status(placed)).toBe('delivered_pending_confirmation');
    expect((await o.history(placed)).at(-1)).toEqual({
      from_status: 'shipped',
      to_status: 'delivered_pending_confirmation',
      actor_user_id: placed.seller.admin.userId,
      actor_type: 'user',
      note: null,
    });
    const expected = [placed.who.buyer.admin.userId, approver.userId].sort();
    expect((await events('order.delivered_pending', placed.orderId)).map((e) => e.payload)).toEqual(
      expected.map((userId) => ({
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId,
        hours: 48,
      })),
    );
  });

  it('F5.5-AC4 geçersiz geçişler: ikinci gönderim 409 (stok bir kez); ready_to_ship siparişte dış kargo 409; own_courier teslimatta Teslim edildi 409; ikinci Teslim edildi 409, aynı anahtar aynı yanıt; kargocu iki uca 403', async () => {
    const { placed, deliveryId } = await shipped('100');
    const again = await shipManualAs(placed);
    expect(again.status).toBe(409);
    expect(code(again.body)).toBe('INVALID_STATE_TRANSITION');
    expect((await movements(placed)).filter((m) => m.type === 'ship')).toHaveLength(1);

    // E2: kargocu atanmış siparişi dış kargoya çevirmek yok.
    const ready = await o.preparing();
    const courier = await o.courier(ready.seller);
    const ownDelivery = await o.assign(ready, courier.membershipId);
    const switched = await shipManualAs(ready);
    expect(switched.status).toBe(409);
    expect(code(switched.body)).toBe('INVALID_STATE_TRANSITION');
    expect(await o.status(ready)).toBe('ready_to_ship');

    // Kendi kargocu teslimatında toptancının "Teslim edildi"si yok (yolda da olsa).
    expect((await o.departAs(ready, ownDelivery, courier.userId)).status).toBe(200);
    const own = await carrierDeliveredAs(ready, ownDelivery);
    expect(own.status).toBe(409);
    expect(code(own.body)).toBe('INVALID_STATE_TRANSITION');
    expect(await o.status(ready)).toBe('shipped');

    // Kargocu (delivery.update_own, delivery.assign yok) iki uca 403.
    const ownCourier = await o.courier(placed.seller);
    expect((await shipManualAs(await o.preparing(), CARRIER, ownCourier.userId)).status).toBe(403);
    expect((await carrierDeliveredAs(placed, deliveryId, ownCourier.userId)).status).toBe(403);
    // Dış kargo teslimatı kargocunun "Teslim ettim" / "edilemedi" uçlarında görünmez (404).
    const courierApi = await o.w.as(placed.seller.businessId, ownCourier.userId);
    const viaCourier = await courierApi
      .post(`/api/v1/deliveries/${deliveryId}/delivered`, {})
      .set('Idempotency-Key', randomUUID());
    expect(viaCourier.status).toBe(404);

    const key = randomUUID();
    const first = await carrierDeliveredAs(placed, deliveryId, placed.seller.admin.userId, key);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await carrierDeliveredAs(placed, deliveryId, placed.seller.admin.userId, key);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const second = await carrierDeliveredAs(placed, deliveryId);
    expect(second.status).toBe(409);
    expect(code(second.body)).toBe('INVALID_STATE_TRANSITION');
    const proofs = await businessRows(
      placed.seller.businessId,
      'select id from delivery_proofs where delivery_id = $1',
      [deliveryId],
    );
    expect(proofs).toHaveLength(1);
    // Onay bekleyen sipariş dış kargo iptaline de kapalı.
    const late = await o.cancelAs(
      placed.seller.businessId,
      placed.seller.admin.userId,
      placed.orderId,
    );
    expect(late.status).toBe(409);
  });

  it('F5.5-AC5 kapsam: delivery.assign warehouse üyesi yalnız kendi deposunun siparişi (aksi 404); perakendeci 403', async () => {
    const placed = await o.preparing({ stock: '100' });
    const api = await o.w.seller$(placed.seller);
    const other = await api.post('/api/v1/warehouses', { name: 'İkinci anbar' });
    expect(other.status, JSON.stringify(other.body)).toBe(201);
    const keeper = await addMember(placed.seller.businessId, 'seller_warehouse');
    const setKeeperWarehouse = (warehouseId: string) =>
      platformRows('update memberships set warehouse_id = $2 where id = $1', [
        keeper.membershipId,
        warehouseId,
      ]);
    await setKeeperWarehouse((other.body as { id: string }).id);
    const denied = await shipManualAs(placed, CARRIER, keeper.userId);
    expect(denied.status).toBe(404);
    expect(code(denied.body)).toBe('NOT_FOUND');

    await setKeeperWarehouse(placed.warehouseId);
    const res = await shipManualAs(placed, CARRIER, keeper.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const deliveryId = (res.body as DeliveryView).id;

    await setKeeperWarehouse((other.body as { id: string }).id);
    expect((await carrierDeliveredAs(placed, deliveryId, keeper.userId)).status).toBe(404);
    await setKeeperWarehouse(placed.warehouseId);

    const buyerApi = await o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId);
    expect(
      (await buyerApi.post(`/api/v1/deliveries/${deliveryId}/carrier-delivered`, {})).status,
    ).toBe(403);
    expect((await carrierDeliveredAs(placed, deliveryId, keeper.userId)).status).toBe(200);
  });

  it('F5.5-AC6 K1 = A: perakendeci sipariş detayında firma ve takip no; K2 = A: dış kargodaki yoldaki sipariş gerekçeyle iptal, deneme şartı yok, stok return, teslimat cancelled', async () => {
    const { placed, deliveryId } = await shipped('100');
    const buyerView = await detailAs(
      placed.who.buyer.businessId,
      placed.who.buyer.admin.userId,
      placed.orderId,
    );
    expect(buyerView.delivery).toMatchObject({
      id: deliveryId,
      provider: 'manual_carrier',
      carrierName: 'AzərPoçt',
      trackingNo: 'AZ123456789',
      courierName: null,
    });
    expect(buyerView.delivery).not.toHaveProperty('locationMismatch');

    const noReason = await o.cancelAs(
      placed.seller.businessId,
      placed.seller.admin.userId,
      placed.orderId,
      {},
    );
    expect(noReason.status).toBe(422);
    const res = await o.cancelAs(
      placed.seller.businessId,
      placed.seller.admin.userId,
      placed.orderId,
      { reason: 'Kargo geri qaytardı' },
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.status(placed)).toBe('cancelled');
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '0.000' });
    expect(
      (await movements(placed)).map((m) => [m.type, m.on_hand_delta, m.reserved_delta]),
    ).toEqual([
      ['reserve', '0.000', '48.000'],
      ['ship', '-48.000', '-48.000'],
      ['return', '48.000', '0.000'],
    ]);
    const [delivery] = await businessRows<{ status: string }>(
      placed.seller.businessId,
      'select status from deliveries where id = $1',
      [deliveryId],
    );
    expect(delivery?.status).toBe('cancelled');
    expect((await o.history(placed)).at(-1)).toMatchObject({
      from_status: 'shipped',
      to_status: 'cancelled',
      note: 'Kargo geri qaytardı',
    });
    // Kargocu yok: kargocu bildirimi gitmez.
    expect(await events('delivery.cancelled', deliveryId)).toEqual([]);
  });
});
