// F5.3a teslim onayı, itiraz, otomatik onay ve cari borç (kart docs/tasks/F5.3a.md; US-048 AC1–AC3,
// US-050 AC1; state-machines §3–§5; R62, R63, R68; S9 = A; K1 = A; Mimar E1–E6). Gerçek PostgreSQL
// + Redis; uygulama bağlantısı RLS'e tabi app_user. Veritabanı kendi `now()`'unu kullandığından
// fikstürler gerçek saatten ~50 saat geride kurulur, iş gerçek saatle çalışır (bekçi süreyi DB
// saatiyle denetler). İş, worker'daki gibi elle kurulur (`DeliveryWorkerModule` sağlayıcıları).
// Doğrudan SQL bekçileri ve kiracı izolasyonu delivery-confirmation.isolation dosyasında.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { SETTING_DEFINITIONS, type OrderDetailView, type SettingKey } from '@b2b/shared';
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
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

// Eşzamanlı iş kopyaları gerçek paralel işlem ister (setup-env havuzu tek bağlantı yapar).
process.env.DB_POOL_MAX = '6';

const HOUR = 3_600_000;
/** Fikstür anı: gerçek saatten 50 saat geride (48 saatlik süre DB saatine göre dolmuş olur). */
const PAST = new Date(Math.floor((Date.now() - 50 * HOUR) / 60_000) * 60_000);
const BRANCH = { lat: 40.409264, lng: 49.867092 };

/** Kilidi her zaman veren sahte Redis: kilit olmasa da veritabanının tek etkiyi koruduğunu sınar. */
const noLock: RedisLockClient = {
  set: () => Promise.resolve('OK'),
  eval: () => Promise.resolve(0),
};

