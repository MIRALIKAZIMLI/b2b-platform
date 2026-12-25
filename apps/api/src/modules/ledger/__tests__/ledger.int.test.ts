// F5.6a cari çekirdeği (entegrasyon; gerçek PostgreSQL). US-050 AC2–AC4, F5.6a-AC5–AC8, AC11, K2
// bildirimi, Mimar notları (taşma 422, aynı anahtar tek açılış, eşzamanlı ters kayıt) ve 10.000
// hareketli çiftte bakiye süresi (R65). Saat sabit: 2026-12-25 14:00 Bakü.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LedgerBalanceListView, LedgerEntryPageView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser, connectAsSuperuser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { pgErrorCode } from '../../../../test/isolation';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { withTenantTx } from '../../../core/db';
import { fromDecimalString } from '../../../core/money';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { LedgerService } from '../ledger.service';
import {
  activeConnection,
  addMember,
  type Buyer,
  businessRows,
  idempotencyKey,
  insertConnection,
  insertRequest,
  type Member,
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  type Seller,
  sellerUserRows,
  TestHttp,
} from './ledger-fixtures';

const NOW = new Date('2026-12-25T10:00:00Z');
const BEFORE = new Date('2026-10-01T08:00:00Z');

describe('F5.6a cari (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let t: TestHttp;
  let region: string;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F5.6a cari');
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

  interface Pair {
    readonly seller: Seller;
    readonly buyer: Buyer;
    readonly connectionId: string;
  }

  async function pair(): Promise<Pair> {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    return { seller, buyer, connectionId: await activeConnection(seller, buyer, BEFORE) };
  }

  async function headers(businessId: string, userId: string) {
    return { ...(await t.bearer(userId)), 'X-Business-Id': businessId };
  }

  async function post(
    path: 'opening-balances' | 'adjustments',
    businessId: string,
    userId: string,
    body: Record<string, unknown>,
    key: string | null = idempotencyKey(),
  ) {
    const req = t
      .http()
      .post(`/api/v1/ledger/${path}`)
      .set(await headers(businessId, userId));
    if (key !== null) req.set('Idempotency-Key', key);
    return await req.send(body);
  }

  async function rawGet(path: string, businessId: string, userId: string) {
    return await t
      .http()
      .get(`/api/v1/ledger/${path}`)
      .set(await headers(businessId, userId));
  }

  async function getEntries(
    path: string,
    businessId: string,
    userId: string,
  ): Promise<{ status: number; body: LedgerEntryPageView }> {
    const res = await rawGet(path, businessId, userId);
    return { status: res.status, body: res.body as LedgerEntryPageView };
  }

  async function getBalances(
    path: string,
    businessId: string,
    userId: string,
  ): Promise<{ status: number; body: LedgerBalanceListView }> {
    const res = await rawGet(path, businessId, userId);
    return { status: res.status, body: res.body as LedgerBalanceListView };
  }

  function pairRows(p: Pair) {
    return businessRows<{ type: string; debit: string; credit: string }>(
      p.seller.businessId,
      `select type, debit::text, credit::text from ledger_entries where buyer_id = $1 order by posted_at, id`,
      [p.buyer.businessId],
    );
  }

  /** Geçmiş tarihli kayıt (bekçiden geçer: satıcı + kullanıcı, gerekçe). */
  async function backdated(
    p: Pair,
    input: { type?: string; debit?: string; credit?: string; at: string; currency?: string },
  ) {
    await sellerUserRows(
      p.seller.businessId,
      p.seller.admin.userId,
      `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, note,
                                   posted_at, created_by, created_at)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'geçmiş', $7, $8, $7)`,
      [
        p.seller.businessId,
        p.buyer.businessId,
        input.currency ?? 'AZN',
        input.type ?? 'adjustment',
        input.debit ?? '0',
        input.credit ?? '0',
        input.at,
        p.seller.admin.userId,
      ],
    );
  }

  it('F5.6a-AC5 açılış çift + para birimi başına bir kez: ikinci 409, başka para birimi 201, aynı anahtar tek kayıt', async () => {
    const p = await pair();
    const body = {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '1500.50',
      dueDate: '2026-12-01',
      note: '  Eski defterden devir  ',
    };
    const key = idempotencyKey();
    const first = await post(
      'opening-balances',
      p.seller.businessId,
      p.seller.admin.userId,
      body,
      key,
    );
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body).toMatchObject({
      counterpartyId: p.buyer.businessId,
      currency: 'AZN',
      type: 'opening_balance',
      debit: '1500.50',
      credit: '0.00',
      dueDate: '2026-12-01',
      note: 'Eski defterden devir',
      postedAt: NOW.toISOString(),
      orderId: null,
      reversesEntryId: null,
    });
    // Mimar notu 2: aynı anahtar → aynı yanıt, tek kayıt.
    const replay = await post(
      'opening-balances',
      p.seller.businessId,
      p.seller.admin.userId,
      body,
      key,
    );
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    const second = await post('opening-balances', p.seller.businessId, p.seller.admin.userId, {
      ...body,
      amount: '10',
    });
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ code: 'LEDGER_OPENING_EXISTS' });
    const usd = await post('opening-balances', p.seller.businessId, p.seller.admin.userId, {
      ...body,
      currency: 'USD',
      side: 'credit',
      dueDate: null,
    });
    expect(usd.status).toBe(201);
    expect(usd.body).toMatchObject({ debit: '0.00', credit: '1500.50', dueDate: null });
    expect(await pairRows(p)).toEqual([
      { type: 'opening_balance', debit: '1500.50', credit: '0.00' },
      { type: 'opening_balance', debit: '0.00', credit: '1500.50' },
    ]);
  });

  it('F5.6a-AC5 eşzamanlı iki açılış: biri 201, diğeri 409 (benzersiz dizin)', async () => {
    const p = await pair();
    const body = {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '5',
      note: 'x',
    };
    const responses = await Promise.all([
      post('opening-balances', p.seller.businessId, p.seller.admin.userId, body),
      post('opening-balances', p.seller.businessId, p.seller.admin.userId, body),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(responses.find((res) => res.status === 409)?.body).toMatchObject({
      code: 'LEDGER_OPENING_EXISTS',
    });
  });

  it('F5.6a-AC6 düzeltme: gerekçesiz / boş gerekçe / taşma / sıfır / 3 ondalık / anahtarsız 422; izinsiz 403; temsilci yapamaz; muhasebe yapar', async () => {
    const p = await pair();
    const base = { buyerId: p.buyer.businessId, currency: 'AZN', side: 'credit', amount: '25.00' };
    const admin = p.seller.admin.userId;
    for (const body of [
      base,
      { ...base, note: '   ' },
      { ...base, note: 'x'.repeat(501) },
      { ...base, note: 'n', amount: '1000000000000' },
      { ...base, note: 'n', amount: '0' },
      { ...base, note: 'n', amount: '1.005' },
      { ...base, note: 'n', amount: '-5' },
      { ...base, note: 'n', currency: 'azn' },
      { ...base, note: 'n', dueDate: '2026-12-31' },
    ]) {
      const res = await post('adjustments', p.seller.businessId, admin, body);
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    const noKey = await post(
      'adjustments',
      p.seller.businessId,
      admin,
      { ...base, note: 'n' },
      null,
    );
    expect(noKey.status).toBe(422);

    const rep = await addMember(p.seller.businessId, 'seller_sales_rep');
    const manager = await addMember(p.seller.businessId, 'seller_sales_manager');
    for (const member of [rep, manager]) {
      const res = await post('adjustments', p.seller.businessId, member.userId, {
        ...base,
        note: 'n',
      });
      expect(res.status).toBe(403);
    }
    const buyerTry = await post('adjustments', p.buyer.businessId, p.buyer.admin.userId, {
      ...base,
      note: 'n',
    });
    expect(buyerTry.status).toBe(403);

    const accountant = await addMember(p.seller.businessId, 'seller_accountant');
    const ok = await post('adjustments', p.seller.businessId, accountant.userId, {
      ...base,
      note: 'İade farkı',
      amount: '999999999999.99',
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body).toMatchObject({
      type: 'adjustment',
      credit: '999999999999.99',
      debit: '0.00',
      dueDate: null,
      note: 'İade farkı',
    });
    expect(await pairRows(p)).toHaveLength(1);
  });

  it('F5.6a-AC6 bağlantısı hiç olmamış perakendeciye açılış/düzeltme 404 LEDGER_PAIR_NOT_FOUND; iptal edilmiş bağlantıya 201 (R68)', async () => {
    const seller = await newSeller(region);
    const stranger = await newBuyer(region);
    const body = {
      buyerId: stranger.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '1',
      note: 'n',
    };
    for (const path of ['opening-balances', 'adjustments'] as const) {
      const res = await post(path, seller.businessId, seller.admin.userId, body);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'LEDGER_PAIR_NOT_FOUND' });
    }
    const former = await newBuyer(region);
    const requestId = await insertRequest({
      sellerId: seller.businessId,
      buyerId: former.businessId,
      sentByUserId: seller.admin.userId,
      status: 'accepted',
      createdAt: BEFORE,
      sellerLocalDate: '2026-10-01',
    });
    await insertConnection({
      sellerId: seller.businessId,
      buyerId: former.businessId,
      requestId,
      startedAt: BEFORE,
      cancelled: { at: new Date('2026-11-01T00:00:00Z'), by: 'buyer' },
    });
    const res = await post('opening-balances', seller.businessId, seller.admin.userId, {
      ...body,
      buyerId: former.businessId,
    });
    expect(res.status).toBe(201);
  });

  it('US-050-AC2 hareketler: devir, tür, borç/alacak, yürüyen bakiye; para birimine göre ayrı; tarih aralığı toptancının günü', async () => {
    const p = await pair();
    await backdated(p, { debit: '100.00', at: '2026-11-10T09:00:00Z' });
    await backdated(p, { credit: '40.00', at: '2026-11-20T09:00:00Z' });
    await backdated(p, { debit: '7.00', at: '2026-11-20T10:00:00Z', currency: 'USD' });
    // Bakü 2026-12-01 00:30 = UTC 2026-11-30 20:30: toptancının gününde 1 Aralık.
    await backdated(p, { debit: '10.00', at: '2026-11-30T20:30:00Z' });
    const adj = await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'credit',
      amount: '5.50',
      note: 'Hasarlı mal',
    });
    expect(adj.status).toBe(201);

    const all = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(all.body.openingCarry).toEqual([]);
    expect(
      all.body.items.map((row) => [
        row.currency,
        row.type,
        row.debit,
        row.credit,
        row.runningBalance,
      ]),
    ).toEqual([
      ['AZN', 'adjustment', '100.00', '0.00', '100.00'],
      ['AZN', 'adjustment', '0.00', '40.00', '60.00'],
      ['USD', 'adjustment', '7.00', '0.00', '7.00'],
      ['AZN', 'adjustment', '10.00', '0.00', '70.00'],
      ['AZN', 'adjustment', '0.00', '5.50', '64.50'],
    ]);

    const ranged = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}&currency=AZN&from=2026-12-01&to=2026-12-01`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    expect(ranged.status).toBe(200);
    expect(ranged.body.openingCarry).toEqual([{ amount: '60.00', currency: 'AZN' }]);
    expect(ranged.body.items.map((row) => [row.debit, row.runningBalance])).toEqual([
      ['10.00', '70.00'],
    ]);

    const fromOnly = await getEntries(
      `entries?counterpartyId=${p.seller.businessId}&from=2026-12-02`,
      p.buyer.businessId,
      p.buyer.admin.userId,
    );
    expect(fromOnly.status).toBe(200);
    expect(fromOnly.body.counterpartyId).toBe(p.seller.businessId);
    expect(fromOnly.body.openingCarry).toEqual([
      { amount: '70.00', currency: 'AZN' },
      { amount: '7.00', currency: 'USD' },
    ]);

    // Alıcı aynı hareketleri görür; karşı taraf satıcı.
    const buyerView = await getEntries(
      `entries?counterpartyId=${p.seller.businessId}&currency=AZN`,
      p.buyer.businessId,
      p.buyer.admin.userId,
    );
    expect(buyerView.status).toBe(200);
    expect(buyerView.body.items).toHaveLength(4);
    expect(buyerView.body.items[3]).toMatchObject({
      counterpartyId: p.seller.businessId,
      note: 'Hasarlı mal',
      runningBalance: '64.50',
    });

    // Sayfalama: imleç son satır; yürüyen bakiye sayfadan bağımsız.
    const page1 = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}&currency=AZN&limit=2`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    expect(page1.body.items).toHaveLength(2);
    const page2 = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}&currency=AZN&limit=2&cursor=${String(page1.body.nextCursor)}`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    expect(page2.body.items.map((row) => row.runningBalance)).toEqual(['70.00', '64.50']);
    expect(page2.body.nextCursor).toBeNull();

    const reversedRange = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}&from=2026-12-05&to=2026-12-01`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    expect(reversedRange.status).toBe(422);
  });

  it('US-050-AC3 bakiye iki tarafta aynı: FIFO gecikmiş / 7 gün içinde; iptal edilmiş bağlantı dahil (connectionStatus)', async () => {
    const p = await pair();
    // Açılış borcu vadesi geçmiş (K1 = A vade girildi).
    await post('opening-balances', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '300.00',
      dueDate: '2026-12-01',
      note: 'devir',
    });
    // Vadesiz açılış (USD) → kayıt günü vadeli: bugün → 7 gün içinde.
    await post('opening-balances', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'USD',
      side: 'debit',
      amount: '50.00',
      note: 'devir',
    });
    // Düzeltme borcu (bugün vadeli) + alacak 320 → en eski 300 kapanır, 20 düşer bugünkünden.
    await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '80.00',
      note: 'fark',
    });
    await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'credit',
      amount: '320.00',
      note: 'mahsup',
    });

    const sellerSide = await getBalances('balances', p.seller.businessId, p.seller.admin.userId);
    expect(sellerSide.status, JSON.stringify(sellerSide.body)).toBe(200);
    expect(sellerSide.body).toEqual({
      items: [
        {
          counterpartyId: p.buyer.businessId,
          counterpartyName: expect.stringMatching(/^Market /) as unknown,
          connectionStatus: 'active',
          currency: 'AZN',
          balance: '60.00',
          overdue: '0.00',
          dueNext7Days: '60.00',
        },
        {
          counterpartyId: p.buyer.businessId,
          counterpartyName: expect.stringMatching(/^Market /) as unknown,
          connectionStatus: 'active',
          currency: 'USD',
          balance: '50.00',
          overdue: '0.00',
          dueNext7Days: '50.00',
        },
      ],
      nextCursor: null,
    });

    // Bağlantı iptal edilir: cari görünmeye devam eder (R68).
    await businessRows(
      p.buyer.businessId,
      `update connections set status = 'cancelled', ended_at = $2, ended_by_side = 'buyer',
              end_reason = 'other', ended_by_user_id = $3 where id = $1`,
      [p.connectionId, NOW, p.buyer.admin.userId],
    );
    const buyerSide = await getBalances('balances', p.buyer.businessId, p.buyer.admin.userId);
    expect(buyerSide.status).toBe(200);
    expect(buyerSide.body.items).toEqual([
      expect.objectContaining({
        counterpartyId: p.seller.businessId,
        counterpartyName: expect.stringMatching(/^Toptan /) as unknown,
        connectionStatus: 'cancelled',
        currency: 'AZN',
        balance: '60.00',
        dueNext7Days: '60.00',
      }),
      expect.objectContaining({ currency: 'USD', balance: '50.00' }),
    ]);
  });

  it('US-050-AC3 gecikmiş borç: alacak yetmezse en eski vadeli kısım gecikmiş kalır', async () => {
    const p = await pair();
    await backdated(p, { debit: '100.00', at: '2026-11-01T09:00:00Z' });
    await backdated(p, { debit: '100.00', at: '2026-12-24T09:00:00Z' });
    await backdated(p, { credit: '30.00', at: '2026-12-24T10:00:00Z' });
    const res = await getBalances('balances', p.seller.businessId, p.seller.admin.userId);
    expect(res.body.items).toEqual([
      expect.objectContaining({ balance: '170.00', overdue: '170.00', dueNext7Days: '0.00' }),
    ]);
  });

  it('US-050-AC3 bakiye listesi sayfalı (imleç karşı taraf) ve yalnız hareketi olan karşı taraflar', async () => {
    const seller = await newSeller(region);
    const buyers = [await newBuyer(region), await newBuyer(region), await newBuyer(region)];
    for (const buyer of buyers) await activeConnection(seller, buyer, BEFORE);
    for (const buyer of buyers.slice(0, 2)) {
      const res = await post('adjustments', seller.businessId, seller.admin.userId, {
        buyerId: buyer.businessId,
        currency: 'AZN',
        side: 'debit',
        amount: '1',
        note: 'n',
      });
      expect(res.status).toBe(201);
    }
    const first = await getBalances('balances?limit=1', seller.businessId, seller.admin.userId);
    expect(first.body.items).toHaveLength(1);
    expect(first.body.nextCursor).not.toBeNull();
    const second = await getBalances(
      `balances?limit=1&cursor=${String(first.body.nextCursor)}`,
      seller.businessId,
      seller.admin.userId,
    );
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
    const seen = [first.body.items[0]?.counterpartyId, second.body.items[0]?.counterpartyId].sort();
    expect(seen).toEqual(
      buyers
        .slice(0, 2)
        .map((b) => b.businessId)
        .sort(),
    );
  });

  it('US-050-AC4 app_user UPDATE/DELETE reddedilir; RLS atlayan süper kullanıcıda da tetikleyici reddeder (TRUNCATE dahil)', async () => {
    const p = await pair();
    await backdated(p, { debit: '10.00', at: '2026-12-01T09:00:00Z' });
    const appUser = await connectAsAppUser();
    try {
      for (const statement of [
        `update ledger_entries set debit = 1 where buyer_id = $1`,
        `delete from ledger_entries where buyer_id = $1`,
      ]) {
        await appUser.query('begin');
        await appUser.query("select set_config('app.business_id', $1, true)", [
          p.seller.businessId,
        ]);
        const error = await appUser.query(statement, [p.buyer.businessId]).then(
          () => null,
          (caught: unknown) => caught,
        );
        await appUser.query('rollback');
        expect(pgErrorCode(error), statement).toBe('42501');
      }
    } finally {
      await appUser.end();
    }
    // Tablo sahibinde (FORCE RLS) güncelleme politikası olmadığından satır hiç görünmez; tetikleyiciyi
    // RLS'i atlayan süper kullanıcı sınar (ikinci savunma).
    const owner = await connectAsSuperuser();
    try {
      for (const statement of [
        `update ledger_entries set note = 'değişti' where buyer_id = '${p.buyer.businessId}'`,
        `delete from ledger_entries where buyer_id = '${p.buyer.businessId}'`,
        'truncate ledger_entries',
      ]) {
        await owner.query('begin');
        await owner.query("select set_config('app.business_id', $1, true)", [p.seller.businessId]);
        const error = await owner.query(statement).then(
          () => null,
          (caught: unknown) => caught,
        );
        await owner.query('rollback');
        expect(pgErrorCode(error), statement).toBe('42501');
      }
    } finally {
      await owner.end();
    }
    expect(await pairRows(p)).toEqual([{ type: 'adjustment', debit: '10.00', credit: '0.00' }]);
  });

  it('F5.6a-AC7 ters kayıt: aynı tutar/para birimi/çift, taraf ters; ikinci 409; tersin tersi 409; bekçi uyuşmayanı reddeder', async () => {
    const p = await pair();
    const res = await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '42.10',
      note: 'yanlış giriş',
    });
    const entryId = (res.body as { id: string }).id;
    const ledger = app.get(LedgerService);
    const ctx = { businessId: p.seller.businessId, userId: p.seller.admin.userId };
    const actor = { sellerId: p.seller.businessId, userId: p.seller.admin.userId };
    const reversal = await withTenantTx(ctx, (tx) =>
      ledger.reverseTx(tx, actor, entryId, ' hata '),
    );
    expect(reversal).toMatchObject({
      type: 'reversal',
      debit: '0.00',
      credit: '42.10',
      currencyCode: 'AZN',
      buyerId: p.buyer.businessId,
      reversesEntryId: entryId,
      note: 'hata',
    });
    await expect(
      withTenantTx(ctx, (tx) => ledger.reverseTx(tx, actor, entryId, 'yine')),
    ).rejects.toMatchObject({ code: 'LEDGER_ALREADY_REVERSED' });
    await expect(
      withTenantTx(ctx, (tx) => ledger.reverseTx(tx, actor, reversal.id, 'tersin tersi')),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    // Başka satıcının kaydı görünmez.
    const other = await newSeller(region);
    await expect(
      withTenantTx({ businessId: other.businessId, userId: other.admin.userId }, (tx) =>
        ledger.reverseTx(
          tx,
          { sellerId: other.businessId, userId: other.admin.userId },
          entryId,
          'x',
        ),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    // Bekçi: tutarı ya da tarafı uymayan ters kayıt 23514.
    const second = await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'credit',
      amount: '5.00',
      note: 'n',
    });
    const secondId = (second.body as { id: string }).id;
    for (const [debit, credit, currency] of [
      ['0', '5.00', 'AZN'],
      ['4.99', '0', 'AZN'],
      ['5.00', '0', 'USD'],
    ] as const) {
      const error = await sellerUserRows(
        p.seller.businessId,
        p.seller.admin.userId,
        `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, note,
                                     reverses_entry_id, posted_at, created_by, created_at)
         values (gen_random_uuid(), $1, $2, $3, 'reversal', $4, $5, 'n', $6, now(), $7, now())`,
        [
          p.seller.businessId,
          p.buyer.businessId,
          currency,
          debit,
          credit,
          secondId,
          p.seller.admin.userId,
        ],
      ).then(
        () => null,
        (caught: unknown) => caught,
      );
      expect(pgErrorCode(error), `${debit}/${credit}/${currency}`).toBe('23514');
    }
  });

  it('F5.6a-AC7 eşzamanlı iki ters kayıt: biri başarılı, diğeri LEDGER_ALREADY_REVERSED (Mimar notu 3)', async () => {
    const ledger = app.get(LedgerService);
    for (let round = 0; round < 3; round += 1) {
      const p = await pair();
      const res = await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
        buyerId: p.buyer.businessId,
        currency: 'AZN',
        side: 'debit',
        amount: '9.99',
        note: 'n',
      });
      const entryId = (res.body as { id: string }).id;
      const ctx = { businessId: p.seller.businessId, userId: p.seller.admin.userId };
      const actor = { sellerId: p.seller.businessId, userId: p.seller.admin.userId };
      const results = await Promise.allSettled([
        withTenantTx(ctx, (tx) => ledger.reverseTx(tx, actor, entryId, 'a')),
        withTenantTx(ctx, (tx) => ledger.reverseTx(tx, actor, entryId, 'b')),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      const rejected = results.find((r) => r.status === 'rejected');
      expect(rejected?.status === 'rejected' ? rejected.reason : null).toMatchObject({
        code: 'LEDGER_ALREADY_REVERSED',
      });
      expect((await pairRows(p)).filter((row) => row.type === 'reversal')).toHaveLength(1);
    }
  }, 60_000);

  it('F5.6a-AC8 bekçi: order_delivered/payment 23514; gerekçesiz 23514; bağlantısız çift 23514; alıcı ve platform bağlamı 42501; başkası adına 42501', async () => {
    const p = await pair();
    const insert = `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, note,
                                                posted_at, created_by, created_at)
                    values (gen_random_uuid(), $1, $2, 'AZN', $3, 1, 0, $4, now(), $5, now())`;
    async function attempt(
      context: { businessId?: string; userId?: string; platform?: boolean },
      params: unknown[],
    ) {
      const client = await connectAsAppUser();
      try {
        await client.query('begin');
        if (context.platform === true) {
          await client.query("select set_config('app.is_platform', 'true', true)");
        }
        if (context.businessId !== undefined) {
          await client.query("select set_config('app.business_id', $1, true)", [
            context.businessId,
          ]);
        }
        if (context.userId !== undefined) {
          await client.query("select set_config('app.user_id', $1, true)", [context.userId]);
        }
        const error = await client.query(insert, params).then(
          () => null,
          (caught: unknown) => caught,
        );
        await client.query('rollback');
        return pgErrorCode(error);
      } finally {
        await client.end();
      }
    }
    const seller = { businessId: p.seller.businessId, userId: p.seller.admin.userId };
    const pairParams = (type: string, note: string | null, userId = p.seller.admin.userId) => [
      p.seller.businessId,
      p.buyer.businessId,
      type,
      note,
      userId,
    ];
    expect(await attempt(seller, pairParams('order_delivered', 'n'))).toBe('23514');
    expect(await attempt(seller, pairParams('payment', 'n'))).toBe('23514');
    expect(await attempt(seller, pairParams('adjustment', null))).toBe('23514');
    expect(await attempt(seller, pairParams('adjustment', 'n'))).toBeUndefined();
    const stranger = await newBuyer(region);
    expect(
      await attempt(seller, [
        p.seller.businessId,
        stranger.businessId,
        'adjustment',
        'n',
        seller.userId,
      ]),
    ).toBe('23514');
    expect(
      await attempt(
        { businessId: p.buyer.businessId, userId: p.buyer.admin.userId },
        pairParams('adjustment', 'n', p.buyer.admin.userId),
      ),
    ).toBe('42501');
    expect(await attempt({ platform: true }, pairParams('adjustment', 'n'))).toBe('42501');
    const colleague: Member = await addMember(p.seller.businessId, 'seller_accountant');
    expect(await attempt(seller, pairParams('adjustment', 'n', colleague.userId))).toBe('42501');
  });

  it('F5.6a-AC11 cari "geçmiş" sayılır: business_has_history ve dormant_eligible cariyi okur; kayıt kalır', async () => {
    const p = await pair();
    await post('adjustments', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '1',
      note: 'n',
    });
    const [row] = await platformRows<{
      history: boolean;
      eligible: boolean;
      has: string;
      dormant: string;
    }>(
      `select business_has_history($1) as history, dormant_eligible($1) as eligible,
              pg_get_functiondef('business_has_history(uuid)'::regprocedure) as has,
              pg_get_functiondef('dormant_eligible(uuid)'::regprocedure) as dormant`,
      [p.buyer.businessId],
    );
    expect(row?.history).toBe(true);
    expect(row?.eligible).toBe(false);
    expect(row?.has).toContain('ledger_entries');
    expect(row?.dormant).toContain('ledger_entries');
    const [purge] = await platformRows<{ def: string }>(
      `select pg_get_functiondef('business_purge_rows(uuid)'::regprocedure) as def`,
    );
    expect(purge?.def).not.toContain('ledger_entries');
  });

  it('F5.6a-K2 açılış ve düzeltme perakendecinin aktif adminlerine bildirim olayı yazar (tutar, para birimi; gerekçe yok); audit gerekçesiz', async () => {
    const p = await pair();
    const second = await addMember(p.buyer.businessId, 'buyer_business_admin');
    const res = await post('opening-balances', p.seller.businessId, p.seller.admin.userId, {
      buyerId: p.buyer.businessId,
      currency: 'AZN',
      side: 'debit',
      amount: '12.5',
      note: 'Gizli gerekçe metni',
    });
    expect(res.status).toBe(201);
    const id = (res.body as { id: string }).id;
    const events = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'ledger.entry_posted' and aggregate_id = $1
        order by payload->>'userId'`,
      [id],
    );
    expect(events.map((e) => e.payload)).toEqual(
      [p.buyer.admin.userId, second.userId].sort().map((userId) => ({
        entryId: id,
        sellerId: p.seller.businessId,
        buyerId: p.buyer.businessId,
        userId,
        kind: 'opening_balance',
        side: 'debit',
        amount: '12.50',
        currency: 'AZN',
      })),
    );
    const [audit] = await businessRows<{ action: string; after: Record<string, unknown> }>(
      p.seller.businessId,
      `select action, after from audit_logs where target_type = 'ledger_entry' and target_id = $1`,
      [id],
    );
    expect(audit).toEqual({
      action: 'ledger.opening_balance_posted',
      after: {
        buyerId: p.buyer.businessId,
        type: 'opening_balance',
        side: 'debit',
        amount: '12.50',
        currency: 'AZN',
        dueDate: null,
      },
    });
    expect(JSON.stringify(audit)).not.toContain('Gizli');
  });

  it('F5.6a-ACC ledger.adjust geri doldurması: şablondan gelen Admin ve Muhasebe rolleri izni taşır, Satış Müdürü taşımaz', async () => {
    const rows = await platformRows<{ code: string; has: boolean }>(
      `select t.code, exists (select 1 from role_template_permissions p
                               where p.template_id = t.id and p.permission_code = 'ledger.adjust') as has
         from role_templates t
        where t.code in ('seller_business_admin', 'seller_accountant', 'seller_sales_manager', 'seller_sales_rep')
        order by t.code`,
    );
    expect(rows).toEqual([
      { code: 'seller_accountant', has: true },
      { code: 'seller_business_admin', has: true },
      { code: 'seller_sales_manager', has: false },
      { code: 'seller_sales_rep', has: false },
    ]);
  });

  it('F5.6a-PERF 10.000 hareketli çiftte bakiye ve hareket sayfası süresi', async () => {
    const p = await pair();
    await sellerUserRows(
      p.seller.businessId,
      p.seller.admin.userId,
      `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, note,
                                   posted_at, created_by, created_at)
       select gen_random_uuid(), $1, $2, 'AZN', 'adjustment',
              case when g % 3 = 0 then 0 else 10.25 end, case when g % 3 = 0 then 15.10 else 0 end,
              'yük', $3::timestamptz - (g || ' hours')::interval, $4, now()
         from generate_series(1, 10000) g`,
      [p.seller.businessId, p.buyer.businessId, NOW.toISOString(), p.seller.admin.userId],
    );
    const started = performance.now();
    const res = await getBalances('balances', p.seller.businessId, p.seller.admin.userId);
    const balanceMs = performance.now() - started;
    expect(res.status).toBe(200);
    // 6667 × 10.25 − 3333 × 15.10 = 68336.75 − 50328.30
    expect(res.body.items[0]).toMatchObject({ balance: '18008.45' });
    const entriesStarted = performance.now();
    const page = await getEntries(
      `entries?counterpartyId=${p.buyer.businessId}&limit=100&from=2026-12-01`,
      p.seller.businessId,
      p.seller.admin.userId,
    );
    const entriesMs = performance.now() - entriesStarted;
    expect(page.status).toBe(200);
    const carry = page.body.openingCarry[0];
    expect(carry).toBeDefined();
    expect(fromDecimalString(carry?.amount ?? '0').isFinite()).toBe(true);
    process.stdout.write(
      `F5.6a-PERF 10.000 hareket: bakiye ${balanceMs.toFixed(0)} ms, hareket sayfası ${entriesMs.toFixed(0)} ms\n`,
    );
    expect(balanceMs).toBeLessThan(2000);
    expect(entriesMs).toBeLessThan(2000);
  }, 60_000);
});
