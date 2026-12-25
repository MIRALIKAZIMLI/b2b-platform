// F5.2a-AC6 / AC8 teslim kanıtı, deneme ve yoldaki iptalin kiracı izolasyonu ve DB bekçileri
// (R59–R61; US-047; S2 = B; Mimar V5–V8, V13, E5; test-strategy §3.2). Uç: başka kargocu / başka
// işletme 404, perakendeci 403. Veritabanı (app_user, doğrudan SQL, sonunda geri alınır): yabancı
// satıcı, alıcı ve platform kanıt/deneme yazamaz; UPDATE/DELETE izni yok; fotoğraf yalnız DEFINER
// ile ve yalnız taraflara; `return` yalnız denemeli yoldaki siparişte ve sevk kadar; `cancelled`
// teslimat geri dönmez.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-25T10:00:00Z');

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

/** app_user bağlantısında tek işlem; sonunda geri alınır. Hata kodu döner (başarıda 'ok'). */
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

describe('F5.2a-ISO teslim kanıtı ve deneme kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F5.2a izolasyon');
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

  interface InTransit {
    readonly placed: PlacedOrder;
    readonly courier: { userId: string; membershipId: string };
    readonly deliveryId: string;
  }

  async function assigned(stock?: string) {
    const placed = await o.preparing(stock === undefined ? {} : { stock });
    const courier = await o.courier(placed.seller);
    const deliveryId = await o.assign(placed, courier.membershipId);
    return { placed, courier, deliveryId };
  }

  async function inTransit(stock?: string): Promise<InTransit> {
    const t = await assigned(stock);
    const departed = await o.departAs(t.placed, t.deliveryId, t.courier.userId);
    expect(departed.status, JSON.stringify(departed.body)).toBe(200);
    return t;
  }

  const sellerCtx = (placed: PlacedOrder) => ({
    businessId: placed.seller.businessId,
    userId: placed.seller.admin.userId,
  });
  const buyerCtx = (placed: PlacedOrder) => ({
    businessId: placed.who.buyer.businessId,
    userId: placed.who.buyer.admin.userId,
  });
  const courierCtx = (t: InTransit) => ({
    businessId: t.placed.seller.businessId,
    userId: t.courier.userId,
  });

  const proofSql = (
    t: InTransit,
    options: { sellerId?: string; userId?: string; kind?: string; fileId?: string | null } = {},
  ) =>
    `insert into delivery_proofs (id, delivery_id, seller_id, buyer_id, kind, file_id, user_id,
       reported_at, created_at)
     values ('${randomUUID()}', '${t.deliveryId}', '${options.sellerId ?? t.placed.seller.businessId}',
       '${t.placed.who.buyer.businessId}', '${options.kind ?? 'courier_delivered'}',
       ${options.fileId == null ? 'null' : `'${options.fileId}'`},
       '${options.userId ?? t.courier.userId}', now(), now())`;
  const attemptSql = (t: InTransit, options: { sellerId?: string; userId?: string } = {}) =>
    `insert into delivery_attempts (id, delivery_id, seller_id, buyer_id, reason, user_id, created_at)
     values ('${randomUUID()}', '${t.deliveryId}', '${options.sellerId ?? t.placed.seller.businessId}',
       '${t.placed.who.buyer.businessId}', 'closed', '${options.userId ?? t.courier.userId}', now())`;
  const returnSql = (placed: PlacedOrder, qty: string) =>
    `insert into stock_movements (id, seller_id, warehouse_id, variant_id, type, on_hand_delta,
       reserved_delta, order_id, created_by, created_at)
     values ('${randomUUID()}', '${placed.seller.businessId}', '${placed.warehouseId}',
       '${placed.product.variantId}', 'return', ${qty}, 0, '${placed.orderId}',
       '${placed.seller.admin.userId}', now())`;

  async function insertFile(businessId: string, createdBy: string): Promise<string> {
    const id = randomUUID();
    await platformRows(
      `insert into files (id, owner_business_id, purpose, bucket, object_key, content_type,
                          size_bytes, status, created_by)
       values ($1, $2, 'delivery_photo', 'private', $3, 'image/jpeg', 1024, 'ready', $4)`,
      [id, businessId, `${businessId}/delivery_photo/${id}.jpg`, createdBy],
    );
    return id;
  }

  const delivered = async (t: InTransit, body: object) =>
    await (
      await o.w.as(t.placed.seller.businessId, t.courier.userId)
    )
      .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, body)
      .set('Idempotency-Key', randomUUID());
  const failed = async (t: InTransit, userId = t.courier.userId) =>
    await (
      await o.w.as(t.placed.seller.businessId, userId)
    ).post(`/api/v1/deliveries/${t.deliveryId}/failed`, { reason: 'closed' });

  it('F5.2a-AC6 başka kargocu ve başka işletme teslim ettim / edilemedi 404; perakendeci 403', async () => {
    const t = await inTransit();
    const otherCourier = await o.courier(t.placed.seller);
    const other = await o.w.as(t.placed.seller.businessId, otherCourier.userId);
    const otherDelivered = await other
      .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, {})
      .set('Idempotency-Key', randomUUID());
    expect(otherDelivered.status).toBe(404);
    expect(code(otherDelivered.body)).toBe('NOT_FOUND');
    expect((await failed(t, otherCourier.userId)).status).toBe(404);

    const stranger = await o.preparing();
    const strangerApi = await o.w.seller$(stranger.seller);
    expect(
      (
        await strangerApi
          .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, {})
          .set('Idempotency-Key', randomUUID())
      ).status,
    ).toBe(404);
    expect(
      (await strangerApi.post(`/api/v1/deliveries/${t.deliveryId}/failed`, { reason: 'closed' }))
        .status,
    ).toBe(404);
    // Yabancı satıcı bu siparişi iptal edemez (görünmez).
    expect(
      (await strangerApi.post(`/api/v1/orders/${t.placed.orderId}/cancel`, { reason: 'x' })).status,
    ).toBe(404);

    const buyerApi = await o.w.as(t.placed.who.buyer.businessId, t.placed.who.buyer.admin.userId);
    expect(
      (
        await buyerApi
          .post(`/api/v1/deliveries/${t.deliveryId}/delivered`, {})
          .set('Idempotency-Key', randomUUID())
      ).status,
    ).toBe(403);
    expect(
      (await buyerApi.post(`/api/v1/deliveries/${t.deliveryId}/failed`, { reason: 'closed' }))
        .status,
    ).toBe(403);
    expect(await o.status(t.placed)).toBe('shipped');
  });

  it('F5.2a-AC6 DB: kanıt ve denemeyi yalnız teslimatın kargocusu kendi adına yazar; yabancı, alıcı, platform yazamaz; UPDATE/DELETE yok', async () => {
    const t = await inTransit();
    const stranger = await inTransit();
    const admin = t.placed.seller.admin.userId;
    for (const sql of [proofSql, attemptSql]) {
      // Yabancı satıcı: sahibi adına RLS reddeder; kendi adına satır, başka işletmenin teslimatına bağlanamaz.
      expect(await sqlAs(courierCtx(stranger), (c) => c.query(sql(t)))).toBe('42501');
      expect(
        await sqlAs(courierCtx(stranger), (c) =>
          c.query(
            sql(t, {
              sellerId: stranger.placed.seller.businessId,
              userId: stranger.courier.userId,
            }),
          ),
        ),
      ).not.toBe('ok');
      // Alıcı ve platform: politika yok.
      expect(await sqlAs(buyerCtx(t.placed), (c) => c.query(sql(t)))).toBe('42501');
      expect(await sqlAs({ platform: true }, (c) => c.query(sql(t)))).toBe('42501');
      // Satıcının kargocu olmayan admini (kendi adına) ve kargocu başkası adına yazamaz.
      expect(await sqlAs(sellerCtx(t.placed), (c) => c.query(sql(t, { userId: admin })))).toBe(
        '42501',
      );
      expect(await sqlAs(courierCtx(t), (c) => c.query(sql(t, { userId: admin })))).toBe('42501');
    }
    // Kanıt türü bu adımda yalnız courier_delivered; başka işletmenin fotoğrafı bağlanamaz.
    expect(
      await sqlAs(courierCtx(t), (c) => c.query(proofSql(t, { kind: 'buyer_confirmed' }))),
    ).toBe('23514');
    const foreignFile = await insertFile(
      stranger.placed.seller.businessId,
      stranger.placed.seller.admin.userId,
    );
    expect(await sqlAs(courierCtx(t), (c) => c.query(proofSql(t, { fileId: foreignFile })))).toBe(
      '23514',
    );

    // Uçtan yazılan kayıtlar değiştirilemez ve silinemez.
    expect((await failed(t)).status).toBe(200);
    expect((await delivered(t, {})).status).toBe(200);
    for (const table of ['delivery_proofs', 'delivery_attempts']) {
      expect(
        await sqlAs(sellerCtx(t.placed), (c) =>
          c.query(`update ${table} set created_at = now() where delivery_id = $1`, [t.deliveryId]),
        ),
        table,
      ).toBe('42501');
      expect(
        await sqlAs(courierCtx(t), (c) =>
          c.query(`delete from ${table} where delivery_id = $1`, [t.deliveryId]),
        ),
        table,
      ).toBe('42501');
      // Yabancı satıcı göremez; alıcı görür.
      let strangerRows: unknown[] = ['x'];
      let buyerRows: unknown[] = [];
      expect(
        await sqlAs(sellerCtx(stranger.placed), async (c) => {
          strangerRows = (
            await c.query(`select id from ${table} where delivery_id = $1`, [t.deliveryId])
          ).rows;
        }),
      ).toBe('ok');
      expect(
        await sqlAs(buyerCtx(t.placed), async (c) => {
          buyerRows = (
            await c.query(`select id from ${table} where delivery_id = $1`, [t.deliveryId])
          ).rows;
        }),
      ).toBe('ok');
      expect(strangerRows, table).toEqual([]);
      expect(buyerRows, table).toHaveLength(1);
    }
    // Yola çıkmamış teslimata deneme yazılamaz.
    const early = await assigned();
    expect(
      await sqlAs(
        { businessId: early.placed.seller.businessId, userId: early.courier.userId },
        (c) => c.query(attemptSql({ ...early }, {})),
      ),
    ).toBe('23514');
  });

  it('F5.2a-AC6 fotoğraf: alıcı dosyayı yalnız DEFINER ile okur; üçüncü işletmeye boş, platforma 42501', async () => {
    const t = await inTransit();
    const stranger = await o.preparing();
    const photo = await insertFile(t.placed.seller.businessId, t.courier.userId);
    expect((await delivered(t, { photoFileId: photo })).status).toBe(200);

    const ref = 'select bucket, object_key from delivery_proof_file_ref($1)';
    let buyerRef: unknown[] = [];
    let buyerFiles: unknown[] = ['x'];
    expect(
      await sqlAs(buyerCtx(t.placed), async (c) => {
        buyerRef = (await c.query(ref, [t.deliveryId])).rows;
        buyerFiles = (await c.query('select id from files where id = $1', [photo])).rows;
      }),
    ).toBe('ok');
    expect(buyerRef).toHaveLength(1);
    expect(buyerFiles).toEqual([]);
    let strangerRef: unknown[] = ['x'];
    expect(
      await sqlAs(sellerCtx(stranger), async (c) => {
        strangerRef = (await c.query(ref, [t.deliveryId])).rows;
      }),
    ).toBe('ok');
    expect(strangerRef).toEqual([]);
    expect(await sqlAs({ platform: true }, (c) => c.query(ref, [t.deliveryId]))).toBe('42501');
    // Bildirim alıcıları DEFINER'ları üçüncü işletmeye boş, platforma 42501. `order_confirm_recipients`
    // yalnız satıcıya; F5.3a'dan beri `delivery_failed_recipients` alıcıya da dolu döner (onay ve
    // itiraz bildirimi alıcı bağlamında yazılır; alıcılar yine toptancının yetkilileri).
    for (const fn of ['delivery_failed_recipients', 'order_confirm_recipients']) {
      const arg = fn === 'delivery_failed_recipients' ? t.deliveryId : t.placed.orderId;
      expect(
        await sqlAs({ platform: true }, (c) => c.query(`select * from ${fn}($1)`, [arg])),
        fn,
      ).toBe('42501');
      const empty =
        fn === 'delivery_failed_recipients'
          ? [sellerCtx(stranger)]
          : [buyerCtx(t.placed), sellerCtx(stranger)];
      for (const ctx of empty) {
        let rows: unknown[] = ['x'];
        expect(
          await sqlAs(ctx, async (c) => {
            rows = (await c.query(`select * from ${fn}($1)`, [arg])).rows;
          }),
          fn,
        ).toBe('ok');
        expect(rows, fn).toEqual([]);
      }
      let own: unknown[] = [];
      expect(
        await sqlAs(sellerCtx(t.placed), async (c) => {
          own = (await c.query(`select * from ${fn}($1)`, [arg])).rows;
        }),
        fn,
      ).toBe('ok');
      expect(own.length, fn).toBeGreaterThan(0);
      if (fn === 'delivery_failed_recipients') {
        let buyerRows: unknown[] = [];
        expect(
          await sqlAs(buyerCtx(t.placed), async (c) => {
            buyerRows = (await c.query(`select * from ${fn}($1)`, [arg])).rows;
          }),
          fn,
        ).toBe('ok');
        expect(buyerRows, fn).toEqual(own);
      }
    }
  });

  it('F5.2a-AC8 DB: return yalnız denemeli yoldaki siparişte ve sevk kadar; iptal edilen teslimat geri dönmez; kanıtsız teslim yok', async () => {
    const t = await inTransit('100');
    // Deneme yokken return reddedilir; yoldaki teslimat iptal edilemez; sipariş iptali teslimatsız olmaz.
    expect(await sqlAs(sellerCtx(t.placed), (c) => c.query(returnSql(t.placed, '48')))).toBe(
      '23514',
    );
    expect(
      await sqlAs(sellerCtx(t.placed), (c) =>
        c.query(`update deliveries set status = 'cancelled' where id = $1`, [t.deliveryId]),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(sellerCtx(t.placed), (c) =>
        c.query(`update orders set status = 'cancelled', cancelled_at = now() where id = $1`, [
          t.placed.orderId,
        ]),
      ),
    ).toBe('23514');
    // Kanıtsız teslim (kargocu bile) ve teslimatsız sipariş teslimi reddedilir.
    expect(
      await sqlAs(courierCtx(t), (c) =>
        c.query(
          `update deliveries set status = 'delivered_pending', delivered_at = now(),
             auto_confirm_at = now() + interval '1 day' where id = $1`,
          [t.deliveryId],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(courierCtx(t), (c) =>
        c.query(`update orders set status = 'delivered_pending_confirmation' where id = $1`, [
          t.placed.orderId,
        ]),
      ),
    ).not.toBe('ok');

    expect((await failed(t)).status).toBe(200);
    // Denemeden sonra: sevkten fazlası reddedilir, sevk kadarı geçer (geri alınır).
    expect(await sqlAs(sellerCtx(t.placed), (c) => c.query(returnSql(t.placed, '49')))).toBe(
      '23514',
    );
    expect(
      await sqlAs(sellerCtx(t.placed), async (c) => {
        await c.query(returnSql(t.placed, '20'));
        await c.query(returnSql(t.placed, '28'));
      }),
    ).toBe('ok');
    expect(
      await sqlAs(sellerCtx(t.placed), async (c) => {
        await c.query(returnSql(t.placed, '30'));
        await c.query(returnSql(t.placed, '30'));
      }),
    ).toBe('23514');
    // Yabancı satıcı ve alıcı return yazamaz.
    const stranger = await o.preparing();
    expect(await sqlAs(sellerCtx(stranger), (c) => c.query(returnSql(t.placed, '1')))).not.toBe(
      'ok',
    );
    expect(await sqlAs(buyerCtx(t.placed), (c) => c.query(returnSql(t.placed, '1')))).toBe('42501');

    // Hazırlanan (yola çıkmamış) siparişte return yok.
    const prepared = await assigned('100');
    expect(
      await sqlAs(sellerCtx(prepared.placed), (c) => c.query(returnSql(prepared.placed, '1'))),
    ).toBe('23514');

    // Uçtan iptal → teslimat cancelled; geri dönmez (ne yola ne teslime).
    const res = await (
      await o.w.seller$(t.placed.seller)
    ).post(`/api/v1/orders/${t.placed.orderId}/cancel`, { reason: 'Mal geri döndü' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    for (const status of ['in_transit', 'assigned', 'delivered_pending']) {
      expect(
        await sqlAs(courierCtx(t), (c) =>
          c.query(`update deliveries set status = $2 where id = $1`, [t.deliveryId, status]),
        ),
        status,
      ).toBe('23514');
    }
    // İptalden sonra ikinci return yok (sipariş artık shipped değil).
    expect(await sqlAs(sellerCtx(t.placed), (c) => c.query(returnSql(t.placed, '1')))).toBe(
      '23514',
    );
  });
});