describe('F5.3a teslim onayı, itiraz ve otomatik onay (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let clock: FixedClock;
  let o: OrderWorld;

  const settings = {
    get: (key: SettingKey): Promise<unknown> => Promise.resolve(SETTING_DEFINITIONS[key].default),
  };
  const silentLog = { warn: () => undefined };

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.3a onay');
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

  function job(lock: RedisLockClient = noLock, now = new Date()): AutoConfirmJob {
    const jobClock = new FixedClock(now);
    return new AutoConfirmJob(
      new DeliveryRepository(),
      app.get(DeliveryConfirmationService),
      new OutboxWriter(),
      settings as unknown as SettingsService,
      jobClock,
      new ScheduledJobRunner(lock, jobClock, new OpsMetricsWriter()),
    );
  }

  interface Pending {
    readonly placed: PlacedOrder;
    readonly deliveryId: string;
    readonly courierUserId: string;
  }

  /** Fikstür saatinde: hazırlanan sipariş → kargocu → yola çıktı → teslim ettim (onay bekler). */
  async function pending(options: { deliveredAt?: Date; at?: Date } = {}): Promise<Pending> {
    const { deliveredAt, at = PAST } = options;
    clock.set(at);
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const departed = await o.departAs(placed, deliveryId, courier.userId);
    expect(departed.status, JSON.stringify(departed.body)).toBe(200);
    const res = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    )
      .post(`/api/v1/deliveries/${deliveryId}/delivered`, {
        ...BRANCH,
        ...(deliveredAt === undefined ? {} : { deliveredAt: deliveredAt.toISOString() }),
      })
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { placed, deliveryId, courierUserId: courier.userId };
  }

  async function confirmAs(
    placed: PlacedOrder,
    userId = placed.who.buyer.admin.userId,
    key?: string,
  ) {
    const req = (await o.w.as(placed.who.buyer.businessId, userId)).post(
      `/api/v1/orders/${placed.orderId}/confirm-delivery`,
      {},
    );
    return await (key === undefined ? req : req.set('Idempotency-Key', key));
  }

  async function disputeAs(
    placed: PlacedOrder,
    body: object,
    userId = placed.who.buyer.admin.userId,
  ) {
    return await (
      await o.w.as(placed.who.buyer.businessId, userId)
    ).post(`/api/v1/orders/${placed.orderId}/dispute`, body);
  }

  async function ledger(placed: PlacedOrder) {
    return await businessRows<{
      type: string;
      seller_id: string;
      buyer_id: string;
      currency_code: string;
      debit: string;
      credit: string;
      due_date: string;
      created_by: string | null;
    }>(
      placed.seller.businessId,
      `select type, seller_id, buyer_id, currency_code, debit::text, credit::text,
              due_date::text, created_by from ledger_entries where order_id = $1`,
      [placed.orderId],
    );
  }

  async function orderRow(placed: PlacedOrder) {
    const [row] = await businessRows<{
      status: string;
      total: string;
      currency_code: string;
      payment_term_days: number;
      auto_confirmed: boolean;
      delivered_at: Date | null;
    }>(
      placed.seller.businessId,
      `select status, total::text, currency_code, payment_term_days, auto_confirmed, delivered_at
         from orders where id = $1`,
      [placed.orderId],
    );
    if (row === undefined) throw new Error('sipariş yok');
    return row;
  }

  async function deliveryStatus(t: Pending) {
    const [row] = await businessRows<{ status: string; auto_confirm_at: Date; delivered_at: Date }>(
      t.placed.seller.businessId,
      'select status, auto_confirm_at, delivered_at from deliveries where id = $1',
      [t.deliveryId],
    );
    return row;
  }

  async function events(placed: PlacedOrder, type: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      'select payload from outbox_events where type = $1 and aggregate_id = $2',
      [type, placed.orderId],
    );
  }

  async function audits(deliveryId: string) {
    return await platformRows<{
      action: string;
      actor_type: string;
      actor_user_id: string | null;
      after: Record<string, unknown>;
    }>(
      `select action, actor_type, actor_user_id, after from audit_logs
        where target_type = 'delivery' and target_id = $1 and action like 'delivery.%ed'
          and action in ('delivery.confirmed', 'delivery.disputed')`,
      [deliveryId],
    );
  }

  /** Vade (S9 = A): bildirilen teslim günü Bakü saatinde (+04:00) + sipariş vadesi. */
  function dueDate(deliveredAt: Date, termDays: number): string {
    const local = new Date(deliveredAt.getTime() + 4 * HOUR);
    const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    return new Date(day + termDays * 24 * HOUR).toISOString().slice(0, 10);
  }

  it('US-048-AC1 onay: sipariş delivered, teslimat confirmed, aynı işlemde tek order_delivered borcu (tutar, para birimi, vade); toptancıya bildirim; ikinci onay 409', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + 3 * HOUR));
    const res = await confirmAs(t.placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = res.body as OrderDetailView;
    expect(view.status).toBe('delivered');
    expect(view.autoConfirmed).toBe(false);
    expect(view.history.at(-1)).toMatchObject({
      from: 'delivered_pending_confirmation',
      to: 'delivered',
      actor: 'buyer',
    });
    const order = await orderRow(t.placed);
    expect(order).toMatchObject({ status: 'delivered', auto_confirmed: false });
    expect(order.delivered_at).toEqual(clock.now());
    const delivery = await deliveryStatus(t);
    expect(delivery?.status).toBe('confirmed');
    const entries = await ledger(t.placed);
    expect(entries).toEqual([
      {
        type: 'order_delivered',
        seller_id: t.placed.seller.businessId,
        buyer_id: t.placed.who.buyer.businessId,
        currency_code: order.currency_code,
        debit: order.total,
        credit: '0.00',
        due_date: dueDate(delivery?.delivered_at ?? PAST, order.payment_term_days),
        created_by: t.placed.who.buyer.admin.userId,
      },
    ]);
    const delivered = await events(t.placed, 'order.delivered');
    expect(delivered.length).toBeGreaterThan(0);
    expect(delivered.map((e) => e.payload.userId)).toContain(t.placed.seller.admin.userId);
    expect(delivered[0]?.payload).toMatchObject({
      by: 'buyer',
      sellerId: t.placed.seller.businessId,
    });
    expect(await audits(t.deliveryId)).toEqual([
      {
        action: 'delivery.confirmed',
        actor_type: 'user',
        actor_user_id: t.placed.who.buyer.admin.userId,
        after: { orderId: t.placed.orderId, auto: false },
      },
    ]);
    const again = await confirmAs(t.placed);
    expect(again.status).toBe(409);
    expect(code(again.body)).toBe('INVALID_STATE_TRANSITION');
    expect(await ledger(t.placed)).toHaveLength(1);
  });

  it('US-048-AC2 itiraz: sipariş ve teslimat disputed, disputes(open), toptancıya bildirim, sipariş detayında özet; borç yok; ikinci itiraz ve onay 409', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + HOUR));
    const res = await disputeAs(t.placed, { type: 'damaged', description: '  İki koli əzilib  ' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = res.body as OrderDetailView;
    expect(view.status).toBe('disputed');
    expect(view.dispute).toMatchObject({
      type: 'damaged',
      description: 'İki koli əzilib',
      status: 'open',
      photoUrl: null,
    });
    expect((await deliveryStatus(t))?.status).toBe('disputed');
    const rows = await businessRows<{ status: string; opened_by: string; type: string }>(
      t.placed.who.buyer.businessId,
      'select status, opened_by, type from disputes where order_id = $1',
      [t.placed.orderId],
    );
    expect(rows).toEqual([
      { status: 'open', opened_by: t.placed.who.buyer.admin.userId, type: 'damaged' },
    ]);
    // Toptancı da görür.
    const sellerView = await (
      await o.w.seller$(t.placed.seller)
    ).get(`/api/v1/orders/${t.placed.orderId}`);
    expect((sellerView.body as OrderDetailView).dispute?.type).toBe('damaged');
    const disputed = await events(t.placed, 'order.disputed');
    expect(disputed.map((e) => e.payload.userId)).toContain(t.placed.seller.admin.userId);
    expect(await ledger(t.placed)).toEqual([]);
    for (const second of [
      await disputeAs(t.placed, { type: 'missing', description: 'yenə' }),
      await confirmAs(t.placed),
    ]) {
      expect(second.status).toBe(409);
      expect(code(second.body)).toBe('INVALID_STATE_TRANSITION');
    }
  });

  it('US-048-AC2 itiraz fotoğrafı: perakendecinin hazır dispute_photo dosyası kabul, iki tarafa okuma adresi; başka amaç / bilinmeyen dosya 422; boş açıklama 422', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + HOUR));
    const fileId = randomUUID();
    await platformRows(
      `insert into files (id, owner_business_id, purpose, bucket, object_key, content_type, size_bytes, status, created_by, created_at, updated_at)
       values ($1, $2, 'dispute_photo', 'private', $3, 'image/jpeg', 1000, 'ready', $4, $5, $5)`,
      [
        fileId,
        t.placed.who.buyer.businessId,
        `${t.placed.who.buyer.businessId}/dispute_photo/${fileId}.jpg`,
        t.placed.who.buyer.admin.userId,
        PAST,
      ],
    );
    const wrongId = randomUUID();
    await platformRows(
      `insert into files (id, owner_business_id, purpose, bucket, object_key, content_type, size_bytes, status, created_by, created_at, updated_at)
       values ($1, $2, 'logo', 'private', $3, 'image/jpeg', 1000, 'ready', $4, $5, $5)`,
      [
        wrongId,
        t.placed.who.buyer.businessId,
        `${t.placed.who.buyer.businessId}/logo/${wrongId}.jpg`,
        t.placed.who.buyer.admin.userId,
        PAST,
      ],
    );
    for (const bad of [
      { type: 'damaged', description: 'x', fileId: wrongId },
      { type: 'damaged', description: 'x', fileId: randomUUID() },
      { type: 'damaged', description: '   ' },
      { type: 'other', description: 'x' },
    ]) {
      const res = await disputeAs(t.placed, bad);
      expect(res.status, JSON.stringify(bad)).toBe(422);
    }
    const res = await disputeAs(t.placed, { type: 'not_received', description: 'Gəlmədi', fileId });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((res.body as OrderDetailView).dispute?.photoUrl).toEqual(expect.any(String));
    const sellerView = await (
      await o.w.seller$(t.placed.seller)
    ).get(`/api/v1/orders/${t.placed.orderId}`);
    expect((sellerView.body as OrderDetailView).dispute?.photoUrl).toEqual(expect.any(String));
  });

  it('US-048-AC3 otomatik onay: süresi geçen sipariş iş çalışınca delivered, auto_confirmed, sistem geçmişi ve borcu; süresi gelmemiş dokunulmaz', async () => {
    const due = await pending();
    // Süresi gelmemiş: gerçek saatten 1 saat önce kaydedilen teslim.
    const fresh = await pending({ at: new Date(Date.now() - HOUR) });
    const outcome = await job().run(silentLog);
    expect(outcome.status).toBe('done');
    const order = await orderRow(due.placed);
    expect(order).toMatchObject({ status: 'delivered', auto_confirmed: true });
    const view = await (
      await o.w.seller$(due.placed.seller)
    ).get(`/api/v1/orders/${due.placed.orderId}`);
    expect((view.body as OrderDetailView).history.at(-1)).toMatchObject({
      to: 'delivered',
      actor: 'system',
    });
    expect(await ledger(due.placed)).toMatchObject([
      { type: 'order_delivered', debit: order.total, created_by: null },
    ]);
    expect((await events(due.placed, 'order.delivered'))[0]?.payload).toMatchObject({
      by: 'system',
    });
    expect(await audits(due.deliveryId)).toEqual([
      {
        action: 'delivery.confirmed',
        actor_type: 'system',
        actor_user_id: null,
        after: { orderId: due.placed.orderId, auto: true },
      },
    ]);
    expect((await orderRow(fresh.placed)).status).toBe('delivered_pending_confirmation');
    expect(await ledger(fresh.placed)).toEqual([]);
  });

  it('US-050-AC1 borç satıcı–alıcı çiftine ve siparişin para biriminde; bakiye iki tarafta görünür', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + HOUR));
    expect((await confirmAs(t.placed)).status).toBe(200);
    const order = await orderRow(t.placed);
    const sellerBal = await (await o.w.seller$(t.placed.seller)).get('/api/v1/ledger/balances');
    expect(sellerBal.status, JSON.stringify(sellerBal.body)).toBe(200);
    const items = (
      sellerBal.body as { items: { counterpartyId: string; currency: string; balance: string }[] }
    ).items;
    expect(items.find((i) => i.counterpartyId === t.placed.who.buyer.businessId)).toMatchObject({
      currency: order.currency_code,
      balance: order.total,
    });
    const buyerBal = await (
      await o.w.as(t.placed.who.buyer.businessId, t.placed.who.buyer.admin.userId)
    ).get('/api/v1/ledger/balances');
    expect(buyerBal.status, JSON.stringify(buyerBal.body)).toBe(200);
    const mine = (buyerBal.body as { items: { counterpartyId: string; balance: string }[] }).items;
    expect(mine.find((i) => i.counterpartyId === t.placed.seller.businessId)?.balance).toBe(
      order.total,
    );
  });

  it('F5.3a-AC6 iki iş kopyası aynı anda (kilit yok): tek geçiş, tek borç, tek geçmiş satırı', async () => {
    const t = await pending();
    const now = new Date();
    await Promise.all([job(noLock, now).run(silentLog), job(noLock, now).run(silentLog)]);
    expect((await orderRow(t.placed)).status).toBe('delivered');
    expect(await ledger(t.placed)).toHaveLength(1);
    const history = await o.history(t.placed);
    expect(history.filter((h) => h.to_status === 'delivered')).toHaveLength(1);
    expect(await audits(t.deliveryId)).toHaveLength(1);
  });

  it('F5.3a-AC7 onay ∥ iş tek sonuç; onaydan sonra itiraz 409; aynı Idempotency-Key ile tekrar aynı yanıt', async () => {
    const t = await pending();
    clock.set(new Date());
    const key = randomUUID();
    const [manual] = await Promise.all([confirmAs(t.placed, undefined, key), job().run(silentLog)]);
    expect([200, 409]).toContain(manual.status);
    expect((await orderRow(t.placed)).status).toBe('delivered');
    expect(await ledger(t.placed)).toHaveLength(1);
    expect(await audits(t.deliveryId)).toHaveLength(1);
    const replay = await confirmAs(t.placed, undefined, key);
    expect(replay.status).toBe(manual.status);
    const late = await disputeAs(t.placed, { type: 'missing', description: 'gec' });
    expect(late.status).toBe(409);
    // Süresi dolmuş (auto_confirm_at geçmiş) ama iş henüz çalışmamış teslimata itiraz 409.
    const expired = await pending();
    clock.set(new Date());
    const tooLate = await disputeAs(expired.placed, { type: 'missing', description: 'gec' });
    expect(tooLate.status).toBe(409);
    expect((await orderRow(expired.placed)).status).toBe('delivered_pending_confirmation');
  });

  it('F5.3a-AC9 iptal edilmiş bağlantıda onay ve otomatik onay borç yazar; arşivli alıcı 403, iş yine onaylar (R68)', async () => {
    const a = await pending();
    const b = await pending();
    for (const t of [a, b]) {
      const cancelled = await (
        await o.w.seller$(t.placed.seller)
      ).post(`/api/v1/connections/${t.placed.connectionId}/cancel`, {
        reason: 'other',
        confirm: true,
      });
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      expect((await orderRow(t.placed)).status).toBe('delivered_pending_confirmation');
    }
    clock.set(new Date(PAST.getTime() + HOUR));
    const res = await confirmAs(a.placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await ledger(a.placed)).toHaveLength(1);
    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      b.placed.who.buyer.businessId,
    ]);
    const blocked = await confirmAs(b.placed);
    expect(blocked.status).toBe(403);
    await job().run(silentLog);
    expect(await orderRow(b.placed)).toMatchObject({ status: 'delivered', auto_confirmed: true });
    expect(await ledger(b.placed)).toHaveLength(1);
  });

  it('F5.3a-AC11 auto_confirm_at sunucu kayıt anından; vade bildirilen teslim gününden', async () => {
    const reported = new Date(PAST.getTime() - 20 * HOUR);
    const t = await pending({ deliveredAt: reported });
    const delivery = await deliveryStatus(t);
    expect(delivery?.delivered_at).toEqual(reported);
    expect(delivery?.auto_confirm_at).toEqual(new Date(PAST.getTime() + 48 * HOUR));
    clock.set(new Date(PAST.getTime() + HOUR));
    expect((await confirmAs(t.placed)).status).toBe(200);
    const order = await orderRow(t.placed);
    expect((await ledger(t.placed))[0]?.due_date).toBe(dueDate(reported, order.payment_term_days));
  });

  it('F5.3a-AC12 itiraz açıklaması outbox yüküne ve audit kaydına girmez', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + HOUR));
    const secret = `gizli-açıklama-${randomUUID()}`;
    expect((await disputeAs(t.placed, { type: 'missing', description: secret })).status).toBe(201);
    const outbox = await platformRows<{ payload: unknown }>(
      'select payload from outbox_events where aggregate_id = $1',
      [t.placed.orderId],
    );
    expect(JSON.stringify(outbox)).not.toContain(secret);
    const audit = await audits(t.deliveryId);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(audit[0]?.after).toMatchObject({ type: 'missing', hasPhoto: false });
  });

  it('K1 hatırlatma: 24. saatten sonra şube onaylayıcılarına bir kez; iki kopya aynı anda tek olay; süresi dolan onaylanır', async () => {
    // Kayıt anı gerçek saatten 30 saat önce: hatırlatma anı (24 sa) geçmiş, otomatik onay (48 sa) değil.
    const t = await pending({ at: new Date(Date.now() - 30 * HOUR) });
    const now = new Date();
    await Promise.all([job(noLock, now).run(silentLog), job(noLock, now).run(silentLog)]);
    const reminders = await events(t.placed, 'order.confirm_reminder');
    expect(reminders.map((r) => r.payload.userId)).toEqual([t.placed.who.buyer.admin.userId]);
    expect(reminders[0]?.payload).toMatchObject({
      hours: 18,
      buyerId: t.placed.who.buyer.businessId,
    });
    await job(noLock, now).run(silentLog);
    expect(await events(t.placed, 'order.confirm_reminder')).toHaveLength(1);
    expect((await orderRow(t.placed)).status).toBe('delivered_pending_confirmation');
  });
});
