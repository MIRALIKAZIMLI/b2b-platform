// F5.7a kapıda tahsilat ve kargocu nakdi (kart docs/tasks/F5.7a.md; US-051 AC2, AC3; S3 = A; V12;
// Mimar M1, E2, C1, C2; R66). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Sipariş
// fikstürü F5.2a ile ortak (kendi kargocusunun yoldaki teslimatı).
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CourierCashListView, CourierCashView, DeliveryView } from '@b2b/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { pgErrorCode } from '../../../../test/isolation';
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

const NOW = new Date('2026-12-26T09:00:00Z');
const BRANCH = { lat: 40.409264, lng: 49.867092 };
const CARRIER = { provider: 'manual_carrier', carrierName: 'AzərPoçt', trackingNo: 'AZ123456789' };

describe('F5.7a kapıda tahsilat ve kargocu nakdi (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.7a kapıda tahsilat');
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
  const reason = (body: unknown) => (body as { details?: { reason?: string } }).details?.reason;

  interface InTransit {
    readonly placed: PlacedOrder;
    readonly courier: { userId: string; membershipId: string };
    readonly deliveryId: string;
    readonly currency: string;
  }

  async function inTransit(): Promise<InTransit> {
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    const departed = await o.departAs(placed, deliveryId, courier.userId);
    expect(departed.status, JSON.stringify(departed.body)).toBe(200);
    const [order] = await businessRows<{ currency_code: string }>(
      placed.seller.businessId,
      'select currency_code from orders where id = $1',
      [placed.orderId],
    );
    return { placed, courier, deliveryId, currency: order?.currency_code ?? 'AZN' };
  }

  async function deliveredAs(t: InTransit, body: object, key: string = randomUUID()) {
    return await (
      await o.w.as(t.placed.seller.businessId, t.courier.userId)
    )
      .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, { ...BRANCH, ...body })
      .set('Idempotency-Key', key);
  }

  async function paymentRows(t: InTransit) {
    return await businessRows<{
      id: string;
      status: string;
      method: string;
      amount: string;
      currency_code: string;
      delivery_id: string | null;
      entered_by_user_id: string;
      received_at: Date;
    }>(
      t.placed.seller.businessId,
      `select id, status, method, amount::text, currency_code, delivery_id, entered_by_user_id, received_at
         from payments where buyer_id = $1 order by created_at, id`,
      [t.placed.who.buyer.businessId],
    );
  }

  async function ledgerRows(t: InTransit) {
    return await businessRows<{ type: string; credit: string; payment_id: string | null }>(
      t.placed.seller.businessId,
      `select type, credit::text, payment_id from ledger_entries where buyer_id = $1 order by posted_at, id`,
      [t.placed.who.buyer.businessId],
    );
  }

  async function cashRows(t: InTransit) {
    return await businessRows<{
      id: string;
      payment_id: string;
      courier_membership_id: string;
      amount: string;
      status: string;
    }>(
      t.placed.seller.businessId,
      `select id, payment_id, courier_membership_id, amount::text, status from courier_cash
        where delivery_id = $1`,
      [t.deliveryId],
    );
  }

  async function deliveryStatus(t: InTransit) {
    const [row] = await businessRows<{ status: string; proofs: string }>(
      t.placed.seller.businessId,
      `select d.status, (select count(*)::text from delivery_proofs p where p.delivery_id = d.id) as proofs
         from deliveries d where d.id = $1`,
      [t.deliveryId],
    );
    return row;
  }

  async function accountantOf(t: InTransit) {
    return await addMember(t.placed.seller.businessId, 'seller_accountant');
  }

  async function handOver(t: InTransit, userId: string, cashId: string) {
    return await (
      await o.w.as(t.placed.seller.businessId, userId)
    ).post(`/api/v1/courier-cash/${cashId}/hand-over`, {});
  }

  it('US-051-AC2 kapıda nakit → ödeme (cash, posted, teslimat) + cari alacağı + kargocu nakdi held tek işlemde; aynı anahtar tek ödeme; teslimat onay bekler', async () => {
    const t = await inTransit();
    const key = randomUUID();
    const body = {
      deliveredAt: '2026-12-26T08:30:00Z',
      cashCollected: { amount: '120.5', currency: t.currency },
    };
    const res = await deliveredAs(t, body, key);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as DeliveryView).status).toBe('delivered_pending');
    const again = await deliveredAs(t, body, key);
    expect(again.status).toBe(200);

    const payments = await paymentRows(t);
    expect(payments).toHaveLength(1);
    const payment = payments[0];
    expect(payment).toMatchObject({
      status: 'posted',
      method: 'cash',
      amount: '120.50',
      currency_code: t.currency,
      delivery_id: t.deliveryId,
      entered_by_user_id: t.courier.userId,
    });
    expect(payment?.received_at.toISOString()).toBe('2026-12-26T08:30:00.000Z');
    expect(await ledgerRows(t)).toEqual([
      { type: 'payment', credit: '120.50', payment_id: payment?.id },
    ]);
    expect(await cashRows(t)).toEqual([
      expect.objectContaining({
        payment_id: payment?.id,
        courier_membership_id: t.courier.membershipId,
        amount: '120.50',
        status: 'held',
      }),
    ]);
    const events = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'payment.posted' and aggregate_id = $1`,
      [payment?.id],
    );
    expect(events.map((e) => e.payload.userId)).toEqual([t.placed.who.buyer.admin.userId]);
    expect((await deliveryStatus(t))?.status).toBe('delivered_pending');
  });

  it('F5.7a-AC4 nakit hatası (para birimi farklı, tutar 0, 3 ondalık, eksik alan) → 422; kanıt, ödeme, cari, nakit yazılmaz; teslimat yolda kalır', async () => {
    const t = await inTransit();
    const other = t.currency === 'USD' ? 'EUR' : 'USD';
    const mismatch = await deliveredAs(t, { cashCollected: { amount: '10', currency: other } });
    expect(mismatch.status).toBe(422);
    expect(code(mismatch.body)).toBe('VALIDATION_FAILED');
    expect(reason(mismatch.body)).toBe('CASH_CURRENCY_MISMATCH');
    for (const cash of [
      { amount: '0', currency: t.currency },
      { amount: '1.005', currency: t.currency },
      { amount: '10' },
      { amount: '10', currency: t.currency, method: 'card' },
    ]) {
      const res = await deliveredAs(t, { cashCollected: cash });
      expect(res.status, JSON.stringify(cash)).toBe(422);
    }
    expect(await deliveryStatus(t)).toEqual({ status: 'in_transit', proofs: '0' });
    expect(await paymentRows(t)).toEqual([]);
    expect(await ledgerRows(t)).toEqual([]);
    expect(await cashRows(t)).toEqual([]);
    // Nakitsiz teslim hâlâ çalışır.
    expect((await deliveredAs(t, {})).status).toBe(200);
    expect(await paymentRows(t)).toEqual([]);
  });

  it('F5.7a-AC10 E2: tahsilat izni olmayan kargocu kapıda nakit giremez 403, hiçbir şey yazılmaz', async () => {
    const t = await inTransit();
    const [role] = await platformRows<{ role_id: string }>(
      'select role_id from memberships where id = $1',
      [t.courier.membershipId],
    );
    await platformRows(
      "delete from role_permissions where role_id = $1 and permission_code = 'ledger.payment.create'",
      [role?.role_id],
    );
    await platformRows(
      'update roles set permissions_version = permissions_version + 1 where id = $1',
      [role?.role_id],
    );
    const res = await deliveredAs(t, { cashCollected: { amount: '10', currency: t.currency } });
    expect(res.status).toBe(403);
    expect(await deliveryStatus(t)).toEqual({ status: 'in_transit', proofs: '0' });
    expect(await paymentRows(t)).toEqual([]);
  });

  it('US-051-AC3 muhasebe bekleyen nakdi görür (para birimi toplamı); teslim alma handed_over, ikinci kez 409; eşzamanlı iki istek tek başarı; kargocu listeyi göremez', async () => {
    const t = await inTransit();
    expect(
      (await deliveredAs(t, { cashCollected: { amount: '30', currency: t.currency } })).status,
    ).toBe(200);
    const accountant = await accountantOf(t);
    const api = await o.w.as(t.placed.seller.businessId, accountant.userId);
    const listed = await api.get('/api/v1/courier-cash');
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    const view = listed.body as CourierCashListView;
    expect(view.items).toEqual([
      expect.objectContaining({
        deliveryId: t.deliveryId,
        buyerId: t.placed.who.buyer.businessId,
        courierMembershipId: t.courier.membershipId,
        amount: '30.00',
        status: 'held',
        handedOverAt: null,
      }),
    ]);
    expect(view.totals).toEqual([{ amount: '30.00', currency: t.currency }]);
    const byCourier = await api.get(
      `/api/v1/courier-cash?courierMembershipId=${t.courier.membershipId}`,
    );
    expect((byCourier.body as CourierCashListView).items).toHaveLength(1);
    const courierApi = await o.w.as(t.placed.seller.businessId, t.courier.userId);
    expect((await courierApi.get('/api/v1/courier-cash')).status).toBe(403);

    const cashId = view.items[0]?.id ?? '';
    const done = await handOver(t, accountant.userId, cashId);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body as CourierCashView).toMatchObject({
      status: 'handed_over',
      handedOverAt: NOW.toISOString(),
      confirmedBy: accountant.userId,
    });
    expect((await handOver(t, accountant.userId, cashId)).status).toBe(409);
    const held = await api.get('/api/v1/courier-cash');
    expect((held.body as CourierCashListView).items).toEqual([]);
    expect((held.body as CourierCashListView).totals).toEqual([]);
    const handed = await api.get('/api/v1/courier-cash?status=handed_over');
    expect((handed.body as CourierCashListView).items.map((c) => c.id)).toEqual([cashId]);
    const [audit] = await platformRows<{ action: string }>(
      `select action from audit_logs where target_type = 'courier_cash' and target_id = $1`,
      [cashId],
    );
    expect(audit?.action).toBe('courier_cash.handed_over');

    // Eşzamanlı: biri 200, biri 409; satır bir kez değişir.
    const u = await inTransit();
    expect(
      (await deliveredAs(u, { cashCollected: { amount: '5', currency: u.currency } })).status,
    ).toBe(200);
    const [cash] = await cashRows(u);
    const admin = u.placed.seller.admin.userId;
    const second = await accountantOf(u);
    const results = await Promise.all([
      handOver(u, admin, cash?.id ?? ''),
      handOver(u, second.userId, cash?.id ?? ''),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await cashRows(u))[0]?.status).toBe('handed_over');
  });

  it('C2 dış kargo "teslim edildi" yolu nakit almaz: cashCollected → 422, teslimat yolda kalır, ödeme yok', async () => {
    const placed = await o.preparing();
    const shipped = await (
      await o.w.as(placed.seller.businessId, placed.seller.admin.userId)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, CARRIER);
    expect(shipped.status, JSON.stringify(shipped.body)).toBe(201);
    const deliveryId = (shipped.body as DeliveryView).id;
    const res = await (
      await o.w.as(placed.seller.businessId, placed.seller.admin.userId)
    ).post(`/api/v1/deliveries/${deliveryId}/carrier-delivered`, {
      cashCollected: { amount: '10', currency: 'AZN' },
    });
    expect(res.status).toBe(422);
    expect(reason(res.body)).toBe('CASH_COLLECTION_OWN_COURIER_ONLY');
    const [row] = await businessRows<{ status: string; payments: string }>(
      placed.seller.businessId,
      `select d.status, (select count(*)::text from payments p where p.delivery_id = d.id) as payments
         from deliveries d where d.id = $1`,
      [deliveryId],
    );
    expect(row).toEqual({ status: 'in_transit', payments: '0' });
  });

  it('F5.7a-AC2 bekçi: kargocu nakdi olmayan kapıda tahsilat commit 23514 (C1); nakit geri dönmez 23514, silinmez 42501; başkasının teslimatına ödeme 23514', async () => {
    const t = await inTransit();
    async function attempt(userId: string, statements: [string, unknown[]][]) {
      const client = await connectAsAppUser();
      try {
        await client.query('begin');
        await client.query("select set_config('app.business_id', $1, true)", [
          t.placed.seller.businessId,
        ]);
        await client.query("select set_config('app.user_id', $1, true)", [userId]);
        for (const [text, params] of statements) await client.query(text, params);
        await client.query('commit');
        return undefined;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        return pgErrorCode(error);
      } finally {
        await client.end();
      }
    }
    const paymentId = randomUUID();
    const insertPayment: [string, unknown[]] = [
      `insert into payments (id, seller_id, buyer_id, currency_code, amount, method, received_at, status,
                             entered_by_user_id, delivery_id, created_at, updated_at)
       values ($1, $2, $3, $4, 15, 'cash', now(), 'posted', $5, $6, now(), now())`,
      [
        paymentId,
        t.placed.seller.businessId,
        t.placed.who.buyer.businessId,
        t.currency,
        t.courier.userId,
        t.deliveryId,
      ],
    ];
    const insertLedger: [string, unknown[]] = [
      `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, payment_id,
                                   posted_at, created_by, created_at)
       values (gen_random_uuid(), $1, $2, $3, 'payment', 0, 15, $4, now(), $5, now())`,
      [
        t.placed.seller.businessId,
        t.placed.who.buyer.businessId,
        t.currency,
        paymentId,
        t.courier.userId,
      ],
    ];
    expect(await attempt(t.courier.userId, [insertPayment, insertLedger])).toBe('23514');
    // Başka bir üye (kargocu değil) teslimata kapıda ödeme yazamaz.
    expect(
      await attempt(t.placed.seller.admin.userId, [
        [
          insertPayment[0],
          [
            randomUUID(),
            t.placed.seller.businessId,
            t.placed.who.buyer.businessId,
            t.currency,
            t.placed.seller.admin.userId,
            t.deliveryId,
          ],
        ],
      ]),
    ).toBe('23514');

    expect(
      (await deliveredAs(t, { cashCollected: { amount: '15', currency: t.currency } })).status,
    ).toBe(200);
    const [cash] = await cashRows(t);
    const accountant = await accountantOf(t);
    expect((await handOver(t, accountant.userId, cash?.id ?? '')).status).toBe(200);
    expect(
      await attempt(accountant.userId, [
        [`update courier_cash set status = 'held' where id = $1`, [cash?.id]],
      ]),
    ).toBe('23514');
    expect(
      await attempt(accountant.userId, [['delete from courier_cash where id = $1', [cash?.id]]]),
    ).toBe('42501');
    expect(
      await attempt(accountant.userId, [
        ['update courier_cash set amount = 1 where id = $1', [cash?.id]],
      ]),
    ).toBe('42501');
  });
});
