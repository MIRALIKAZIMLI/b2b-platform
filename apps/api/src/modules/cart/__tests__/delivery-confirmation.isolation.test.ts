// F5.3a-AC8 / AC10 teslim onayı ve itirazın kiracı izolasyonu ve DB bekçileri (R62, R63; Mimar E1,
// ONAYLA şartları 1, 2, 4; test-strategy §3.2). Uç: başka şubenin kullanıcısı ve başka işletme 404,
// toptancı 403. Veritabanı (app_user, doğrudan SQL): yanlış tutar / para birimi `order_delivered`
// 23514; `delivered` olmayan siparişe borç 23514; platform 42501; borçsuz `delivered` commit'te 23514
// (toplamı 0 olan sipariş hariç); kullanıcısız (sistem) onay süre dolmadan 42501; alıcı teslimatta
// yalnız durum ve `updated_at`'i, yalnız `delivered_pending → confirmed | disputed` değiştirir.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser, connectAsSuperuser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  businessRows,
  CartWorld,
  newRegion,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const HOUR = 3_600_000;
/** Süresi dolmuş fikstür: gerçek saatten 50 saat geride kaydedilen teslim. */
const PAST = new Date(Math.floor((Date.now() - 50 * HOUR) / 60_000) * 60_000);
const BRANCH = { lat: 40.409264, lng: 49.867092 };

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

/**
 * app_user bağlantısında tek işlem. Varsayılan sonda geri alınır; `commit` ile işlenir (ertelenmiş
 * kısıt commit'te çalışır). Hata kodu döner (başarıda 'ok').
 */
