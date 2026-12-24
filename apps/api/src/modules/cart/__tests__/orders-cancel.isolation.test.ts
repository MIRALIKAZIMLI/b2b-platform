// F4.5-ISO sipariş iptalinin kiracı izolasyonu ve kapsamı (R44, R50; plan T2; test-strategy §3.2).
// Uç: başka işletmenin siparişi 404; perakendecide `orders.cancel_own` `branch` kapsamı yalnız kendi
// şubesi; izni olmayan rol 403. Veritabanı (app_user, doğrudan SQL): alıcı yalnız `submitted →
// cancelled` ve yalnız üç kolon yazar; satıcı `submitted` siparişi iptal edemez; geçmişe sahte
// `system` kaydı ve gerekçesiz satıcı iptali yazılamaz; sipariş hareketleri durumuna uyar (#113 N1);
// iptal alıcıları DEFINER'ı üçüncü işletmeye boş döner.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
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
import { OrderWorld } from './order-fixtures';

const NOW = new Date('2026-12-23T11:00:00Z');

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

/** app_user bağlantısında tek işlem; sonunda geri alınır. Hata kodu döner (başarıda 'ok'). */
async function sqlAs(
  context: { businessId: string; userId?: string },
  work: (client: Client) => Promise<unknown>,
): Promise<string | undefined> {
  const client = await connectAsAppUser();
  try {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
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

describe('F4.5-ISO sipariş iptali kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.5 izolasyon');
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

  it('F4.5-AC4 başka perakendeci ve başka toptancı siparişi göremez (404); sipariş değişmez', async () => {
    const placed = await o.place();
    const otherBuyer = await o.place();
    const viaOtherBuyer = await o.cancelAs(
      otherBuyer.who.buyer.businessId,
      otherBuyer.who.buyer.admin.userId,
      placed.orderId,
    );
    expect(viaOtherBuyer.status).toBe(404);
    await o.approve(placed);
    const viaOtherSeller = await o.cancelAs(
      otherBuyer.seller.businessId,
      otherBuyer.seller.admin.userId,
      placed.orderId,
    );
    expect(viaOtherSeller.status).toBe(404);
    expect(await o.status(placed)).toBe('approved');
  });

  it('F4.5-AC4 T2: şube kapsamlı yönetici yalnız kendi şubesinin siparişini iptal eder', async () => {
    const placed = await o.place();
    const otherBranch = await o.w.newBranch(placed.who.buyer);
    const outsider = await o.w.branchMember(placed.who, 'buyer_branch_admin', otherBranch);
    const out = await o.cancelAs(placed.who.buyer.businessId, outsider.userId, placed.orderId);
    expect(out.status).toBe(404);
    expect(await o.status(placed)).toBe('submitted');

    const insider = await o.w.branchMember(placed.who, 'buyer_branch_admin');
    const ok = await o.cancelAs(placed.who.buyer.businessId, insider.userId, placed.orderId);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it('F4.5-AC4 izni olmayan rol 403: perakendecide satın alma sorumlusu, toptancıda satış müdürü', async () => {
    const placed = await o.place();
    const purchaser = await o.w.branchMember(placed.who, 'buyer_purchaser');
    const buyerRes = await o.cancelAs(
      placed.who.buyer.businessId,
      purchaser.userId,
      placed.orderId,
    );
    expect(buyerRes.status).toBe(403);
    expect(code(buyerRes.body)).toBe('PERMISSION_DENIED');

    await o.approve(placed);
    const manager = await addMember(placed.seller.businessId, 'seller_sales_manager');
    const sellerRes = await o.cancelAs(placed.seller.businessId, manager.userId, placed.orderId);
    expect(sellerRes.status).toBe(403);
    expect(code(sellerRes.body)).toBe('PERMISSION_DENIED');
    expect(await o.status(placed)).toBe('approved');
  });

  it('F4.5-GRD alıcı doğrudan SQL ile yalnız submitted → cancelled yazar; başka kolon/geçiş reddedilir', async () => {
    const placed = await o.place();
    const buyer = {
      businessId: placed.who.buyer.businessId,
      userId: placed.who.buyer.admin.userId,
    };
    const id = placed.orderId;
    expect(
      await sqlAs(buyer, (c) =>
        c.query(`update orders set status = 'approved', approved_at = now() where id = $1`, [id]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs(buyer, (c) =>
        c.query(
          `update orders set status = 'cancelled', cancelled_at = now(), total = 0 where id = $1`,
          [id],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(buyer, (c) =>
        c.query(`update orders set status = 'cancelled' where id = $1`, [id]),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(buyer, (c) =>
        c.query(`update orders set status = 'cancelled', cancelled_at = now() where id = $1`, [id]),
      ),
    ).toBe('ok');
    // Satıcı bekleyen siparişi doğrudan iptal edemez (onay/red yolu).
    expect(
      await sqlAs(
        { businessId: placed.seller.businessId, userId: placed.seller.admin.userId },
        (c) =>
          c.query(`update orders set status = 'cancelled', cancelled_at = now() where id = $1`, [
            id,
          ]),
      ),
    ).toBe('23514');
  });

  it('F4.5-GRD geçmiş: sahte system kaydı 42501; alıcı ve satıcı iptali gerekçesiz 23514; alıcı iptalini satıcı yazamaz', async () => {
    const placed = await o.place();
    const seller = { businessId: placed.seller.businessId, userId: placed.seller.admin.userId };
    const buyer = {
      businessId: placed.who.buyer.businessId,
      userId: placed.who.buyer.admin.userId,
    };
    const insert = (actorType: string, actor: string | null, from: string, note: string | null) =>
      `insert into order_status_history (id, order_id, seller_id, buyer_id, from_status, to_status,
         actor_user_id, actor_type, note, created_at)
       values ('${randomUUID()}', '${placed.orderId}', '${placed.seller.businessId}',
         '${placed.who.buyer.businessId}', '${from}', 'cancelled',
         ${actor === null ? 'null' : `'${actor}'`}, '${actorType}',
         ${note === null ? 'null' : `'${note}'`}, now())`;
    const cancelFirst = `update orders set status = 'cancelled', cancelled_at = now() where id = '${placed.orderId}'`;
    expect(
      await sqlAs(buyer, async (c) => {
        await c.query(cancelFirst);
        await c.query(insert('system', null, 'submitted', null));
      }),
    ).toBe('42501');
    // F5.1a (#117 L1): alıcı iptalinde de gerekçe DB'de zorunlu (önceden yalnız uygulama denetliyordu).
    expect(
      await sqlAs(buyer, async (c) => {
        await c.query(cancelFirst);
        await c.query(insert('user', buyer.userId, 'submitted', null));
      }),
    ).toBe('23514');
    expect(
      await sqlAs(buyer, async (c) => {
        await c.query(cancelFirst);
        await c.query(insert('user', buyer.userId, 'submitted', 'Səhv'));
      }),
    ).toBe('ok');

    await o.approve(placed);
    const sellerCancel = `update orders set status = 'cancelled', cancelled_at = now() where id = '${placed.orderId}'`;
    expect(
      await sqlAs(seller, async (c) => {
        await c.query(sellerCancel);
        await c.query(insert('user', seller.userId, 'approved', null));
      }),
    ).toBe('23514');
    expect(
      await sqlAs(seller, async (c) => {
        await c.query(sellerCancel);
        await c.query(insert('user', buyer.userId, 'approved', 'x'));
      }),
    ).toBe('42501');
  });

  it('F4.5-N1 sipariş hareketi durumuna uyar: onaylı siparişe reserve, bekleyen siparişe release 23514', async () => {
    const placed = await o.place({ stock: '100' });
    await o.approve(placed);
    // Aynı toptancıdan bekleyen ikinci sipariş (depoda 48 adet ayrılmış; release eksiye düşmez).
    const pendingId = await o.submit(placed.who, placed.product.caseId, '1');
    const seller = { businessId: placed.seller.businessId, userId: placed.seller.admin.userId };
    const move = (type: string, delta: string, orderId: string) =>
      `insert into stock_movements (id, seller_id, warehouse_id, variant_id, type, on_hand_delta,
         reserved_delta, order_id, created_by, created_at)
       values ('${randomUUID()}', '${placed.seller.businessId}', '${placed.warehouseId}',
         '${placed.product.variantId}', '${type}', 0, ${delta}, '${orderId}',
         '${placed.seller.admin.userId}', now())`;
    expect(await sqlAs(seller, (c) => c.query(move('release', '-1', pendingId)))).toBe('23514');
    expect(await sqlAs(seller, (c) => c.query(move('reserve', '1', placed.orderId)))).toBe('23514');
    expect(await sqlAs(seller, (c) => c.query(move('reserve', '1', pendingId)))).toBe('ok');
    expect(await sqlAs(seller, (c) => c.query(move('release', '-1', placed.orderId)))).toBe('ok');
  });

  it('F4.5-ISO iptal alıcıları DEFINER üçüncü işletmeye boş, platform bağlamına 42501', async () => {
    const placed = await o.place();
    const other = await o.place();
    expect(
      (await o.cancelAs(placed.who.buyer.businessId, placed.who.buyer.admin.userId, placed.orderId))
        .status,
    ).toBe(200);
    let rows: unknown[] = ['x'];
    expect(
      await sqlAs({ businessId: other.seller.businessId }, async (c) => {
        rows = (await c.query('select * from order_cancel_recipients($1)', [placed.orderId])).rows;
      }),
    ).toBe('ok');
    expect(rows).toEqual([]);
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.is_platform', 'true', true)");
      await expect(
        client.query('select * from order_cancel_recipients($1)', [placed.orderId]),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('rollback').catch(() => undefined);
      await client.end();
    }
  });
});
