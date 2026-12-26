// F5.7a kiracı izolasyonu (F5.7a-AC1): temsilci atanmadığı müşteriye tahsilat giremez (404), kargocu
// serbest tahsilatta yalnız atanmış müşteri görür (404); perakendeci tahsilat giremez (M3, 403);
// başka toptancı ödemeyi göremez, onaylayamaz (404); veritabanında üçüncü işletme ödeme ve kargocu
// nakdi satırı okuyamaz; perakendeci bekleyen ödemeyi görmez (yalnız `posted`).
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PaymentListView, PaymentView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  businessRows,
  idempotencyKey,
  newBuyer,
  newRegion,
  newSeller,
  runSeeds,
  TestHttp,
} from './ledger-fixtures';

const NOW = new Date('2026-12-26T10:00:00Z');
const BEFORE = new Date('2026-10-01T08:00:00Z');

describe('F5.7a tahsilat izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let t: TestHttp;
  let region: string;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F5.7a izolasyon');
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    t = new TestHttp(app);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function headers(businessId: string, userId: string) {
    return { ...(await t.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function create(businessId: string, userId: string, buyerId: string) {
    return await t
      .http()
      .post('/api/v1/payments')
      .set(await headers(businessId, userId))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        buyerId,
        amount: '10.00',
        currency: 'AZN',
        method: 'cash',
        receivedAt: '2026-12-26T08:00:00Z',
      });
  }

  async function appUserRows(businessId: string, text: string, params: unknown[]) {
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [businessId]);
      const result = await client.query<Record<string, unknown>>(text, params);
      await client.query('rollback');
      return result.rows;
    } finally {
      await client.end();
    }
  }

  it('F5.7a-AC1 temsilci ve kargocu yalnız atanmış müşteriye girer; perakendeci 403; başka toptancı ödemeyi göremez ve onaylayamaz', async () => {
    const seller = await newSeller(region);
    const otherSeller = await newSeller(region);
    const mine = await newBuyer(region);
    const notMine = await newBuyer(region);
    const mineConnection = await activeConnection(seller, mine, BEFORE);
    await activeConnection(seller, notMine, BEFORE);
    await activeConnection(otherSeller, mine, BEFORE);
    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    const courier = await addMember(seller.businessId, 'seller_courier');
    await businessRows(
      seller.businessId,
      'update connections set sales_rep_membership_id = $2 where id = $1',
      [mineConnection, rep.membershipId],
    );

    expect((await create(seller.businessId, rep.userId, notMine.businessId)).status).toBe(404);
    expect((await create(seller.businessId, courier.userId, notMine.businessId)).status).toBe(404);
    expect((await create(seller.businessId, courier.userId, mine.businessId)).status).toBe(404);
    // Kargocu ödeme listesini ve kargocu nakdi listesini göremez (izin yok).
    for (const path of ['/api/v1/payments', '/api/v1/courier-cash']) {
      const res = await t
        .http()
        .get(path)
        .set(await headers(seller.businessId, courier.userId));
      expect(res.status, path).toBe(403);
    }
    expect((await create(mine.businessId, mine.admin.userId, seller.businessId)).status).toBe(403);

    const pending = await create(seller.businessId, rep.userId, mine.businessId);
    expect(pending.status, JSON.stringify(pending.body)).toBe(201);
    const id = (pending.body as PaymentView).id;
    const review = await t
      .http()
      .post(`/api/v1/payments/${id}/review`)
      .set(await headers(otherSeller.businessId, otherSeller.admin.userId))
      .send({ decision: 'post' });
    expect(review.status).toBe(404);
    const otherList = await t
      .http()
      .get('/api/v1/payments')
      .set(await headers(otherSeller.businessId, otherSeller.admin.userId));
    expect((otherList.body as PaymentListView).items).toEqual([]);
    // Perakendeci bekleyen ödemeyi görmez.
    const buyerList = await t
      .http()
      .get('/api/v1/payments')
      .set(await headers(mine.businessId, mine.admin.userId));
    expect(buyerList.status).toBe(200);
    expect((buyerList.body as PaymentListView).items).toEqual([]);
  });

  it('F5.7a-AC1 veritabanı: üçüncü işletme ödeme ve kargocu nakdi okuyamaz; perakendeci yalnız posted görür', async () => {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    const third = await newSeller(region);
    const connectionId = await activeConnection(seller, buyer, BEFORE);
    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    await businessRows(
      seller.businessId,
      'update connections set sales_rep_membership_id = $2 where id = $1',
      [connectionId, rep.membershipId],
    );
    const posted = (await create(seller.businessId, seller.admin.userId, buyer.businessId))
      .body as PaymentView;
    const pending = (await create(seller.businessId, rep.userId, buyer.businessId))
      .body as PaymentView;
    expect([posted.status, pending.status]).toEqual(['posted', 'pending_review']);
    const ids = [posted.id, pending.id];
    const select = 'select id from payments where id = any($1::uuid[]) order by id';
    expect(await appUserRows(third.businessId, select, [ids])).toEqual([]);
    expect(await appUserRows(buyer.businessId, select, [ids])).toEqual([{ id: posted.id }]);
    expect((await appUserRows(seller.businessId, select, [ids])).map((r) => r.id)).toEqual(
      [...ids].sort(),
    );
    expect(
      await appUserRows(third.businessId, 'select id from courier_cash where seller_id = $1', [
        seller.businessId,
      ]),
    ).toEqual([]);
  });
});
