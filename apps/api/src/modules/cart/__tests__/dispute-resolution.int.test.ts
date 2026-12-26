// F5.4 itiraz çözümü (kart docs/tasks/F5.4.md; US-048 AC4; state-machines §3–§5; R59, R63; V11;
// S4 = A; K1 = A; Mimar E1–E7). Gerçek PostgreSQL + Redis; uygulama bağlantısı RLS'e tabi app_user.
// Fikstür F5.3a gibi gerçek saatten ~50 saat geride kurulur; itiraz süresi dolmadan açılır, çözüm
// süreye bağlı değildir. Doğrudan SQL bekçileri ve kiracı izolasyonu dispute-resolution.isolation'da.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type OrderDetailView,
  orderTotals,
  SETTING_DEFINITIONS,
  type SettingKey,
} from '@b2b/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { OpsMetricsWriter, ScheduledJobRunner } from '../../../core/ops-metrics';
import { OutboxWriter } from '../../../core/outbox';
import { REDIS_CLIENT, type RedisLockClient } from '../../../infrastructure/redis';
import { AutoConfirmJob, DeliveryConfirmationService, DeliveryRepository } from '../../delivery';
import type { SettingsService } from '../../settings';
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

// Eşzamanlı çözüm gerçek paralel işlem ister (setup-env havuzu tek bağlantı yapar).
process.env.DB_POOL_MAX = '6';

const HOUR = 3_600_000;
const PAST = new Date(Math.floor((Date.now() - 50 * HOUR) / 60_000) * 60_000);
const BRANCH = { lat: 40.409264, lng: 49.867092 };

const noLock: RedisLockClient = {
  set: () => Promise.resolve('OK'),
  eval: () => Promise.resolve(0),
};