async function sqlAs(
  context: { businessId?: string; userId?: string; platform?: boolean },
  work: (client: Client) => Promise<unknown>,
  commit = false,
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
    if (commit) await client.query('commit');
    return 'ok';
  } catch (error) {
    return (error as { code?: string }).code;
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

describe('F5.3a-ISO teslim onayı ve itiraz: izolasyon ve DB bekçileri', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let clock: FixedClock;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.3a izolasyon');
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

  interface Pending {
    readonly placed: PlacedOrder;
    readonly deliveryId: string;
  }

  async function pending(at = PAST): Promise<Pending> {
    clock.set(at);
    const placed = await o.preparing();
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    expect((await o.departAs(placed, deliveryId, courier.userId)).status).toBe(200);
    const res = await (
      await o.w.as(placed.seller.businessId, courier.userId)
    )
      .post(`/api/v1/deliveries/${deliveryId}/delivered`, BRANCH)
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { placed, deliveryId };
  }

  const buyerCtx = (placed: PlacedOrder, withUser = true) => ({
    businessId: placed.who.buyer.businessId,
    ...(withUser ? { userId: placed.who.buyer.admin.userId } : {}),
  });

  async function orderOf(placed: PlacedOrder) {
    const [row] = await businessRows<{ total: string; currency_code: string; status: string }>(
      placed.seller.businessId,
      'select total::text, currency_code, status from orders where id = $1',
      [placed.orderId],
    );
    if (row === undefined) throw new Error('sipariş yok');
    return row;
  }

  /** Alıcı bağlamında onay adımları (servisin yaptığı sıra): teslimat → sipariş → geçmiş. */
  async function settle(c: Client, t: Pending, userId: string | null, auto: boolean) {
    await c.query(`update deliveries set status = 'confirmed', updated_at = now() where id = $1`, [
      t.deliveryId,
    ]);
    await c.query(
      `update orders set status = 'delivered', delivered_at = now(), auto_confirmed = $2,
              updated_at = now() where id = $1`,
      [t.placed.orderId, auto],
    );
    await c.query(
      `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status, to_status,
                                         actor_user_id, actor_type, created_at)
       values ($1, $2, $3, $4, 'delivered_pending_confirmation', 'delivered', $5, $6, now())`,
      [
        randomUUID(),
        t.placed.orderId,
        t.placed.seller.businessId,
        t.placed.who.buyer.businessId,
        userId,
        userId === null ? 'system' : 'user',
      ],
    );
  }

  function ledgerInsert(
    t: Pending,
    values: { debit: string; currency: string; createdBy: string | null },
  ): [string, unknown[]] {
    return [
      `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit,
                                   order_id, due_date, posted_at, created_by, created_at)
       values ($1, $2, $3, $4, 'order_delivered', $5, 0, $6, ledger_order_due_date($6), now(), $7, now())`,
      // F5.4 (#129 a): vade DB'de doğrulanır; doğru kayıt teslim günü + vade ile yazılır.
      [
        randomUUID(),
        t.placed.seller.businessId,
        t.placed.who.buyer.businessId,
        values.currency,
        values.debit,
        t.placed.orderId,
        values.createdBy,
      ],
    ];
  }

  it('F5.3a-AC10 uç: toptancı 403; başka işletmenin perakendecisi ve başka şubenin üyesi 404', async () => {
    const t = await pending();
    clock.set(new Date(PAST.getTime() + HOUR));
    const paths = ['confirm-delivery', 'dispute'];
    const body = { type: 'missing', description: 'yox' };
    for (const path of paths) {
      const seller = await (
        await o.w.seller$(t.placed.seller)
      ).post(`/api/v1/orders/${t.placed.orderId}/${path}`, body);
      expect(seller.status, path).toBe(403);
      const stranger = await o.readyBuyer();
      const foreign = await (
        await o.w.as(stranger.buyer.businessId, stranger.buyer.admin.userId)
      ).post(`/api/v1/orders/${t.placed.orderId}/${path}`, body);
      expect(foreign.status, path).toBe(404);
      const otherBranch = await o.w.newBranch(t.placed.who.buyer);
      const member = await o.w.branchMember(t.placed.who, 'buyer_branch_staff', otherBranch);
      const scoped = await (
        await o.w.as(t.placed.who.buyer.businessId, member.userId)
      ).post(`/api/v1/orders/${t.placed.orderId}/${path}`, body);
      expect(scoped.status, path).toBe(404);
    }
    expect((await orderOf(t.placed)).status).toBe('delivered_pending_confirmation');
    // Aynı şubenin şube kapsamlı üyesi onaylayabilir.
    const own = await o.w.branchMember(t.placed.who, 'buyer_branch_staff');
    const ok = await (
      await o.w.as(t.placed.who.buyer.businessId, own.userId)
    ).post(`/api/v1/orders/${t.placed.orderId}/confirm-delivery`, {});
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it("F5.3a-AC8 DB: yanlış tutar / para birimi 23514; delivered olmayan siparişe borç 23514; platform 42501; borçsuz delivered commit'te 23514", async () => {
    const t = await pending();
    const order = await orderOf(t.placed);
    const user = t.placed.who.buyer.admin.userId;
    // delivered olmadan borç yazılamaz.
    expect(
      await sqlAs(buyerCtx(t.placed), (c) =>
        c.query(
          ...ledgerInsert(t, {
            debit: order.total,
            currency: order.currency_code,
            createdBy: user,
          }),
        ),
      ),
    ).toBe('23514');
    for (const wrong of [
      { debit: '1.00', currency: order.currency_code },
      { debit: order.total, currency: order.currency_code === 'USD' ? 'AZN' : 'USD' },
    ]) {
      expect(
        await sqlAs(buyerCtx(t.placed), async (c) => {
          await settle(c, t, user, false);
          await c.query(...ledgerInsert(t, { ...wrong, createdBy: user }));
        }),
        JSON.stringify(wrong),
      ).toBe('23514');
    }
    // Doğru kayıt geçer (geri alınır).
    expect(
      await sqlAs(buyerCtx(t.placed), async (c) => {
        await settle(c, t, user, false);
        await c.query(
          ...ledgerInsert(t, {
            debit: order.total,
            currency: order.currency_code,
            createdBy: user,
          }),
        );
      }),
    ).toBe('ok');
    // Platform bağlamı cariye yazamaz.
    expect(
      await sqlAs({ platform: true }, (c) =>
        c.query(
          ...ledgerInsert(t, {
            debit: order.total,
            currency: order.currency_code,
            createdBy: null,
          }),
        ),
      ),
    ).toBe('42501');
    // Borçsuz delivered: ertelenmiş kısıt commit'te reddeder.
    expect(await sqlAs(buyerCtx(t.placed), (c) => settle(c, t, user, false), true)).toBe('23514');
    expect((await orderOf(t.placed)).status).toBe('delivered_pending_confirmation');
  });

  it('F5.3a-AC8 DB (E6): toplamı 0 olan sipariş borçsuz delivered olur', async () => {
    const t = await pending();
    // Toplamı 0 sipariş arayüzden oluşmaz (S1 = B); bekçileri atlayan süper kullanıcı oturumuyla kurulur.
    const admin = await connectAsSuperuser();
    try {
      await admin.query("set session_replication_role = 'replica'");
      await admin.query(
        'update orders set subtotal = 0, vat_total = 0, discount_total = 0, total = 0 where id = $1',
        [t.placed.orderId],
      );
    } finally {
      await admin.end();
    }
    const user = t.placed.who.buyer.admin.userId;
    expect(await sqlAs(buyerCtx(t.placed), (c) => settle(c, t, user, false), true)).toBe('ok');
    expect((await orderOf(t.placed)).status).toBe('delivered');
  });

  it('F5.3a-AC8 DB (ONAYLA 1): kullanıcısız sistem onayı süre dolmadan 42501, süre dolunca geçer', async () => {
    const early = await pending(new Date(Date.now() - HOUR));
    expect(await sqlAs(buyerCtx(early.placed, false), (c) => settle(c, early, null, true))).toBe(
      '42501',
    );
    const due = await pending();
    const order = await orderOf(due.placed);
    expect(
      await sqlAs(
        buyerCtx(due.placed, false),
        async (c) => {
          await settle(c, due, null, true);
          await c.query(
            ...ledgerInsert(due, {
              debit: order.total,
              currency: order.currency_code,
              createdBy: null,
            }),
          );
        },
        true,
      ),
    ).toBe('ok');
    // Kişi otomatik onay işaretleyemez.
    const person = await pending();
    expect(
      await sqlAs(buyerCtx(person.placed), (c) =>
        settle(c, person, person.placed.who.buyer.admin.userId, true),
      ),
    ).toBe('23514');
  });

  it('F5.3a-AC8 DB (ONAYLA 2): alıcı teslimatta yalnız durum + updated_at, yalnız delivered_pending → confirmed | disputed', async () => {
    const t = await pending();
    const ctx = buyerCtx(t.placed);
    for (const statement of [
      `update deliveries set status = 'in_transit' where id = $1`,
      `update deliveries set status = 'confirmed', courier_membership_id = null where id = $1`,
      `update deliveries set status = 'confirmed', auto_confirm_at = now() + interval '9 days' where id = $1`,
    ]) {
      expect(await sqlAs(ctx, (c) => c.query(statement, [t.deliveryId])), statement).toBe('23514');
    }
    // Hatırlatma işareti app_user'a hiç verilmez (kolon izni yok; yalnız DEFINER yazar).
    expect(
      await sqlAs(ctx, (c) =>
        c.query(`update deliveries set confirm_reminder_sent_at = now() where id = $1`, [
          t.deliveryId,
        ]),
      ),
    ).toBe('42501');
    // Sipariş hâlâ onay bekliyorken teslimatı tek başına onaylamak serbest (sipariş geçişi aynı
    // işlemde gelir, ertelenmiş kısıt borcu ister); itiraz için sipariş de disputed olmalı.
    expect(
      await sqlAs(ctx, (c) =>
        c.query(`update deliveries set status = 'disputed', updated_at = now() where id = $1`, [
          t.deliveryId,
        ]),
      ),
    ).toBe('ok');
    // Satıcı alıcının itirazını açamaz; alıcı kendi adına olmayan itiraz açamaz.
    const insertDispute = (openedBy: string) =>
      `insert into disputes (id, delivery_id, order_id, seller_id, buyer_id, type, description, status, opened_by, created_at, updated_at)
       values ('${randomUUID()}', '${t.deliveryId}', '${t.placed.orderId}', '${t.placed.seller.businessId}',
               '${t.placed.who.buyer.businessId}', 'missing', 'x', 'open', '${openedBy}', now(), now())`;
    expect(
      await sqlAs(
        { businessId: t.placed.seller.businessId, userId: t.placed.seller.admin.userId },
        (c) => c.query(insertDispute(t.placed.seller.admin.userId)),
      ),
    ).toBe('42501');
    expect(await sqlAs(ctx, (c) => c.query(insertDispute(t.placed.seller.admin.userId)))).toBe(
      '42501',
    );
    // Sipariş ve teslimat disputed olmadan itiraz satırı yazılamaz.
    expect(await sqlAs(ctx, (c) => c.query(insertDispute(t.placed.who.buyer.admin.userId)))).toBe(
      '23514',
    );
  });
});
