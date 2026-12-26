// F5.7a tahsilat (entegrasyon; gerçek PostgreSQL). US-051 AC1, AC4; F5.7a-AC2 (ödeme bekçileri ve
// ertelenmiş kısıt, doğrudan SQL), AC3 (iptal edilmiş bağlantı, R68), AC5 (eşzamanlı onay), AC6
// (doğrulama); M2 (kendi kaydına karar yok), K1 = A bildirimi, liste kapsamı (E3). Kapıda tahsilat ve
// kargocu nakdi cart/__tests__/door-cash.int.test.ts'te. Saat sabit: 2026-12-26 10:00 UTC.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LedgerBalanceListView, PaymentListView, PaymentView } from '@b2b/shared';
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
  type Member,
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  type Seller,
  TestHttp,
} from './ledger-fixtures';

const NOW = new Date('2026-12-26T10:00:00Z');
const BEFORE = new Date('2026-10-01T08:00:00Z');

describe('F5.7a tahsilat (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let t: TestHttp;
  let region: string;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F5.7a tahsilat');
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

  interface World {
    readonly seller: Seller;
    readonly buyer: Buyer;
    readonly connectionId: string;
    readonly accountant: Member;
    readonly rep: Member;
  }

  async function world(): Promise<World> {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    const connectionId = await activeConnection(seller, buyer, BEFORE);
    const accountant = await addMember(seller.businessId, 'seller_accountant');
    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    await businessRows(
      seller.businessId,
      'update connections set sales_rep_membership_id = $2 where id = $1',
      [connectionId, rep.membershipId],
    );
    return { seller, buyer, connectionId, accountant, rep };
  }

  async function headers(businessId: string, userId: string) {
    return { ...(await t.bearer(userId)), 'X-Business-Id': businessId };
  }

  function body(w: World, extra: Record<string, unknown> = {}) {
    return {
      buyerId: w.buyer.businessId,
      amount: '50.25',
      currency: 'AZN',
      method: 'bank_transfer',
      receivedAt: '2026-12-26T08:00:00Z',
      note: '  Havale 1234  ',
      ...extra,
    };
  }

  async function create(
    businessId: string,
    userId: string,
    payload: Record<string, unknown>,
    key: string | null = idempotencyKey(),
  ) {
    const req = t
      .http()
      .post('/api/v1/payments')
      .set(await headers(businessId, userId));
    if (key !== null) req.set('Idempotency-Key', key);
    return await req.send(payload);
  }

  async function review(w: World, userId: string, id: string, payload: Record<string, unknown>) {
    return await t
      .http()
      .post(`/api/v1/payments/${id}/review`)
      .set(await headers(w.seller.businessId, userId))
      .send(payload);
  }

  async function list(businessId: string, userId: string, query = '') {
    const res = await t
      .http()
      .get(`/api/v1/payments${query}`)
      .set(await headers(businessId, userId));
    return { status: res.status, body: res.body as PaymentListView };
  }

  async function ledgerRows(w: World) {
    return await businessRows<{ type: string; credit: string; payment_id: string | null }>(
      w.seller.businessId,
      `select type, credit::text, payment_id from ledger_entries where buyer_id = $1 order by posted_at, id`,
      [w.buyer.businessId],
    );
  }

  async function events(type: string, paymentId: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and aggregate_id = $2 order by payload->>'userId'`,
      [type, paymentId],
    );
  }

  async function balance(w: World): Promise<string | undefined> {
    const res = await t
      .http()
      .get('/api/v1/ledger/balances')
      .set(await headers(w.seller.businessId, w.seller.admin.userId));
    const page = res.body as LedgerBalanceListView;
    return page.items.find((item) => item.counterpartyId === w.buyer.businessId)?.balance;
  }

  it('US-051-AC1 muhasebe girişi posted + alacak, bakiye düşer; aynı anahtar tek ödeme; perakendeci adminlerine payment_posted (notsuz); audit notsuz', async () => {
    const w = await world();
    const key = idempotencyKey();
    const first = await create(w.seller.businessId, w.accountant.userId, body(w), key);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const payment = first.body as PaymentView;
    expect(payment).toMatchObject({
      counterpartyId: w.buyer.businessId,
      amount: '50.25',
      currency: 'AZN',
      method: 'bank_transfer',
      status: 'posted',
      receivedAt: '2026-12-26T08:00:00.000Z',
      deliveryId: null,
      enteredByUserId: w.accountant.userId,
      reviewedByUserId: null,
      note: 'Havale 1234',
    });
    expect(payment.ledgerEntryId).not.toBeNull();
    const again = await create(w.seller.businessId, w.accountant.userId, body(w), key);
    expect(again.status).toBe(201);
    expect((again.body as PaymentView).id).toBe(payment.id);
    expect(await ledgerRows(w)).toEqual([
      { type: 'payment', credit: '50.25', payment_id: payment.id },
    ]);
    expect(await balance(w)).toBe('-50.25');

    expect((await events('payment.posted', payment.id)).map((e) => e.payload)).toEqual([
      {
        paymentId: payment.id,
        sellerId: w.seller.businessId,
        buyerId: w.buyer.businessId,
        userId: w.buyer.admin.userId,
        amount: '50.25',
        currency: 'AZN',
      },
    ]);
    const [audit] = await platformRows<{ action: string; after: Record<string, unknown> }>(
      `select action, after from audit_logs where target_type = 'payment' and target_id = $1`,
      [payment.id],
    );
    expect(audit).toEqual({
      action: 'payment.created',
      after: {
        buyerId: w.buyer.businessId,
        status: 'posted',
        method: 'bank_transfer',
        amount: '50.25',
        currency: 'AZN',
        deliveryId: null,
      },
    });
    const noKey = await create(w.seller.businessId, w.accountant.userId, body(w), null);
    expect(noKey.status).toBe(422);
  });

  it('US-051-AC4 temsilci → pending_review, cari değişmez; onay → alacak; red → cari yok + girene payment_rejected; giren kendi kaydına karar veremez (M2)', async () => {
    const w = await world();
    const pending = await create(w.seller.businessId, w.rep.userId, body(w));
    expect(pending.status, JSON.stringify(pending.body)).toBe(201);
    const first = pending.body as PaymentView;
    expect(first).toMatchObject({ status: 'pending_review', ledgerEntryId: null });
    expect(await ledgerRows(w)).toEqual([]);
    const reviewers = (await events('payment.pending_review', first.id)).map(
      (e) => e.payload.userId,
    );
    expect(reviewers.sort()).toEqual([w.seller.admin.userId, w.accountant.userId].sort());
    expect(await events('payment.posted', first.id)).toEqual([]);

    // Temsilcinin onay yetkisi yok (403); onaylanınca alacak + K1 bildirimi.
    expect((await review(w, w.rep.userId, first.id, { decision: 'post' })).status).toBe(403);
    const posted = await review(w, w.accountant.userId, first.id, { decision: 'post' });
    expect(posted.status, JSON.stringify(posted.body)).toBe(200);
    expect(posted.body).toMatchObject({
      status: 'posted',
      reviewedByUserId: w.accountant.userId,
      reviewedAt: NOW.toISOString(),
    });
    expect(await ledgerRows(w)).toEqual([
      { type: 'payment', credit: '50.25', payment_id: first.id },
    ]);
    expect(await events('payment.posted', first.id)).toHaveLength(1);
    const twice = await review(w, w.seller.admin.userId, first.id, { decision: 'reject' });
    expect(twice.status).toBe(409);

    const second = (await create(w.seller.businessId, w.rep.userId, body(w, { amount: '7' })))
      .body as PaymentView;
    const rejected = await review(w, w.seller.admin.userId, second.id, {
      decision: 'reject',
      note: '  Tutar tutmuyor  ',
    });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body).toMatchObject({ status: 'rejected', reviewNote: 'Tutar tutmuyor' });
    expect(await ledgerRows(w)).toHaveLength(1);
    expect((await events('payment.rejected', second.id)).map((e) => e.payload)).toEqual([
      {
        paymentId: second.id,
        sellerId: w.seller.businessId,
        buyerId: w.buyer.businessId,
        userId: w.rep.userId,
      },
    ]);

    // M2: onay yetkisi de olan temsilci kendi tahsilatına karar veremez.
    const [role] = await platformRows<{ role_id: string }>(
      'select role_id from memberships where id = $1',
      [w.rep.membershipId],
    );
    await platformRows(
      `insert into role_permissions (role_id, permission_code, scope)
       values ($1, 'ledger.payment.review', 'all')`,
      [role?.role_id],
    );
    await platformRows(
      'update roles set permissions_version = permissions_version + 1 where id = $1',
      [role?.role_id],
    );
    const own = (await create(w.seller.businessId, w.rep.userId, body(w, { amount: '3' })))
      .body as PaymentView;
    expect(own.status).toBe('pending_review');
    const ownReview = await review(w, w.rep.userId, own.id, { decision: 'post' });
    expect(ownReview.status, JSON.stringify(ownReview.body)).toBe(403);
    expect(await ledgerRows(w)).toHaveLength(1);
  });

  it('F5.7a-AC3 iptal edilmiş bağlantıda tahsilat posted (R68); bağlantısı hiç olmayan 404; temsilcisi olmadığı müşteri 404', async () => {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    const requestId = await insertRequest({
      sellerId: seller.businessId,
      buyerId: buyer.businessId,
      sentByUserId: seller.admin.userId,
      status: 'accepted',
      createdAt: BEFORE,
      sellerLocalDate: '2026-10-01',
    });
    await insertConnection({
      sellerId: seller.businessId,
      buyerId: buyer.businessId,
      requestId,
      startedAt: BEFORE,
      cancelled: { at: new Date('2026-11-01T08:00:00Z'), by: 'buyer' },
    });
    const payload = {
      buyerId: buyer.businessId,
      amount: '10',
      currency: 'AZN',
      method: 'cash',
      receivedAt: '2026-12-25T08:00:00Z',
    };
    const ok = await create(seller.businessId, seller.admin.userId, payload);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body).toMatchObject({ status: 'posted', amount: '10.00' });

    const stranger = await newBuyer(region);
    const missing = await create(seller.businessId, seller.admin.userId, {
      ...payload,
      buyerId: stranger.businessId,
    });
    expect(missing.status).toBe(404);
    expect((missing.body as { code: string }).code).toBe('LEDGER_PAIR_NOT_FOUND');

    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    const notMine = await create(seller.businessId, rep.userId, payload);
    expect(notMine.status).toBe(404);
  });

  it('F5.7a-AC5 eşzamanlı çift onay → tek alacak, biri 409', async () => {
    const w = await world();
    const pending = (await create(w.seller.businessId, w.rep.userId, body(w))).body as PaymentView;
    const results = await Promise.all([
      review(w, w.accountant.userId, pending.id, { decision: 'post' }),
      review(w, w.seller.admin.userId, pending.id, { decision: 'post' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await ledgerRows(w)).toHaveLength(1);
    expect(await events('payment.posted', pending.id)).toHaveLength(1);
  });

  it('F5.7a-AC6 doğrulama: gelecek receivedAt, 0 / 3 ondalık / taşan tutar, 501 karakterlik not, bilinmeyen yöntem 422; perakendeci giremez 403 (M3)', async () => {
    const w = await world();
    const cases: Record<string, unknown>[] = [
      { receivedAt: '2026-12-26T10:06:00Z' },
      { amount: '0' },
      { amount: '1.005' },
      { amount: '1000000000000' },
      { note: 'x'.repeat(501) },
      { method: 'crypto' },
      { currency: 'azn' },
    ];
    for (const extra of cases) {
      const res = await create(w.seller.businessId, w.accountant.userId, body(w, extra));
      expect(res.status, JSON.stringify(extra)).toBe(422);
    }
    const future = await create(
      w.seller.businessId,
      w.accountant.userId,
      body(w, { receivedAt: '2026-12-26T10:06:00Z' }),
    );
    expect((future.body as { details?: { reason?: string } }).details?.reason).toBe(
      'RECEIVED_AT_IN_FUTURE',
    );
    // Saat kayması sınırı içinde (5 dk) kabul.
    const skew = await create(
      w.seller.businessId,
      w.accountant.userId,
      body(w, { receivedAt: '2026-12-26T10:04:00Z' }),
    );
    expect(skew.status).toBe(201);
    const buyerTry = await create(w.buyer.businessId, w.buyer.admin.userId, body(w));
    expect(buyerTry.status).toBe(403);
    expect(await ledgerRows(w)).toHaveLength(1);
  });

  it('F5.7a-AC2 bekçi: pending ödemeye cari 23514, tutarı farklı alacak 23514, ikinci alacak 23505, cari kaydı olmayan posted ödeme commit 23514, posted ödemeyi temsilci doğrudan yazamaz 42501, UPDATE/DELETE reddedilir', async () => {
    const w = await world();
    const pending = (await create(w.seller.businessId, w.rep.userId, body(w))).body as PaymentView;
    const posted = (await create(w.seller.businessId, w.accountant.userId, body(w)))
      .body as PaymentView;

    async function attempt(userId: string, statements: [string, unknown[]][]) {
      const client = await connectAsAppUser();
      try {
        await client.query('begin');
        await client.query("select set_config('app.business_id', $1, true)", [w.seller.businessId]);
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
    const ledgerInsert = `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit,
                            payment_id, posted_at, created_by, created_at)
                          values (gen_random_uuid(), $1, $2, 'AZN', 'payment', 0, $3, $4, now(), $5, now())`;
    const params = (amount: string, paymentId: string, userId = w.accountant.userId) => [
      w.seller.businessId,
      w.buyer.businessId,
      amount,
      paymentId,
      userId,
    ];
    expect(await attempt(w.accountant.userId, [[ledgerInsert, params('50.25', pending.id)]])).toBe(
      '23514',
    );
    const fresh = await attempt(w.accountant.userId, [
      [
        `insert into payments (id, seller_id, buyer_id, currency_code, amount, method, received_at, status,
                               entered_by_user_id, created_at, updated_at)
         values ('0190a5b2-0000-7000-8000-00000000f571', $1, $2, 'AZN', 9, 'cash', now(), 'posted', $3, now(), now())`,
        [w.seller.businessId, w.buyer.businessId, w.accountant.userId],
      ],
      [ledgerInsert, params('8.00', '0190a5b2-0000-7000-8000-00000000f571')],
    ]);
    expect(fresh).toBe('23514');
    expect(await attempt(w.accountant.userId, [[ledgerInsert, params('50.25', posted.id)]])).toBe(
      '23505',
    );
    // C1: kesinleşen ödeme cari kaydı olmadan commit edilemez.
    expect(
      await attempt(w.accountant.userId, [
        [
          `insert into payments (id, seller_id, buyer_id, currency_code, amount, method, received_at, status,
                                 entered_by_user_id, created_at, updated_at)
           values (gen_random_uuid(), $1, $2, 'AZN', 9, 'cash', now(), 'posted', $3, now(), now())`,
          [w.seller.businessId, w.buyer.businessId, w.accountant.userId],
        ],
      ]),
    ).toBe('23514');
    // C1: onay da cari kaydı olmadan commit edilemez.
    expect(
      await attempt(w.accountant.userId, [
        [
          `update payments set status = 'posted', reviewed_by_user_id = $2, reviewed_at = now(), updated_at = now()
            where id = $1`,
          [pending.id, w.accountant.userId],
        ],
      ]),
    ).toBe('23514');
    // E1: tam kapsamı olmayan üye doğrudan posted yazamaz.
    expect(
      await attempt(w.rep.userId, [
        [
          `insert into payments (id, seller_id, buyer_id, currency_code, amount, method, received_at, status,
                                 entered_by_user_id, created_at, updated_at)
           values (gen_random_uuid(), $1, $2, 'AZN', 9, 'cash', now(), 'posted', $3, now(), now())`,
          [w.seller.businessId, w.buyer.businessId, w.rep.userId],
        ],
      ]),
    ).toBe('42501');
    // Kararı verilen ödeme yeniden değişmez; tutar kolonu güncellenemez; silinemez.
    expect(
      await attempt(w.seller.admin.userId, [
        [
          `update payments set status = 'rejected', reviewed_by_user_id = $2, reviewed_at = now() where id = $1`,
          [posted.id, w.seller.admin.userId],
        ],
      ]),
    ).toBe('23514');
    expect(
      await attempt(w.accountant.userId, [
        ['update payments set amount = 1 where id = $1', [posted.id]],
      ]),
    ).toBe('42501');
    expect(
      await attempt(w.accountant.userId, [['delete from payments where id = $1', [posted.id]]]),
    ).toBe('42501');
    expect(await ledgerRows(w)).toHaveLength(1);
  });

  it('F5.7a-AC8 liste: satıcı tümü ve durum süzgeci; temsilci yalnız kendi müşterisi; perakendeci yalnız posted ve iç alanlar boş (E3)', async () => {
    const w = await world();
    const other = await newBuyer(region);
    await activeConnection(w.seller, other, BEFORE);
    const pending = (await create(w.seller.businessId, w.rep.userId, body(w))).body as PaymentView;
    const posted = (await create(w.seller.businessId, w.accountant.userId, body(w)))
      .body as PaymentView;
    const foreign = (
      await create(w.seller.businessId, w.accountant.userId, body(w, { buyerId: other.businessId }))
    ).body as PaymentView;

    const all = await list(w.seller.businessId, w.accountant.userId);
    expect(all.body.items.map((p) => p.id).sort()).toEqual(
      [pending.id, posted.id, foreign.id].sort(),
    );
    const queue = await list(w.seller.businessId, w.accountant.userId, '?status=pending_review');
    expect(queue.body.items.map((p) => p.id)).toEqual([pending.id]);
    const page = await list(w.seller.businessId, w.accountant.userId, '?limit=2');
    expect(page.body.items).toHaveLength(2);
    expect(page.body.nextCursor).not.toBeNull();
    const rest = await list(
      w.seller.businessId,
      w.accountant.userId,
      `?limit=2&cursor=${page.body.nextCursor ?? ''}`,
    );
    expect([...page.body.items, ...rest.body.items].map((p) => p.id).sort()).toEqual(
      all.body.items.map((p) => p.id).sort(),
    );

    const repView = await list(w.seller.businessId, w.rep.userId);
    expect(repView.body.items.map((p) => p.id).sort()).toEqual([pending.id, posted.id].sort());

    const buyerView = await list(w.buyer.businessId, w.buyer.admin.userId);
    expect(buyerView.body.items).toEqual([
      expect.objectContaining({
        id: posted.id,
        counterpartyId: w.seller.businessId,
        status: 'posted',
        enteredByUserId: null,
        note: null,
      }),
    ]);
    const buyerPending = await list(
      w.buyer.businessId,
      w.buyer.admin.userId,
      '?status=pending_review',
    );
    expect(buyerPending.body.items).toEqual([]);
    // RLS (E3): app_user alıcı bağlamında yalnız `posted` satırı görür.
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [w.buyer.businessId]);
      const visible = await client.query<{ n: string }>(
        'select count(*)::text as n from payments where seller_id = $1',
        [w.seller.businessId],
      );
      await client.query('rollback');
      expect(visible.rows[0]?.n).toBe('1');
    } finally {
      await client.end();
    }
  });

  it('F5.7a-AC9 tahsilat "geçmiş" sayılır: business_has_history / dormant_eligible ödemeyi okur', async () => {
    const [row] = await platformRows<{ has: string; dormant: string }>(
      `select pg_get_functiondef('business_has_history(uuid)'::regprocedure) as has,
              pg_get_functiondef('dormant_eligible(uuid)'::regprocedure) as dormant`,
    );
    expect(row?.has).toContain('payments');
    expect(row?.dormant).toContain('payments');
  });
});
