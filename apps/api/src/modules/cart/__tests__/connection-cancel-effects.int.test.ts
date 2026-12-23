// F4.5 bağlantı iptalinin sepet ve sipariş etkileri (US-025 AC2–AC4, R51; F2.18 D1; plan T3).
// `ConnectionCancelledHandler` uygulamaları (cart + orders) iptal eden işlemin içinde: toptancı
// iptali, perakendecinin engeli ve platformun arşivde kapatması. Gerçek PostgreSQL.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser, connectAsMigrator } from '../../../../test/db-clients';
import { insertTestUsers } from '../../../../test/users';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
  type Who,
} from './cart-fixtures';
import { OrderWorld } from './order-fixtures';

const NOW = new Date('2026-12-23T10:00:00Z');

/** Platform operasyon kullanıcısı (F2.18 arşivi için; platform-admin fikstürüyle aynı kayıt). */
async function operationsUser(): Promise<string> {
  const userId = randomUUID();
  await insertTestUsers(userId);
  const client = await connectAsMigrator();
  try {
    await client.query(`insert into platform_staff (user_id, role) values ($1, 'operations')`, [
      userId,
    ]);
  } finally {
    await client.end();
  }
  return userId;
}

describe('F4.5 bağlantı iptali → sepet ve siparişler (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;
  let http: TestHttp;
  let operations: string;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.5 bağlantı');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    http = new TestHttp(app);
    o = new OrderWorld(new CartWorld(http, region, cats), NOW);
    operations = await operationsUser();
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  /**
   * Perakendeci iki toptancıdan alır: A'nın bir `submitted`, bir `approved`, bir `preparing`
   * siparişi, sepette A'nın ve B'nin birer kalemi; B'nin de bir `submitted` siparişi.
   */
  async function world() {
    const who = await o.readyBuyer();
    const a = await o.sellerFor(who, '1000');
    const b = await o.sellerFor(who);
    const pending = await o.submit(who, a.product.caseId, '1');
    const approvedId = await o.submit(who, a.product.caseId, '2');
    const preparingId = await o.submit(who, a.product.caseId, '3');
    const otherSeller = await o.submit(who, b.product.caseId, '1');
    const placed = (orderId: string) => ({
      who,
      seller: a.seller,
      connectionId: a.connectionId,
      product: a.product,
      warehouseId: a.warehouseId,
      orderId,
    });
    await o.approve(placed(approvedId));
    await o.approve(placed(preparingId));
    await o.prepare(placed(preparingId));
    for (const [packagingId, qty] of [
      [a.product.caseId, '4'],
      [b.product.caseId, '5'],
    ] as const) {
      const put = await o.w.putItem(who, packagingId, qty);
      expect(put.status, JSON.stringify(put.body)).toBe(200);
    }
    return { who, a, b, pending, approvedId, preparingId, otherSeller, placed };
  }

  async function statuses(who: Who) {
    const rows = await businessRows<{ id: string; status: string }>(
      who.buyer.businessId,
      'select id, status from orders where buyer_id = $1',
      [who.buyer.businessId],
    );
    return new Map(rows.map((row) => [row.id, row.status]));
  }

  async function cartSellers(who: Who) {
    const rows = await businessRows<{ seller_id: string }>(
      who.buyer.businessId,
      'select seller_id from cart_items where buyer_id = $1 order by seller_id',
      [who.buyer.businessId],
    );
    return rows.map((row) => row.seller_id);
  }

  /** `archived`: arşiv perakendecinin bütün bağlantılarını kapatır (B'ninki de); sepetler zaten silinir. */
  async function assertEffects(s: Awaited<ReturnType<typeof world>>, archived = false) {
    const now = await statuses(s.who);
    // AC3: A'nın bekleyen siparişi iptal; AC4: onaylı ve hazırlanan dokunulmaz; B'ninki dokunulmaz.
    expect(now.get(s.pending)).toBe('cancelled');
    expect(now.get(s.approvedId)).toBe('approved');
    expect(now.get(s.preparingId)).toBe('preparing');
    expect(now.get(s.otherSeller)).toBe(archived ? 'cancelled' : 'submitted');
    const history = await o.history(s.placed(s.pending));
    expect(history.at(-1)).toEqual({
      from_status: 'submitted',
      to_status: 'cancelled',
      actor_user_id: null,
      actor_type: 'system',
      note: null,
    });
    // AC4: onaylı siparişlerin rezervasyonu kalır (48 + 72 adet).
    expect(await o.stock(s.placed(s.approvedId))).toEqual({
      on_hand: '1000.000',
      reserved: '120.000',
    });
    // AC2: sepette yalnız B'nin kalemi kalır.
    expect(await cartSellers(s.who)).toEqual(archived ? [] : [s.b.seller.businessId]);
    // Bağlantı iptalinde ayrı sipariş bildirimi yok (K1 = A).
    const events = await platformRows(
      `select 1 from outbox_events where type = 'order.cancelled' and aggregate_id = $1`,
      [s.pending],
    );
    expect(events).toEqual([]);
  }

  it('US-025-AC2 US-025-AC3 US-025-AC4 toptancı bağlantıyı iptal eder', async () => {
    const s = await world();
    const res = await (
      await o.w.seller$(s.a.seller)
    ).post(`/api/v1/connections/${s.a.connectionId}/cancel`, {
      reason: 'payment_issue',
      confirm: true,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ cancelledOrders: 1 });
    await assertEffects(s);
  });

  it('US-025-AC2 US-025-AC3 perakendeci engelleyince (bağlantı iptal yolu) aynı etkiler', async () => {
    const s = await world();
    const res = await (
      await o.w.as(s.who.buyer.businessId, s.who.buyer.admin.userId)
    ).post('/api/v1/blocks', { sellerId: s.a.seller.businessId });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    await assertEffects(s);
  });

  it('US-025-AC3 F2.18 D1: platform arşivde bağlantıyı kapatır (endedBySide = platform)', async () => {
    const s = await world();
    const res = await http
      .http()
      .post(`/api/v1/admin/businesses/${s.who.buyer.businessId}/status`)
      .set(await http.bearer(operations))
      .send({ action: 'archive', reason: 'Test arxivi' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Arşivde sepetler 0048 tetikleyicisiyle zaten silinir; B'nin bağlantısı da kapanır.
    await assertEffects(s, true);
  });

  it('F4.5-T3 onay bekleyen sepet yalnız o toptancının kalemini taşıyorsa boşalır ve open olur', async () => {
    const who = await o.readyBuyer();
    const a = await o.sellerFor(who);
    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'every_order', approval_threshold = null where id = $1`,
      [who.branchId],
    );
    const staff = await o.w.branchMember(who, 'buyer_purchaser');
    const put = await o.w.putItem(who, a.product.caseId, '1', staff.userId);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const sent = await (
      await o.w.as(who.buyer.businessId, staff.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(202);

    const res = await (
      await o.w.seller$(a.seller)
    ).post(`/api/v1/connections/${a.connectionId}/cancel`, { reason: 'other', confirm: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [cart] = await businessRows<{ status: string; submitted_by_user_id: string | null }>(
      who.buyer.businessId,
      'select status, submitted_by_user_id from carts where branch_id = $1',
      [who.branchId],
    );
    expect(cart).toEqual({ status: 'open', submitted_by_user_id: null });
    expect(await cartSellers(who)).toEqual([]);
  });

  it('F4.5-R51 DEFINER çağıran kuralı: aktif bağlantıda 23514, yabancı işletme 42501; yeniden bağlanınca sepet silinmez', async () => {
    const who = await o.readyBuyer();
    const a = await o.sellerFor(who);
    const stranger = await o.readyBuyer();
    const client = await connectAsAppUser();
    const call = async (businessId: string, fn: string) => {
      await client.query('begin');
      try {
        await client.query(`select set_config('app.business_id', $1, true)`, [businessId]);
        await client.query(fn, [a.connectionId]);
        return 'ok';
      } catch (error) {
        return (error as { code?: string }).code;
      } finally {
        await client.query('rollback');
      }
    };
    try {
      const clear = `select connection_cancel_clear_cart($1, now())`;
      const orders = `select * from connection_cancel_submitted_orders($1, '{}', '{}', now())`;
      expect(await call(a.seller.businessId, clear)).toBe('23514');
      expect(await call(a.seller.businessId, orders)).toBe('23514');

      const put = await o.w.putItem(who, a.product.caseId, '1');
      expect(put.status).toBe(200);
      const cancel = await (
        await o.w.seller$(a.seller)
      ).post(`/api/v1/connections/${a.connectionId}/cancel`, { reason: 'other', confirm: true });
      expect(cancel.status).toBe(200);
      expect(await call(stranger.buyer.businessId, clear)).toBe('42501');
      expect(await call(stranger.buyer.businessId, orders)).toBe('42501');

      // Yeniden bağlanan çiftte eski bağlantı kimliğiyle çağrı yeni sepeti silmez.
      await o.connect(a.seller, who);
      const again = await o.w.putItem(who, a.product.caseId, '2');
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      await client.query('begin');
      await client.query(`select set_config('app.business_id', $1, true)`, [a.seller.businessId]);
      const removed = await client.query<{ n: number }>(
        'select connection_cancel_clear_cart($1, now()) as n',
        [a.connectionId],
      );
      await client.query('rollback');
      expect(removed.rows[0]?.n).toBe(0);
    } finally {
      await client.end();
    }
  });
});
