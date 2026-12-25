// F5.6a kiracı izolasyonu (F5.6a-AC9): alıcı yalnız kendi çiftini, temsilci yalnız çiftin son
// bağlantısında atandığı müşteriyi görür; başka işletmenin carisi `404`, listede görünmez; veritabanında
// üçüncü işletme cari satırını okuyamaz; DEFINER'lar bağlamsız ve platformda 42501.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { pgErrorCode } from '../../../../test/isolation';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  type Buyer,
  businessRows,
  idempotencyKey,
  insertConnection,
  insertRequest,
  newBuyer,
  newRegion,
  newSeller,
  runSeeds,
  type Seller,
  TestHttp,
} from './ledger-fixtures';

const NOW = new Date('2026-12-25T10:00:00Z');
const BEFORE = new Date('2026-10-01T08:00:00Z');

describe('F5.6a cari izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let t: TestHttp;
  let region: string;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F5.6a izolasyon');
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

  async function adjust(seller: Seller, buyer: Buyer, amount = '10.00') {
    const res = await t
      .http()
      .post('/api/v1/ledger/adjustments')
      .set(await headers(seller.businessId, seller.admin.userId))
      .set('Idempotency-Key', idempotencyKey())
      .send({ buyerId: buyer.businessId, currency: 'AZN', side: 'debit', amount, note: 'n' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  }

  async function balances(businessId: string, userId: string): Promise<string[]> {
    const res = await t
      .http()
      .get('/api/v1/ledger/balances')
      .set(await headers(businessId, userId));
    expect(res.status).toBe(200);
    return (res.body as { items: { counterpartyId: string }[] }).items.map((i) => i.counterpartyId);
  }

  async function entries(businessId: string, userId: string, counterpartyId: string) {
    return await t
      .http()
      .get(`/api/v1/ledger/entries?counterpartyId=${counterpartyId}`)
      .set(await headers(businessId, userId));
  }

  async function appUserQuery(businessId: string | null, text: string, params: unknown[] = []) {
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      if (businessId === null) {
        await client.query("select set_config('app.is_platform', 'true', true)");
      } else {
        await client.query("select set_config('app.business_id', $1, true)", [businessId]);
      }
      const result = await client.query<Record<string, unknown>>(text, params);
      await client.query('rollback');
      return result.rows;
    } finally {
      await client.end();
    }
  }

  async function appUserRows(context: { businessId?: string; platform?: true }, entryId: string) {
    return await appUserQuery(
      context.businessId ?? null,
      'select id from ledger_entries where id = $1',
      [entryId],
    );
  }

  it('F5.6a-AC9 alıcı yalnız kendi çiftini görür; başka alıcının toptancısı ve başka çift 404', async () => {
    const seller = await newSeller(region);
    const otherSeller = await newSeller(region);
    const buyer = await newBuyer(region);
    const otherBuyer = await newBuyer(region);
    await activeConnection(seller, buyer, BEFORE);
    await activeConnection(seller, otherBuyer, BEFORE);
    await activeConnection(otherSeller, otherBuyer, BEFORE);
    await adjust(seller, buyer);
    await adjust(seller, otherBuyer, '99.00');
    await adjust(otherSeller, otherBuyer);

    expect(await balances(buyer.businessId, buyer.admin.userId)).toEqual([seller.businessId]);
    expect((await entries(buyer.businessId, buyer.admin.userId, seller.businessId)).status).toBe(
      200,
    );
    const own = await entries(buyer.businessId, buyer.admin.userId, seller.businessId);
    expect((own.body as { items: { debit: string }[] }).items.map((i) => i.debit)).toEqual([
      '10.00',
    ]);
    expect(
      (await entries(buyer.businessId, buyer.admin.userId, otherSeller.businessId)).status,
    ).toBe(404);
    expect(
      (await entries(buyer.businessId, buyer.admin.userId, otherBuyer.businessId)).status,
    ).toBe(404);
    // Başka toptancı bu çifti göremez.
    expect(await balances(otherSeller.businessId, otherSeller.admin.userId)).toEqual([
      otherBuyer.businessId,
    ]);
    expect(
      (await entries(otherSeller.businessId, otherSeller.admin.userId, buyer.businessId)).status,
    ).toBe(404);
  });

  it('F5.6a-AC9 temsilci yalnız çiftin son bağlantısında atandığı müşteriyi görür', async () => {
    const seller = await newSeller(region);
    const mine = await newBuyer(region);
    const notMine = await newBuyer(region);
    const formerlyMine = await newBuyer(region);
    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    const otherRep = await addMember(seller.businessId, 'seller_sales_rep');
    const mineConnection = await activeConnection(seller, mine, BEFORE);
    await activeConnection(seller, notMine, BEFORE);
    // Eski (iptal) bağlantıda temsilci rep; yeni aktif bağlantıda otherRep → rep göremez.
    const oldRequest = await insertRequest({
      sellerId: seller.businessId,
      buyerId: formerlyMine.businessId,
      sentByUserId: seller.admin.userId,
      status: 'accepted',
      createdAt: new Date('2026-08-01T08:00:00Z'),
      sellerLocalDate: '2026-08-01',
    });
    const oldConnection = await insertConnection({
      sellerId: seller.businessId,
      buyerId: formerlyMine.businessId,
      requestId: oldRequest,
      startedAt: new Date('2026-08-01T08:00:00Z'),
    });
    const assignRep = async (connectionId: string, membershipId: string) => {
      await businessRows(
        seller.businessId,
        'update connections set sales_rep_membership_id = $2 where id = $1',
        [connectionId, membershipId],
      );
    };
    await assignRep(mineConnection, rep.membershipId);
    // Koşullar yalnız aktif bağlantıda değişir: temsilci önce atanır, sonra bağlantı iptal edilir.
    await assignRep(oldConnection, rep.membershipId);
    await businessRows(
      seller.businessId,
      `update connections set status = 'cancelled', ended_at = $2, ended_by_side = 'seller',
              end_reason = 'other', ended_by_user_id = $3 where id = $1`,
      [oldConnection, new Date('2026-09-01T08:00:00Z'), seller.admin.userId],
    );
    const newConnection = await activeConnection(seller, formerlyMine, BEFORE);
    await assignRep(newConnection, otherRep.membershipId);
    for (const buyer of [mine, notMine, formerlyMine]) await adjust(seller, buyer);

    expect(await balances(seller.businessId, rep.userId)).toEqual([mine.businessId]);
    expect((await entries(seller.businessId, rep.userId, mine.businessId)).status).toBe(200);
    expect((await entries(seller.businessId, rep.userId, notMine.businessId)).status).toBe(404);
    expect((await entries(seller.businessId, rep.userId, formerlyMine.businessId)).status).toBe(
      404,
    );
    expect(await balances(seller.businessId, otherRep.userId)).toEqual([formerlyMine.businessId]);
    // Tam yetkili hepsini görür.
    expect((await balances(seller.businessId, seller.admin.userId)).sort()).toEqual(
      [mine, notMine, formerlyMine].map((b) => b.businessId).sort(),
    );
  });

  it('F5.6a-AC9 veritabanı: üçüncü işletme cari satırını okuyamaz; DEFINER bağlamsız / platformda 42501', async () => {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    const third = await newSeller(region);
    await activeConnection(seller, buyer, BEFORE);
    const entryId = await adjust(seller, buyer);
    expect(await appUserRows({ businessId: third.businessId }, entryId)).toEqual([]);
    expect(await appUserRows({ businessId: buyer.businessId }, entryId)).toEqual([{ id: entryId }]);
    expect(await appUserRows({ platform: true }, entryId)).toEqual([{ id: entryId }]);
    // Üçüncü işletme DEFINER ile karşı taraf bilgisi alamaz.
    expect(
      await appUserQuery(third.businessId, 'select * from ledger_counterparties($1::uuid[])', [
        [seller.businessId, buyer.businessId],
      ]),
    ).toEqual([]);
    expect(
      await appUserQuery(third.businessId, 'select * from ledger_buyer_admins($1)', [
        buyer.businessId,
      ]),
    ).toEqual([]);

    const client = await connectAsAppUser();
    try {
      for (const [setup, statement] of [
        [null, 'select * from ledger_counterparties(null)'],
        [
          "select set_config('app.is_platform', 'true', true)",
          'select * from ledger_counterparties(null)',
        ],
        [null, `select * from ledger_buyer_admins('${buyer.businessId}')`],
        [
          "select set_config('app.is_platform', 'true', true)",
          `select * from ledger_buyer_admins('${buyer.businessId}')`,
        ],
      ] as const) {
        await client.query('begin');
        if (setup !== null) await client.query(setup);
        const error = await client.query(statement).then(
          () => null,
          (caught: unknown) => caught,
        );
        await client.query('rollback');
        expect(pgErrorCode(error), `${setup ?? 'bağlamsız'} ${statement}`).toBe('42501');
      }
    } finally {
      await client.end();
    }
  });
});