describe('F5.4 itiraz çözümü (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let clock: FixedClock;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.4 çözüm');
    const cats = await seedCategories();
    redis = createTestRedis();
    clock = new FixedClock(PAST);
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: clock },
      ],
    });
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), PAST);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const code = (body: unknown) => (body as { code: string }).code;

  interface Disputed {
    readonly placed: PlacedOrder;
    readonly deliveryId: string;
    readonly itemId: string;
    readonly qtyApproved: string;
    readonly total: string;
  }

  /** Hazırlanan sipariş → kargocu → teslim ettim → perakendeci itiraz etti (süre dolmadan). */
  async function disputed(qty = '4'): Promise<Disputed> {
    clock.set(PAST);
    const placed = await o.preparing({ qty, stock: '100' });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    const delivered = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    ).post(`/api/v1/deliveries/${deliveryId}/delivered`, BRANCH);
    expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);
    clock.set(new Date(PAST.getTime() + HOUR));
    const res = await (
      await o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId)
    ).post(`/api/v1/orders/${placed.orderId}/dispute`, {
      type: 'missing',
      description: 'Bir koli çatışmır',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = res.body as OrderDetailView;
    const item = view.items[0];
    if (item?.qtyApproved === null || item === undefined) throw new Error('satır yok');
    return {
      placed,
      deliveryId,
      itemId: item.id,
      qtyApproved: item.qtyApproved,
      total: view.total,
    };
  }

  async function resolveAs(t: Disputed, body: object, userId = t.placed.seller.admin.userId) {
    return await (
      await o.w.as(t.placed.seller.businessId, userId)
    ).post(`/api/v1/orders/${t.placed.orderId}/resolve-dispute`, body);
  }

  async function ledger(placed: PlacedOrder) {
    return await businessRows<{ debit: string; due_date: string; created_by: string | null }>(
      placed.seller.businessId,
      `select debit::text, due_date::text, created_by from ledger_entries
        where order_id = $1 and type = 'order_delivered'`,
      [placed.orderId],
    );
  }

  async function state(t: Disputed) {
    const [row] = await businessRows<{
      order_status: string;
      total: string;
      delivery_status: string;
      dispute_status: string;
      resolution_note: string | null;
      resolved_by: string | null;
      qty_delivered: string | null;
    }>(
      t.placed.seller.businessId,
      `select o.status as order_status, o.total::text, d.status as delivery_status,
              x.status as dispute_status, x.resolution_note, x.resolved_by,
              i.qty_delivered::text
         from orders o
         join deliveries d on d.order_id = o.id
         join disputes x on x.order_id = o.id
         join order_items i on i.order_id = o.id
        where o.id = $1`,
      [t.placed.orderId],
    );
    if (row === undefined) throw new Error('kayıt yok');
    return row;
  }

  /** Beklenen toplam: tek kaynak `orderTotals` (sipariş satırının fiyat kopyasıyla). */
  async function expectedTotal(t: Disputed, qty: string): Promise<string> {
    const [line] = await businessRows<{
      unit_price: string;
      base_unit_price: string;
      vat_rate: string;
      vat_included: boolean;
    }>(
      t.placed.seller.businessId,
      `select unit_price::text, base_unit_price::text, vat_rate::text, vat_included
         from order_items where id = $1`,
      [t.itemId],
    );
    if (line === undefined) throw new Error('satır yok');
    return orderTotals([
      {
        unitPrice: line.unit_price,
        baseUnitPrice: line.base_unit_price,
        vatRate: line.vat_rate,
        vatIncluded: line.vat_included,
        qty,
      },
    ]).total;
  }

  async function dueOf(t: Disputed, days = 0): Promise<string> {
    const [row] = await businessRows<{ due: string }>(
      t.placed.seller.businessId,
      `select ((d.delivered_at at time zone s.timezone)::date + o.payment_term_days + $2::int)::text as due
         from orders o join deliveries d on d.order_id = o.id join businesses s on s.id = o.seller_id
        where o.id = $1`,
      [t.placed.orderId, days],
    );
    return row?.due ?? '';
  }

  it('US-048-AC4 kabul: satır azalır, toplam yeniden hesaplanır, sipariş delivered, teslimat resolved, tek borç düzeltilmiş tutarla (vade S9); değişiklik kaydı dispute', async () => {
    const t = await disputed('4');
    clock.set(new Date(PAST.getTime() + 2 * HOUR));
    const res = await resolveAs(t, {
      decision: 'accept',
      note: '  Bir koli əskik idi  ',
      lines: [{ itemId: t.itemId, qtyDelivered: '3' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = res.body as OrderDetailView;
    const corrected = await expectedTotal(t, '3');
    expect(view.status).toBe('delivered');
    expect(view.total).toBe(corrected);
    expect(view.items[0]?.qtyDelivered).toBe('3.000');
    expect(view.items[0]?.qtyApproved).toBe(t.qtyApproved);
    expect(view.dispute?.status).toBe('accepted');
    expect(view.dispute?.resolutionNote).toBe('Bir koli əskik idi');
    expect(view.dispute?.resolvedAt).not.toBeNull();
    const row = await state(t);
    expect(row).toMatchObject({
      order_status: 'delivered',
      delivery_status: 'resolved',
      dispute_status: 'accepted',
      resolved_by: t.placed.seller.admin.userId,
      qty_delivered: '3.000',
      total: corrected,
    });
    expect(Number(corrected)).toBeLessThan(Number(t.total));
    const entries = await ledger(t.placed);
    expect(entries).toEqual([
      { debit: corrected, due_date: await dueOf(t), created_by: t.placed.seller.admin.userId },
    ]);
    const changes = await businessRows<{ kind: string; old_qty: string; new_qty: string }>(
      t.placed.seller.businessId,
      `select kind, old_qty::text, new_qty::text from order_item_changes where order_item_id = $1`,
      [t.itemId],
    );
    expect(changes).toEqual([{ kind: 'dispute', old_qty: t.qtyApproved, new_qty: '3.000' }]);
    const history = await o.history(t.placed);
    expect(history.at(-1)).toMatchObject({
      from_status: 'disputed',
      to_status: 'delivered',
      actor_user_id: t.placed.seller.admin.userId,
    });
    // Kısmi onay gerekçesi alanı itiraz kaydından etkilenmez.
    expect(view.items[0]?.changeReason).toBeNull();
  });

  it('US-048-AC4 ret: borç sipariş toplamıyla, toplam ve miktar değişmez, itiraz rejected (not zorunlu, K1 = A)', async () => {
    const t = await disputed('2');
    const res = await resolveAs(t, { decision: 'reject', note: 'Teslim fotoğrafı tam' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const row = await state(t);
    expect(row).toMatchObject({
      order_status: 'delivered',
      delivery_status: 'resolved',
      dispute_status: 'rejected',
      qty_delivered: null,
      total: t.total,
    });
    expect((await ledger(t.placed)).map((entry) => entry.debit)).toEqual([t.total]);
  });

  it('F5.4-AC4 kabulde hepsi 0 (teslim almadım): toplam 0, borçsuz kesinleşir (E6)', async () => {
    const t = await disputed('2');
    const res = await resolveAs(t, {
      decision: 'accept',
      note: 'Mal çatdırılmayıb',
      lines: [{ itemId: t.itemId, qtyDelivered: '0' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await state(t)).total).toBe('0.00');
    expect(await ledger(t.placed)).toEqual([]);
  });

  it('F5.4-AC2 artış, negatif, bilinmeyen / tekrar satır, azalmasız kabul, retde satır, boş not 422; hiçbir şey yazılmaz', async () => {
    const t = await disputed('2');
    const bodies: object[] = [
      { decision: 'accept', note: 'x', lines: [{ itemId: t.itemId, qtyDelivered: '3' }] },
      { decision: 'accept', note: 'x', lines: [{ itemId: t.itemId, qtyDelivered: '-1' }] },
      { decision: 'accept', note: 'x', lines: [{ itemId: randomUUID(), qtyDelivered: '1' }] },
      {
        decision: 'accept',
        note: 'x',
        lines: [
          { itemId: t.itemId, qtyDelivered: '1' },
          { itemId: t.itemId, qtyDelivered: '1' },
        ],
      },
      { decision: 'accept', note: 'x', lines: [{ itemId: t.itemId, qtyDelivered: t.qtyApproved }] },
      { decision: 'accept', note: 'x', lines: [] },
      { decision: 'reject', note: 'x', lines: [{ itemId: t.itemId, qtyDelivered: '1' }] },
      { decision: 'reject', note: '   ' },
      { decision: 'accept', lines: [{ itemId: t.itemId, qtyDelivered: '1' }] },
      { decision: 'maybe', note: 'x' },
    ];
    for (const body of bodies) {
      const res = await resolveAs(t, body);
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(code(res.body), JSON.stringify(body)).toBe('VALIDATION_FAILED');
    }
    const row = await state(t);
    expect(row).toMatchObject({
      order_status: 'disputed',
      dispute_status: 'open',
      qty_delivered: null,
    });
    expect(await ledger(t.placed)).toEqual([]);
  });

  it('F5.4-AC3 itiraz kabulünde stok hareketi yazılmaz (S4 = A)', async () => {
    const t = await disputed('2');
    const before = await o.stock(t.placed);
    const moves = async () =>
      (
        await businessRows<{ n: string }>(
          t.placed.seller.businessId,
          'select count(*)::text as n from stock_movements where order_id = $1',
          [t.placed.orderId],
        )
      )[0]?.n;
    const movesBefore = await moves();
    const res = await resolveAs(t, {
      decision: 'accept',
      note: 'Bir koli əzilib',
      lines: [{ itemId: t.itemId, qtyDelivered: '1' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await o.stock(t.placed)).toEqual(before);
    expect(await moves()).toBe(movesBefore);
  });

  it('F5.4-AC4 ikinci çözüm 409; itirazsız (onay bekleyen) sipariş 409; eşzamanlı iki çözüm tek sonuç, tek borç', async () => {
    const t = await disputed('2');
    const reject = { decision: 'reject', note: 'Kanıt var' };
    const [a, b] = await Promise.all([resolveAs(t, reject), resolveAs(t, reject)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(code((a.status === 409 ? a : b).body)).toBe('INVALID_STATE_TRANSITION');
    expect(await ledger(t.placed)).toHaveLength(1);
    expect((await resolveAs(t, reject)).status).toBe(409);
    // Onay bekleyen (itirazsız) sipariş çözülemez.
    clock.set(PAST);
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    expect(
      (
        await (
          await o.w.as(placed.seller.businessId, courier.userId)
        ).post(`/api/v1/deliveries/${deliveryId}/delivered`, BRANCH)
      ).status,
    ).toBe(200);
    const pending = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/resolve-dispute`, reject);
    expect(pending.status).toBe(409);
  });

  it('F5.4-AC9 bildirim perakendeciye (itirazı açan + şube onaylayıcıları), yalnız kod; not outbox ve audit kaydına girmez', async () => {
    const t = await disputed('2');
    const secret = `gizli-not-${randomUUID()}`;
    const res = await resolveAs(t, {
      decision: 'accept',
      note: secret,
      lines: [{ itemId: t.itemId, qtyDelivered: '1' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const events = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'order.dispute_resolved' and aggregate_id = $1`,
      [t.placed.orderId],
    );
    expect(events.map((event) => event.payload.userId)).toContain(t.placed.who.buyer.admin.userId);
    for (const event of events) {
      expect(event.payload).toEqual({
        orderId: t.placed.orderId,
        sellerId: t.placed.seller.businessId,
        buyerId: t.placed.who.buyer.businessId,
        userId: event.payload.userId,
        decision: 'accepted',
      });
    }
    const all = await platformRows<{ payload: unknown }>(
      'select payload from outbox_events where aggregate_id = $1',
      [t.placed.orderId],
    );
    expect(JSON.stringify(all)).not.toContain(secret);
    const audits = await platformRows<{ after: Record<string, unknown> }>(
      `select after from audit_logs where action = 'delivery.dispute_resolved' and target_id = $1`,
      [t.deliveryId],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]?.after).toMatchObject({
      orderId: t.placed.orderId,
      decision: 'accepted',
      changedLines: 1,
    });
    expect(JSON.stringify(audits)).not.toContain(secret);
  });

  it('F5.4-AC7 (b) alıcı bağlamındaki itiraz ve onay toptancı personeline bildirimi yine yazar (DEFINER)', async () => {
    const t = await disputed('2');
    const events = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'order.disputed' and aggregate_id = $1`,
      [t.placed.orderId],
    );
    expect(events.map((event) => event.payload.userId)).toContain(t.placed.seller.admin.userId);
    expect(events[0]?.payload).toMatchObject({
      disputeType: 'missing',
      buyerId: t.placed.who.buyer.businessId,
    });
  });

  it('F5.4-AC6 izinsiz toptancı üyesi 403, Idempotency-Key yok 422', async () => {
    const t = await disputed('2');
    const keeper = await addMember(t.placed.seller.businessId, 'seller_warehouse');
    const denied = await resolveAs(t, { decision: 'reject', note: 'x' }, keeper.userId);
    expect(denied.status).toBe(403);
    const raw = await o.w.h
      .http()
      .post(`/api/v1/orders/${t.placed.orderId}/resolve-dispute`)
      .set(await o.w.h.bearer(t.placed.seller.admin.userId))
      .set('X-Business-Id', t.placed.seller.businessId)
      .send({ decision: 'reject', note: 'x' });
    expect(raw.status).toBe(422);
    expect((await state(t)).dispute_status).toBe('open');
  });

  it('F5.4-AC7 (c) uygulama saati DB saatinden ilerideyken süresi DB saatine göre dolmamış sipariş seçilmez; iş takılmaz', async () => {
    // Süresi DB saatine göre henüz dolmamış (gerçek saatle teslim): uygulama saati 3 gün ileride.
    clock.set(new Date());
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    expect(
      (
        await (
          await o.w.as(placed.seller.businessId, courier.userId)
        ).post(`/api/v1/deliveries/${deliveryId}/delivered`, BRANCH)
      ).status,
    ).toBe(200);
    const ahead = new Date(Date.now() + 72 * HOUR);
    const jobClock = new FixedClock(ahead);
    const settings = {
      get: (key: SettingKey): Promise<unknown> => Promise.resolve(SETTING_DEFINITIONS[key].default),
    };
    const job = new AutoConfirmJob(
      new DeliveryRepository(),
      app.get(DeliveryConfirmationService),
      new OutboxWriter(),
      settings as unknown as SettingsService,
      jobClock,
      new ScheduledJobRunner(noLock, jobClock, new OpsMetricsWriter()),
    );
    const warned: unknown[] = [];
    const outcome = await job.run({ warn: (entry: unknown) => warned.push(entry) });
    expect(outcome.status).toBe('done');
    // Eski davranışta DEFINER satırı seçer, DB bekçisi reddeder (42501) ve iş uyarı yazardı.
    expect(JSON.stringify(warned)).not.toContain(placed.orderId);
    expect(await o.status(placed)).toBe('delivered_pending_confirmation');
  });
});
