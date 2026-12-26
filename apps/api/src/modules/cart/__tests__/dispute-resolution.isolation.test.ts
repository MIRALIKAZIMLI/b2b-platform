// F5.4 itiraz çözümü: kiracı izolasyonu ve doğrudan SQL bekçileri (kart docs/tasks/F5.4.md;
// US-048 AC4; V11; R63; Mimar E1–E7; #129 a/b/c). Uygulama bağlantısı RLS'e tabi app_user; her SQL
// denemesi tek işlemde ve geri alınır (hata kodu döner). TS ↔ SQL toplam eşliği süper kullanıcıyla
// (tetikleyiciler kapalı, geri alınan işlemde) sentetik satırlarla sınanır.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { type OrderDetailView, orderTotals } from '@b2b/shared';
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
const PAST = new Date(Math.floor((Date.now() - 50 * HOUR) / 60_000) * 60_000);
const BRANCH = { lat: 40.409264, lng: 49.867092 };

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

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

describe('F5.4-ISO itiraz çözümü: izolasyon ve DB bekçileri', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let clock: FixedClock;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.4 izolasyon');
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

  interface Disputed {
    readonly placed: PlacedOrder;
    readonly deliveryId: string;
    readonly disputeId: string;
    readonly itemId: string;
    readonly qtyApproved: string;
  }

  async function disputed(): Promise<Disputed> {
    clock.set(PAST);
    const placed = await o.preparing({ qty: '4' });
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
    clock.set(new Date(PAST.getTime() + HOUR));
    const res = await (
      await o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId)
    ).post(`/api/v1/orders/${placed.orderId}/dispute`, { type: 'damaged', description: 'Əzik' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = res.body as OrderDetailView;
    const item = view.items[0];
    if (item === undefined || item.qtyApproved === null || view.dispute === null) {
      throw new Error('itiraz yok');
    }
    return {
      placed,
      deliveryId,
      disputeId: view.dispute.id,
      itemId: item.id,
      qtyApproved: item.qtyApproved,
    };
  }

  const sellerCtx = (t: Disputed) => ({
    businessId: t.placed.seller.businessId,
    userId: t.placed.seller.admin.userId,
  });
  const buyerCtx = (t: Disputed) => ({
    businessId: t.placed.who.buyer.businessId,
    userId: t.placed.who.buyer.admin.userId,
  });

  /** Servisin sırası (satıcı bağlamı): satır → değişiklik → itiraz → teslimat. Sipariş çağıranda. */
  async function stepsBeforeOrder(
    c: Client,
    t: Disputed,
    decision: 'accepted' | 'rejected',
    qty = '3',
  ): Promise<void> {
    if (decision === 'accepted') {
      await c.query('update order_items set qty_delivered = $2 where id = $1', [t.itemId, qty]);
      await c.query(
        `insert into order_item_changes (id, order_item_id, order_id, seller_id, buyer_id, old_qty,
                                         new_qty, kind, user_id, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'dispute', $8, now())`,
        [
          randomUUID(),
          t.itemId,
          t.placed.orderId,
          t.placed.seller.businessId,
          t.placed.who.buyer.businessId,
          t.qtyApproved,
          qty,
          t.placed.seller.admin.userId,
        ],
      );
    }
    await c.query(
      `update disputes set status = $2, resolution_note = 'Not', resolved_by = $3,
              resolved_at = now(), updated_at = now() where id = $1`,
      [t.disputeId, decision, t.placed.seller.admin.userId],
    );
    await c.query(`update deliveries set status = 'resolved', updated_at = now() where id = $1`, [
      t.deliveryId,
    ]);
  }

  it('F5.4-AC6 uç: perakendeci 403; başka toptancı 404; durum değişmez', async () => {
    const t = await disputed();
    const body = { decision: 'reject', note: 'Kanıt' };
    const buyer = await (
      await o.w.as(t.placed.who.buyer.businessId, t.placed.who.buyer.admin.userId)
    ).post(`/api/v1/orders/${t.placed.orderId}/resolve-dispute`, body);
    expect(buyer.status).toBe(403);
    const other = await o.preparing();
    const foreign = await (
      await o.w.seller$(other.seller)
    ).post(`/api/v1/orders/${t.placed.orderId}/resolve-dispute`, body);
    expect(foreign.status).toBe(404);
    expect(await o.status(t.placed)).toBe('disputed');
  });

  it('F5.4-AC5 DB: alıcı ve platform itirazı / teslim miktarını güncelleyemez (satır etkilenmez); bağlamsız 42501', async () => {
    const t = await disputed();
    for (const ctx of [buyerCtx(t), { platform: true }]) {
      expect(
        await sqlAs(ctx, async (c) => {
          const a = await c.query(
            `update disputes set status = 'accepted', resolution_note = 'x', resolved_by = $2,
                    resolved_at = now() where id = $1`,
            [t.disputeId, t.placed.who.buyer.admin.userId],
          );
          const b = await c.query('update order_items set qty_delivered = 1 where id = $1', [
            t.itemId,
          ]);
          if (a.rowCount !== 0 || b.rowCount !== 0)
            throw Object.assign(new Error(), { code: 'rows' });
        }),
        JSON.stringify(ctx),
      ).toBe('ok');
    }
    // Satıcı bağlamında başka kullanıcı adına çözüm 42501.
    expect(
      await sqlAs(sellerCtx(t), (c) =>
        c.query(
          `update disputes set status = 'rejected', resolution_note = 'x', resolved_by = $2,
                  resolved_at = now() where id = $1`,
          [t.disputeId, t.placed.who.buyer.admin.userId],
        ),
      ),
    ).toBe('42501');
  });

  it('F5.4-AC5 DB: artış / eşit miktar / ikinci yazım 23514; notsuz çözüm 23514; kabul satırsız, ret satırlı 23514; teslimat itiraz çözülmeden 42501', async () => {
    const t = await disputed();
    const ctx = sellerCtx(t);
    for (const qty of ['5', t.qtyApproved]) {
      expect(
        await sqlAs(ctx, (c) =>
          c.query('update order_items set qty_delivered = $2 where id = $1', [t.itemId, qty]),
        ),
        qty,
      ).toBe('23514');
    }
    expect(
      await sqlAs(ctx, async (c) => {
        await c.query('update order_items set qty_delivered = 2 where id = $1', [t.itemId]);
        await c.query('update order_items set qty_delivered = 1 where id = $1', [t.itemId]);
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, (c) =>
        c.query(
          `update disputes set status = 'rejected', resolved_by = $2, resolved_at = now()
            where id = $1`,
          [t.disputeId, ctx.userId],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, (c) =>
        c.query(
          `update disputes set status = 'accepted', resolution_note = 'x', resolved_by = $2,
                  resolved_at = now() where id = $1`,
          [t.disputeId, ctx.userId],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, async (c) => {
        await c.query('update order_items set qty_delivered = 1 where id = $1', [t.itemId]);
        await c.query(
          `update disputes set status = 'rejected', resolution_note = 'x', resolved_by = $2,
                  resolved_at = now() where id = $1`,
          [t.disputeId, ctx.userId],
        );
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, (c) =>
        c.query(`update deliveries set status = 'resolved', updated_at = now() where id = $1`, [
          t.deliveryId,
        ]),
      ),
    ).toBe('42501');
    // Değişiklik kaydı satırla uyuşmalı (yanlış eski miktar 23514) ve kind listesi dışı 23514.
    for (const [kind, oldQty] of [
      ['dispute', '9'],
      ['other', t.qtyApproved],
    ] as const) {
      expect(
        await sqlAs(ctx, async (c) => {
          await c.query('update order_items set qty_delivered = 2 where id = $1', [t.itemId]);
          await c.query(
            `insert into order_item_changes (id, order_item_id, order_id, seller_id, buyer_id,
                                             old_qty, new_qty, kind, user_id, created_at)
             values ($1, $2, $3, $4, $5, $6, 2, $7, $8, now())`,
            [
              randomUUID(),
              t.itemId,
              t.placed.orderId,
              t.placed.seller.businessId,
              t.placed.who.buyer.businessId,
              oldQty,
              kind,
              ctx.userId,
            ],
          );
        }),
        kind,
      ).toBe('23514');
    }
  });

  it('F5.4-AC5 DB: kabulde toplam satırlarla tutarsızsa 23514, doğruysa geçer; retde toplam değişirse 23514; geçmiş satıcı kullanıcısıyla', async () => {
    const t = await disputed();
    const ctx = sellerCtx(t);
    const update = (c: Client, total: string | null) =>
      total === null
        ? c.query(
            `update orders set status = 'delivered', delivered_at = now(), updated_at = now()
              where id = $1`,
            [t.placed.orderId],
          )
        : c.query(
            `update orders o set status = 'delivered', delivered_at = now(), updated_at = now(),
                    subtotal = x.subtotal, discount_total = x.discount_total,
                    vat_total = x.vat_total, total = $2::numeric
               from order_totals_from_items($1) x where o.id = $1`,
            [t.placed.orderId, total],
          );
    const [row] = await businessRows<{ total: string }>(
      t.placed.seller.businessId,
      'select total::text from orders where id = $1',
      [t.placed.orderId],
    );
    expect(
      await sqlAs(ctx, async (c) => {
        await stepsBeforeOrder(c, t, 'accepted');
        await update(c, '0.01');
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, async (c) => {
        await stepsBeforeOrder(c, t, 'accepted');
        // Satırlar azaldı ama toplam eski kaldı.
        await update(c, null);
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, async (c) => {
        await stepsBeforeOrder(c, t, 'accepted');
        const totals = await c.query<{ total: string }>(
          'select total::text from order_totals_from_items($1)',
          [t.placed.orderId],
        );
        await update(c, totals.rows[0]?.total ?? '0');
      }),
    ).toBe('ok');
    expect(
      await sqlAs(ctx, async (c) => {
        await stepsBeforeOrder(c, t, 'rejected');
        await update(c, '1.00');
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, async (c) => {
        await stepsBeforeOrder(c, t, 'rejected');
        await update(c, null);
        await c.query(
          `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status,
                                             to_status, actor_user_id, actor_type, created_at)
           values ($1, $2, $3, $4, 'disputed', 'delivered', $5, 'user', now())`,
          [
            randomUUID(),
            t.placed.orderId,
            t.placed.seller.businessId,
            t.placed.who.buyer.businessId,
            t.placed.who.buyer.admin.userId,
          ],
        );
      }),
    ).toBe('42501');
    expect(row?.total).toBeDefined();
  });

  it("F5.4-AC7 (a) teslim borcunun vadesi DB'de: yanlış vade 23514, teslim günü + vade geçer", async () => {
    const t = await disputed();
    const ctx = sellerCtx(t);
    const insert = (c: Client, due: string) =>
      c.query(
        `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit,
                                     order_id, due_date, posted_at, created_by, created_at)
         select $1, o.seller_id, o.buyer_id, o.currency_code, 'order_delivered', o.total, 0, o.id,
                ${due}, now(), $3, now()
           from orders o where o.id = $2`,
        [randomUUID(), t.placed.orderId, ctx.userId],
      );
    const finish = async (c: Client) => {
      await stepsBeforeOrder(c, t, 'rejected');
      await c.query(
        `update orders set status = 'delivered', delivered_at = now(), updated_at = now() where id = $1`,
        [t.placed.orderId],
      );
    };
    expect(
      await sqlAs(ctx, async (c) => {
        await finish(c);
        await insert(c, `ledger_order_due_date($2) + 1`);
      }),
    ).toBe('23514');
    expect(
      await sqlAs(ctx, async (c) => {
        await finish(c);
        await insert(c, `ledger_order_due_date($2)`);
      }),
    ).toBe('ok');
  });

  it('F5.4-AC7 (b) DEFINER: alıcı bağlamında delivery_failed_recipients 42501; delivery_notify_seller_staff yalnız alıcı, sabit tür listesi (22023), dönüşsüz; order_notify_dispute_resolved yalnız satıcı', async () => {
    const t = await disputed();
    expect(
      await sqlAs(buyerCtx(t), (c) =>
        c.query('select * from delivery_failed_recipients($1)', [t.deliveryId]),
      ),
    ).toBe('42501');
    const seller = await sqlAs(sellerCtx(t), async (c) => {
      const res = await c.query<{ user_id: string }>(
        'select user_id from delivery_failed_recipients($1)',
        [t.deliveryId],
      );
      if (!res.rows.some((r) => r.user_id === t.placed.seller.admin.userId)) {
        throw Object.assign(new Error(), { code: 'missing' });
      }
    });
    expect(seller).toBe('ok');
    const notify = (type: string, code: string) => (c: Client) =>
      c.query('select delivery_notify_seller_staff($1, $2, $3) as r', [t.deliveryId, type, code]);
    expect(await sqlAs(sellerCtx(t), notify('order.disputed', 'damaged'))).toBe('42501');
    expect(await sqlAs({ platform: true }, notify('order.disputed', 'damaged'))).toBe('42501');
    for (const [type, code] of [
      ['delivery.failed', 'buyer'],
      ['order.disputed', 'Gizli açıklama'],
      ['order.delivered', 'damaged'],
    ] as const) {
      expect(await sqlAs(buyerCtx(t), notify(type, code)), `${type} ${code}`).toBe('22023');
    }
    // Teslimat o olayın durumunda değilse 23514 (itirazlıyken "teslim kesinleşti" yazılamaz).
    expect(await sqlAs(buyerCtx(t), notify('order.delivered', 'buyer'))).toBe('23514');
    expect(
      await sqlAs(buyerCtx(t), async (c) => {
        const res = await c.query<{ r: unknown }>(
          'select delivery_notify_seller_staff($1, $2, $3) as r',
          [t.deliveryId, 'order.disputed', 'damaged'],
        );
        if (res.rows[0]?.r !== null && res.rows[0]?.r !== '') {
          throw Object.assign(new Error(), { code: 'returned' });
        }
      }),
    ).toBe('ok');
    const resolved = (decision: string) => (c: Client) =>
      c.query('select order_notify_dispute_resolved($1, $2)', [t.placed.orderId, decision]);
    expect(await sqlAs(buyerCtx(t), resolved('accepted'))).toBe('42501');
    expect(await sqlAs(sellerCtx(t), resolved('yes'))).toBe('22023');
    // Sipariş henüz itirazla kesinleşmedi.
    expect(await sqlAs(sellerCtx(t), resolved('accepted'))).toBe('23514');
  });

  it('F5.4-E2 TS ↔ SQL toplam eşliği: order_totals_from_items = @b2b/shared orderTotals (KDV dahil/hariç, indirim, sıfır, yuvarlama sınırı)', async () => {
    const t = await disputed();
    const lines = [
      {
        unitPrice: '10.0050',
        baseUnitPrice: '12.0000',
        vatRate: '18.00',
        vatIncluded: true,
        qty: '3.000',
      },
      {
        unitPrice: '0.3333',
        baseUnitPrice: '0.3333',
        vatRate: '18.00',
        vatIncluded: false,
        qty: '7.000',
      },
      {
        unitPrice: '99.9950',
        baseUnitPrice: '100.0000',
        vatRate: '0.00',
        vatIncluded: true,
        qty: '1.500',
      },
      {
        unitPrice: '5.0000',
        baseUnitPrice: '4.0000',
        vatRate: '10.00',
        vatIncluded: false,
        qty: '0.000',
      },
      {
        unitPrice: '1.1150',
        baseUnitPrice: '1.2000',
        vatRate: '18.00',
        vatIncluded: true,
        qty: '11.000',
      },
      {
        unitPrice: '0.0050',
        baseUnitPrice: '0.0100',
        vatRate: '18.00',
        vatIncluded: false,
        qty: '1.000',
      },
    ];
    const client = await connectAsSuperuser();
    try {
      await client.query('begin');
      await client.query("set local session_replication_role = 'replica'");
      for (const line of lines) {
        await client.query(
          `insert into order_items (id, order_id, seller_id, buyer_id, variant_id, packaging_id,
                                    name_snapshot, unit_code, base_qty_per_unit, qty_ordered,
                                    qty_approved, unit_price, base_unit_price, price_source,
                                    line_total, vat_rate, vat_included, created_at)
           select $1, i.order_id, i.seller_id, i.buyer_id, i.variant_id, i.packaging_id,
                  i.name_snapshot, i.unit_code, 1, 99, $2, $3, $4, 'default_list', 0, $5, $6, now()
             from (select * from order_items where id = $7) i`,
          [
            randomUUID(),
            line.qty,
            line.unitPrice,
            line.baseUnitPrice,
            line.vatRate,
            line.vatIncluded,
            t.itemId,
          ],
        );
      }
      // Kopyalar kaynak satırdan alındıktan sonra kaynak satır çıkarılır (yalnız sentetik satırlar kalır).
      await client.query('delete from order_items where id = $1', [t.itemId]);
      const res = await client.query<{
        subtotal: string;
        discount_total: string;
        vat_total: string;
        total: string;
      }>(
        `select subtotal::text, discount_total::text, vat_total::text, total::text
           from order_totals_from_items($1)`,
        [t.placed.orderId],
      );
      const sqlTotals = res.rows[0];
      const count = await client.query<{ n: string }>(
        'select count(*)::text as n from order_items where order_id = $1',
        [t.placed.orderId],
      );
      expect(count.rows[0]?.n).toBe(String(lines.length));
      const ts = orderTotals(lines);
      expect({
        subtotal: sqlTotals?.subtotal,
        discountTotal: sqlTotals?.discount_total,
        vatTotal: sqlTotals?.vat_total,
        total: sqlTotals?.total,
      }).toEqual(ts);
    } finally {
      await client.query('rollback').catch(() => undefined);
      await client.end();
    }
  });
});
