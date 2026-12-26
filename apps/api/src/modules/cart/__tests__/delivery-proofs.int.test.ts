// F5.2a teslim ettim / teslim edilemedi / yoldaki siparişin iptali (kart docs/tasks/F5.2a.md;
// state-machines §3–§4; US-047; SF-06; R58–R61, R69; kullanıcı kararı S2 = B; Mimar V5–V8, V13,
// E3–E6; ADR-0025). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Kiracı izolasyonu ve
// DB bekçileri delivery-proofs.isolation dosyasında. Sipariş fikstürü F4.5/F5.1a ile ortak.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CourierDeliveryListView, DeliveryView, OrderDetailView } from '@b2b/shared';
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

const NOW = new Date('2026-12-25T09:00:00Z');
const HOUR = 3_600_000;
/** Bakü merkezinde bir şube konumu (numeric(9,6)). */
const BRANCH = { lat: 40.409264, lng: 49.867092 };

describe('F5.2a teslim kanıtı ve iptal yolları (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let clock: FixedClock;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.2a teslim');
    const cats = await seedCategories();
    redis = createTestRedis();
    clock = new FixedClock(NOW);
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: clock },
      ],
    });
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), NOW);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const code = (body: unknown) => (body as { code: string }).code;

  interface InTransit {
    readonly placed: PlacedOrder;
    readonly courier: { userId: string; membershipId: string };
    readonly deliveryId: string;
  }

  /** Hazırlanan sipariş → kargocu → yola çıktı. `branchGeo` verilirse şubenin konumu siparişten önce yazılır. */
  async function inTransit(
    options: { stock?: string; branchGeo?: { lat: number; lng: number } | null } = {},
  ): Promise<InTransit> {
    const who = await o.readyBuyer();
    const geo = options.branchGeo === undefined ? BRANCH : options.branchGeo;
    if (geo !== null) {
      await businessRows(
        who.buyer.businessId,
        'update branches set geo_lat = $2, geo_lng = $3 where id = $1',
        [who.branchId, geo.lat.toFixed(6), geo.lng.toFixed(6)],
      );
    }
    const placed = await o.preparing({
      who,
      ...(options.stock === undefined ? {} : { stock: options.stock }),
    });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const departed = await o.departAs(placed, deliveryId, courier.userId);
    expect(departed.status, JSON.stringify(departed.body)).toBe(200);
    return { placed, courier, deliveryId };
  }

  async function deliveredAs(
    t: InTransit,
    body: object,
    key: string = randomUUID(),
    userId = t.courier.userId,
  ) {
    return await (
      await o.w.as(t.placed.seller.businessId, userId)
    )
      .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, body)
      .set('Idempotency-Key', key);
  }

  async function failedAs(t: InTransit, body: object = { reason: 'closed' }) {
    return await (
      await o.w.as(t.placed.seller.businessId, t.courier.userId)
    ).post(`/api/v1/deliveries/${t.deliveryId}/failed`, body);
  }

  async function cancelAs(placed: PlacedOrder, reason: string | null = 'Mal geri döndü') {
    return await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/cancel`, reason === null ? {} : { reason });
  }

  async function detailAs(businessId: string, userId: string, orderId: string) {
    const res = await (await o.w.as(businessId, userId)).get(`/api/v1/orders/${orderId}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as OrderDetailView;
  }

  async function deliveryRow(t: InTransit) {
    const [row] = await businessRows<{
      status: string;
      delivered_at: Date | null;
      auto_confirm_at: Date | null;
      location_mismatch: boolean;
    }>(
      t.placed.seller.businessId,
      'select status, delivered_at, auto_confirm_at, location_mismatch from deliveries where id = $1',
      [t.deliveryId],
    );
    return row;
  }

  async function proofs(t: InTransit) {
    return await businessRows<{
      kind: string;
      file_id: string | null;
      geo_lat: string | null;
      geo_lng: string | null;
      distance_m: number | null;
      user_id: string;
      reported_at: Date;
      created_at: Date;
    }>(
      t.placed.seller.businessId,
      `select kind, file_id, geo_lat::text, geo_lng::text, distance_m, user_id, reported_at, created_at
         from delivery_proofs where delivery_id = $1`,
      [t.deliveryId],
    );
  }

  async function attempts(t: InTransit) {
    return await businessRows<{ reason: string; note: string | null; user_id: string }>(
      t.placed.seller.businessId,
      'select reason, note, user_id from delivery_attempts where delivery_id = $1 order by created_at, id',
      [t.deliveryId],
    );
  }

  async function events(type: string, aggregateId: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and aggregate_id = $2
        order by payload->>'userId'`,
      [type, aggregateId],
    );
  }

  async function movements(placed: PlacedOrder) {
    return await businessRows<{
      type: string;
      warehouse_id: string;
      on_hand_delta: string;
      reserved_delta: string;
    }>(
      placed.seller.businessId,
      `select type, warehouse_id, on_hand_delta::text, reserved_delta::text from stock_movements
        where order_id = $1 order by created_at, id`,
      [placed.orderId],
    );
  }

  /** Toptancının `files` satırı (doğrudan; yükleme akışı F1.10 testlerinde). */
  async function insertFile(
    businessId: string,
    createdBy: string,
    purpose: 'delivery_photo' | 'product_image',
    status: 'ready' | 'pending' = 'ready',
  ): Promise<string> {
    const id = randomUUID();
    await platformRows(
      `insert into files (id, owner_business_id, purpose, bucket, object_key, content_type,
                          size_bytes, status, created_by)
       values ($1, $2, $3, 'private', $4, 'image/jpeg', 1024, $5, $6)`,
      [id, businessId, purpose, `${businessId}/${purpose}/${id}.jpg`, status, createdBy],
    );
    return id;
  }

  async function requirePhoto(sellerId: string, value: boolean) {
    await businessRows(
      sellerId,
      'update seller_profiles set require_delivery_photo = $2 where business_id = $1',
      [sellerId, value],
    );
  }

  it('US-047-AC1 teslim ettim: kanıt, delivered_pending_confirmation, auto_confirm_at = teslim + ayar, şube onaylayıcılarına order.delivered_pending', async () => {
    const t = await inTransit();
    const approver = await addMember(t.placed.who.buyer.businessId, 'buyer_business_admin');
    const res = await deliveredAs(t, BRANCH);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const autoConfirmAt = new Date(NOW.getTime() + 48 * HOUR).toISOString();
    expect(res.body as DeliveryView).toMatchObject({
      id: t.deliveryId,
      status: 'delivered_pending',
      orderStatus: 'delivered_pending_confirmation',
      deliveredAt: NOW.toISOString(),
      autoConfirmAt,
      attemptCount: 0,
      locationMismatch: false,
      distanceM: 0,
    });
    expect(await deliveryRow(t)).toEqual({
      status: 'delivered_pending',
      delivered_at: NOW,
      auto_confirm_at: new Date(autoConfirmAt),
      location_mismatch: false,
    });
    expect(await proofs(t)).toEqual([
      {
        kind: 'courier_delivered',
        file_id: null,
        geo_lat: BRANCH.lat.toFixed(6),
        geo_lng: BRANCH.lng.toFixed(6),
        distance_m: 0,
        user_id: t.courier.userId,
        reported_at: NOW,
        created_at: NOW,
      },
    ]);
    expect(await o.status(t.placed)).toBe('delivered_pending_confirmation');
    expect((await o.history(t.placed)).at(-1)).toEqual({
      from_status: 'shipped',
      to_status: 'delivered_pending_confirmation',
      actor_user_id: t.courier.userId,
      actor_type: 'user',
      note: null,
    });
    // E6: yalnız şubenin `cart.approve` onaylayıcıları; süre ayardan (48).
    const expected = [t.placed.who.buyer.admin.userId, approver.userId].sort();
    const sent = await events('order.delivered_pending', t.placed.orderId);
    expect(sent.map((e) => e.payload)).toEqual(
      expected.map((userId) => ({
        orderId: t.placed.orderId,
        sellerId: t.placed.seller.businessId,
        buyerId: t.placed.who.buyer.businessId,
        userId,
        hours: 48,
      })),
    );
    // Sipariş detayı: otomatik onay anı iki tarafa.
    const buyerView = await detailAs(
      t.placed.who.buyer.businessId,
      t.placed.who.buyer.admin.userId,
      t.placed.orderId,
    );
    expect(buyerView.autoConfirmAt).toBe(autoConfirmAt);
    expect(buyerView.delivery).toMatchObject({ deliveredAt: NOW.toISOString(), autoConfirmAt });
    // Kargocunun "Bugün" listesinden düşer (teslim edilmemişler).
    const mine = await (
      await o.w.as(t.placed.seller.businessId, t.courier.userId)
    ).get('/api/v1/deliveries/mine');
    expect((mine.body as CourierDeliveryListView).items.map((i) => i.id)).not.toContain(
      t.deliveryId,
    );
  });

  it('US-047-AC1 çevrimdışı teslim: delivered_at bildirilen an; auto_confirm_at sunucu kayıt anından (F5.3a-AC11)', async () => {
    const t = await inTransit();
    const reported = new Date(NOW.getTime() - 2 * HOUR);
    const res = await deliveredAs(t, { ...BRANCH, deliveredAt: reported.toISOString() });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await deliveryRow(t)).toMatchObject({
      delivered_at: reported,
      // F5.3a (Mimar kararı, #125 notu): 48 saat telefon saatinden değil, sunucu kayıt anından.
      auto_confirm_at: new Date(NOW.getTime() + 48 * HOUR),
    });
    expect(await proofs(t)).toMatchObject([{ reported_at: reported, created_at: NOW }]);
  });

  it('US-047-AC2 fotoğraf zorunluyken fotoğrafsız 422; başka işletmenin / yanlış amaçlı / hazır olmayan dosyası 422; geçerli fotoğraf iki tarafa okuma adresiyle', async () => {
    const t = await inTransit();
    const seller = t.placed.seller;
    await requirePhoto(seller.businessId, true);
    try {
      const missing = await deliveredAs(t, BRANCH);
      expect(missing.status).toBe(422);
      expect(code(missing.body)).toBe('DELIVERY_PHOTO_REQUIRED');

      const other = await inTransit();
      const foreign = await insertFile(
        other.placed.seller.businessId,
        other.placed.seller.admin.userId,
        'delivery_photo',
      );
      const wrongPurpose = await insertFile(
        seller.businessId,
        seller.admin.userId,
        'product_image',
      );
      const pending = await insertFile(
        seller.businessId,
        seller.admin.userId,
        'delivery_photo',
        'pending',
      );
      for (const photoFileId of [foreign, wrongPurpose, pending]) {
        const res = await deliveredAs(t, { ...BRANCH, photoFileId });
        expect(res.status, JSON.stringify(res.body)).toBe(422);
        expect(code(res.body)).toBe('DELIVERY_PHOTO_INVALID');
      }
      expect(await proofs(t)).toEqual([]);
      expect((await deliveryRow(t))?.status).toBe('in_transit');

      const photo = await insertFile(seller.businessId, t.courier.userId, 'delivery_photo');
      const ok = await deliveredAs(t, { ...BRANCH, photoFileId: photo });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect((await proofs(t))[0]?.file_id).toBe(photo);
      for (const [businessId, userId] of [
        [seller.businessId, seller.admin.userId],
        [t.placed.who.buyer.businessId, t.placed.who.buyer.admin.userId],
      ] as const) {
        const view = await detailAs(businessId, userId, t.placed.orderId);
        expect(typeof view.delivery?.photoUrl).toBe('string');
      }
    } finally {
      await requirePhoto(seller.businessId, false);
    }
  });

  it('US-047-AC3 300 m üstü ya da GPS yok → location_mismatch; toptancı mesafeyi görür, alıcı görmez; şube konumu yoksa işaret yok', async () => {
    // ~311 m kuzey (0.0028° enlem).
    const far = await inTransit();
    const farPoint = { lat: BRANCH.lat + 0.0028, lng: BRANCH.lng };
    expect((await deliveredAs(far, farPoint)).status).toBe(200);
    const sellerView = await detailAs(
      far.placed.seller.businessId,
      far.placed.seller.admin.userId,
      far.placed.orderId,
    );
    expect(sellerView.delivery?.locationMismatch).toBe(true);
    expect(sellerView.delivery?.distanceM).toBeGreaterThan(300);
    expect(sellerView.delivery?.distanceM).toBeLessThan(320);
    const buyerBody = await (
      await o.w.as(far.placed.who.buyer.businessId, far.placed.who.buyer.admin.userId)
    ).get(`/api/v1/orders/${far.placed.orderId}`);
    const buyerDelivery = (buyerBody.body as OrderDetailView).delivery;
    expect(buyerDelivery).not.toHaveProperty('locationMismatch');
    expect(buyerDelivery).not.toHaveProperty('distanceM');
    // 🔒 Ham konum hiçbir tarafın yanıtında yok.
    expect(JSON.stringify(buyerBody.body)).not.toContain(farPoint.lat.toFixed(6));
    expect(JSON.stringify(sellerView)).not.toContain(farPoint.lat.toFixed(6));

    const noGps = await inTransit();
    expect((await deliveredAs(noGps, {})).status).toBe(200);
    expect(await deliveryRow(noGps)).toMatchObject({ location_mismatch: true });
    expect((await proofs(noGps))[0]).toMatchObject({ geo_lat: null, distance_m: null });

    const noBranchGeo = await inTransit({ branchGeo: null });
    expect((await deliveredAs(noBranchGeo, farPoint)).status).toBe(200);
    expect(await deliveryRow(noBranchGeo)).toMatchObject({ location_mismatch: false });
    expect((await proofs(noBranchGeo))[0]).toMatchObject({ distance_m: null });
  });

  it('US-047-AC4 teslim edilemedi: shipped kalır, deneme kaydı, toptancının onay yetkilileri + atayana bildirim (konum yükte yok)', async () => {
    const t = await inTransit();
    const manager = await addMember(t.placed.seller.businessId, 'seller_sales_manager');
    const res = await failedAs(t, {
      reason: 'not_reachable',
      note: 'Telefon cavab vermir',
      lat: 40.1,
      lng: 49.1,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body as DeliveryView).toMatchObject({
      status: 'in_transit',
      orderStatus: 'shipped',
      attemptCount: 1,
    });
    expect(await o.status(t.placed)).toBe('shipped');
    expect(await attempts(t)).toEqual([
      { reason: 'not_reachable', note: 'Telefon cavab vermir', user_id: t.courier.userId },
    ]);
    // V13: `orders.approve` yetkilileri (admin, satış müdürü) + atayan (admin); tek kez.
    const sent = await events('delivery.failed', t.deliveryId);
    expect(sent.map((e) => e.payload.userId)).toEqual(
      [t.placed.seller.admin.userId, manager.userId].sort(),
    );
    for (const event of sent) {
      expect(Object.keys(event.payload).sort()).toEqual(
        ['deliveryId', 'orderId', 'sellerId', 'userId'].sort(),
      );
    }
    // İkinci deneme ayrı kayıt (E4).
    expect((await failedAs(t)).status).toBe(200);
    expect(await attempts(t)).toHaveLength(2);

    // Yola çıkmamış teslimatta "teslim edilemedi" 409.
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const early = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    ).post(`/api/v1/deliveries/${deliveryId}/failed`, { reason: 'closed' });
    expect(early.status).toBe(409);
    expect(code(early.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('F5.2a-AC5 deliveredAt 24 saatten eski / tolerans üstü ileri → 422; tolerans içi kabul; aynı Idempotency-Key tek kanıt; farklı anahtarla ikinci 409', async () => {
    const t = await inTransit();
    const old = await deliveredAs(t, {
      deliveredAt: new Date(NOW.getTime() - 24 * HOUR - 1000).toISOString(),
    });
    expect(old.status).toBe(422);
    expect(code(old.body)).toBe('DELIVERY_TIMESTAMP_TOO_OLD');
    const future = await deliveredAs(t, {
      deliveredAt: new Date(NOW.getTime() + 6 * 60_000).toISOString(),
    });
    expect(future.status).toBe(422);
    expect(code(future.body)).toBe('DELIVERY_TIMESTAMP_IN_FUTURE');
    expect(await proofs(t)).toEqual([]);

    const key = randomUUID();
    const body = { ...BRANCH, deliveredAt: new Date(NOW.getTime() + 4 * 60_000).toISOString() };
    const first = await deliveredAs(t, body, key);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await deliveredAs(t, body, key);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(await proofs(t)).toHaveLength(1);
    const again = await deliveredAs(t, body);
    expect(again.status).toBe(409);
    expect(code(again.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('F5.2a-AC5 eşzamanlı iki "Teslim ettim" (farklı anahtar): biri 200, diğeri 409; tek kanıt', async () => {
    const t = await inTransit();
    const results = await Promise.all([deliveredAs(t, BRANCH), deliveredAs(t, BRANCH)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await proofs(t)).toHaveLength(1);
  });

  it('F5.2a-AC7 ready_to_ship iptali → teslimat cancelled, release; kargocuya delivery.cancelled, alıcıya order.cancelled', async () => {
    const placed = await o.preparing({ stock: '100' });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '48.000' });
    const res = await cancelAs(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.status(placed)).toBe('cancelled');
    const [row] = await businessRows<{ status: string }>(
      placed.seller.businessId,
      'select status from deliveries where id = $1',
      [deliveryId],
    );
    expect(row?.status).toBe('cancelled');
    expect(await o.stock(placed)).toEqual({ on_hand: '100.000', reserved: '0.000' });
    expect((await movements(placed)).map((m) => m.type)).toEqual(['reserve', 'release']);
    expect((await o.history(placed)).at(-1)).toMatchObject({
      from_status: 'ready_to_ship',
      to_status: 'cancelled',
      note: 'Mal geri döndü',
    });
    expect((await events('delivery.cancelled', deliveryId)).map((e) => e.payload)).toEqual([
      {
        deliveryId,
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        userId: courier.userId,
      },
    ]);
    expect((await events('order.cancelled', placed.orderId)).length).toBeGreaterThan(0);
    // İptal edilen teslimata yola çıkılamaz.
    const depart = await o.departAs(placed, deliveryId, courier.userId);
    expect(depart.status).toBe(409);
  });

  it('F5.2a-AC7 shipped iptali: denemesiz 409; denemeliyse cancelled + return (aynı depo, ship kadar); teslim sonrası 409; gerekçesiz 422', async () => {
    const t = await inTransit({ stock: '100' });
    expect(await o.stock(t.placed)).toEqual({ on_hand: '52.000', reserved: '0.000' });
    const blocked = await cancelAs(t.placed);
    expect(blocked.status).toBe(409);
    expect(code(blocked.body)).toBe('ORDER_CANCEL_NOT_ALLOWED');
    expect(await o.status(t.placed)).toBe('shipped');

    expect((await failedAs(t)).status).toBe(200);
    const noReason = await cancelAs(t.placed, null);
    expect(noReason.status).toBe(422);
    const res = await cancelAs(t.placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.status(t.placed)).toBe('cancelled');
    expect((await deliveryRow(t))?.status).toBe('cancelled');
    expect(await o.stock(t.placed)).toEqual({ on_hand: '100.000', reserved: '0.000' });
    const moves = await movements(t.placed);
    expect(moves.map((m) => [m.type, m.on_hand_delta, m.reserved_delta])).toEqual([
      ['reserve', '0.000', '48.000'],
      ['ship', '-48.000', '-48.000'],
      ['return', '48.000', '0.000'],
    ]);
    expect(moves.at(-1)?.warehouse_id).toBe(t.placed.warehouseId);
    expect((await o.history(t.placed)).at(-1)).toMatchObject({
      from_status: 'shipped',
      to_status: 'cancelled',
      actor_user_id: t.placed.seller.admin.userId,
    });

    // Teslim edilmiş (onay bekleyen) sipariş iptal edilemez.
    const done = await inTransit();
    expect((await deliveredAs(done, BRANCH)).status).toBe(200);
    const late = await cancelAs(done.placed);
    expect(late.status).toBe(409);
    expect(code(late.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('F5.2a-AC7 miktarsız modda yoldaki siparişin iptali stok hareketi yazmaz', async () => {
    const t = await inTransit();
    expect((await failedAs(t)).status).toBe(200);
    expect((await cancelAs(t.placed)).status).toBe(200);
    expect(await movements(t.placed)).toEqual([]);
  });

  // F5.7a: kapıda tahsilat açıldı (R66); geçersiz nakit (sipariş dışı para birimi) hâlâ hiçbir şey yazmaz.
  it('F5.2a-AC9 geçersiz cashCollected → 422, hiçbir şey yazılmaz', async () => {
    const t = await inTransit();
    const res = await deliveredAs(t, {
      ...BRANCH,
      cashCollected: { amount: '10.00', currency: 'XXX' },
    });
    expect(res.status).toBe(422);
    expect(code(res.body)).toBe('VALIDATION_FAILED');
    expect(await proofs(t)).toEqual([]);
    expect((await deliveryRow(t))?.status).toBe('in_transit');
    expect(await o.status(t.placed)).toBe('shipped');
    expect(await events('order.delivered_pending', t.placed.orderId)).toEqual([]);
  });

  it('F5.2a-AC10 pasif kullanıcı kargocu 422; yeniden atamada eski kargocuya delivery.unassigned; mine assigned_at sırası', async () => {
    const placed = await o.preparing();
    const locked = await o.courier(placed.seller);
    await platformRows("update users set status = 'locked' where id = $1", [locked.userId]);
    const refused = await o.assignAs(placed, locked.membershipId);
    expect(refused.status).toBe(422);
    expect(code(refused.body)).toBe('COURIER_NOT_ELIGIBLE');

    const first = await o.courier(placed.seller);
    const second = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, first.membershipId);
    const moved = await o.assignAs(placed, second.membershipId);
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect((await events('delivery.unassigned', deliveryId)).map((e) => e.payload)).toEqual([
      {
        deliveryId,
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        userId: first.userId,
      },
    ]);
    const [row] = await businessRows<{ assigned_by: string | null }>(
      placed.seller.businessId,
      'select assigned_by from deliveries where id = $1',
      [deliveryId],
    );
    expect(row?.assigned_by).toBe(placed.seller.admin.userId);

    // Müfettiş #122 N1: liste atama sırasıyla (en eski önce); imleç sayfalaması aynı sırada.
    const a = await o.preparing();
    const b = { ...a, orderId: await o.submit(a.who, a.product.caseId, '1') };
    await o.approve(b);
    await o.prepare(b);
    const courierA = await addMember(a.seller.businessId, 'seller_courier');
    try {
      clock.set(new Date(NOW.getTime() + 60_000));
      const idA = await o.assign(a, courierA.membershipId);
      clock.set(new Date(NOW.getTime() + 120_000));
      const idB = await o.assign(b, courierA.membershipId);
      const api = await o.w.as(a.seller.businessId, courierA.userId);
      const all = (await api.get('/api/v1/deliveries/mine')).body as CourierDeliveryListView;
      expect(all.items.map((i) => i.id)).toEqual([idA, idB]);
      const page1 = (await api.get('/api/v1/deliveries/mine?limit=1'))
        .body as CourierDeliveryListView;
      expect(page1.items.map((i) => i.id)).toEqual([idA]);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = (
        await api.get(`/api/v1/deliveries/mine?limit=1&cursor=${page1.nextCursor ?? ''}`)
      ).body as CourierDeliveryListView;
      expect(page2.items.map((i) => i.id)).toEqual([idB]);
      expect(page2.nextCursor).toBeNull();
    } finally {
      clock.set(NOW);
    }
  });

  it("US-047-AC2 mine requireDeliveryPhoto toptancı ayarını yansıtır (F5.2b; kargocu 422'den önce bilir)", async () => {
    const t = await inTransit();
    const api = await o.w.as(t.placed.seller.businessId, t.courier.userId);
    const row = async () =>
      ((await api.get('/api/v1/deliveries/mine')).body as CourierDeliveryListView).items.find(
        (item) => item.id === t.deliveryId,
      );
    expect((await row())?.requireDeliveryPhoto).toBe(false);
    await requirePhoto(t.placed.seller.businessId, true);
    try {
      expect((await row())?.requireDeliveryPhoto).toBe(true);
    } finally {
      await requirePhoto(t.placed.seller.businessId, false);
    }
  });

  it('F5.2b-AC2 /failed aynı Idempotency-Key ile iki kez → aynı yanıt, tek deneme kaydı ve tek bildirim; farklı anahtar ayrı deneme', async () => {
    const t = await inTransit();
    const api = await o.w.as(t.placed.seller.businessId, t.courier.userId);
    const key = randomUUID();
    const body = { reason: 'other', note: 'Qapı bağlıdır' };
    const post = async (k: string) =>
      await api.post(`/api/v1/deliveries/${t.deliveryId}/failed`, body).set('Idempotency-Key', k);
    const first = await post(key);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await post(key);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(await attempts(t)).toHaveLength(1);
    const notified = (await events('delivery.failed', t.deliveryId)).length;
    expect(notified).toBeGreaterThan(0);

    const other = await post(randomUUID());
    expect(other.status).toBe(200);
    expect(await attempts(t)).toHaveLength(2);
    expect((other.body as DeliveryView).attemptCount).toBe(2);
    expect((await events('delivery.failed', t.deliveryId)).length).toBe(notified * 2);
  });
});
