// F4.2a şube onayı (US-041 AC1–AC4, US-054; state-machines §6; SF-04; R50, R55). Kullanıcı kararı
// K1 = A (bu şubenin onaylayıcısının gönderimi onaya düşmez); Mimar K2 (onay bekleyen sepete yalnız
// onaylayıcı yazar), K3 (onayda sipariş çıkmasa da sepet açılır). Gerçek PostgreSQL; uygulama
// bağlantısı RLS'e tabi app_user. `cart_approvals` izolasyonu cart-approvals.isolation dosyasında.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CartView, SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  addMember,
  businessRows,
  CartWorld,
  type Member,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-08T08:00:00Z');

interface ApprovalRow extends Record<string, unknown> {
  action: string;
  user_id: string;
  note: string | null;
  order_ids: string[];
}

describe('F4.2a şube onayı (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.2a onay');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    w = new CartWorld(new TestHttp(app), region, cats);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  interface Shop extends Who {
    readonly purchaser: Member;
    readonly branchAdmin: Member;
    readonly otherBranchAdmin: Member;
    readonly otherBranchId: string;
  }

  /** Onay gerektiren şube (`every_order`), VÖEN'li; satın alma sorumlusu ve iki şube admini. */
  async function shop(): Promise<Shop> {
    const who = await w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'every_order', approval_threshold = null where id = $1`,
      [who.branchId],
    );
    const otherBranchId = await w.newBranch(who.buyer);
    return {
      ...who,
      purchaser: await w.branchMember(who, 'buyer_purchaser'),
      branchAdmin: await w.branchMember(who, 'buyer_branch_admin'),
      otherBranchAdmin: await w.branchMember(who, 'buyer_branch_admin', otherBranchId),
      otherBranchId,
    };
  }

  async function call(who: Who, userId: string) {
    return await w.as(who.buyer.businessId, userId);
  }

  async function put(who: Who, packagingId: string, qty: string, userId: string) {
    const res = await w.putItem(who, packagingId, qty, userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as CartView;
  }

  async function submit(who: Who, userId: string, branchId = who.branchId) {
    return await (await call(who, userId)).post('/api/v1/cart/submit', { branchId });
  }

  async function approve(who: Who, userId: string, key = randomUUID(), branchId = who.branchId) {
    return await (
      await call(who, userId)
    )
      .post('/api/v1/cart/approve', { branchId })
      .set('Idempotency-Key', key);
  }

  async function giveBack(who: Who, userId: string, note: string, branchId = who.branchId) {
    return await (await call(who, userId)).post('/api/v1/cart/return', { branchId, note });
  }

  async function cartRow(who: Who) {
    const rows = await businessRows<{
      status: string;
      submitted_by_user_id: string | null;
      return_note: string | null;
    }>(
      who.buyer.businessId,
      'select status, submitted_by_user_id, return_note from carts where branch_id = $1',
      [who.branchId],
    );
    return rows[0];
  }

  async function approvals(who: Who): Promise<ApprovalRow[]> {
    return await businessRows<ApprovalRow>(
      who.buyer.businessId,
      `select a.action, a.user_id, a.note, a.order_ids::text[] as order_ids
         from cart_approvals a join carts c on c.id = a.cart_id
        where c.branch_id = $1
        order by a.created_at, array_position(array['submitted', 'returned', 'approved'], a.action)`,
      [who.branchId],
    );
  }

  async function events(type: string, buyerId: string) {
    const rows = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and payload->>'buyerId' = $2`,
      [type, buyerId],
    );
    return rows.map((row) => row.payload);
  }

  /** F4.2b-K1: siparişin gönderen / onaylayan alanları, teslim telefonu, ilk geçmiş aktörü. */
  async function orderPeople(who: Who) {
    return await businessRows<{
      total: string;
      submitted_by_user_id: string;
      branch_approved_by_user_id: string | null;
      contact_phone: string;
      actor_user_id: string;
    }>(
      who.buyer.businessId,
      `select o.total::text, o.submitted_by_user_id, o.branch_approved_by_user_id,
              o.delivery_snapshot->>'contactPhone' as contact_phone, h.actor_user_id
         from orders o join order_status_history h on h.order_id = o.id
        where o.buyer_id = $1 and o.branch_id = $2
        order by o.created_at, o.id`,
      [who.buyer.businessId, who.branchId],
    );
  }

  async function phoneOf(userId: string): Promise<string> {
    const rows = await platformRows<{ phone: string }>(
      'select phone_e164 as phone from users where id = $1',
      [userId],
    );
    return rows[0]?.phone ?? '';
  }

  async function orderCount(who: Who): Promise<number> {
    const rows = await businessRows<{ total: number }>(
      who.buyer.businessId,
      'select count(*)::int as total from orders where buyer_id = $1',
      [who.buyer.businessId],
    );
    return rows[0]?.total ?? 0;
  }

  it('F4.2a-AC1 onay gereken sepet onaya gider (202): durum, gönderen, geçmiş, onaylayıcılara bildirim; düzenlemeye kapanır', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);

    const res = await submit(s, s.purchaser.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    expect(res.body).toEqual({ status: 'pending_approval' });
    expect(await orderCount(s)).toBe(0);
    expect(await cartRow(s)).toEqual({
      status: 'pending_approval',
      submitted_by_user_id: s.purchaser.userId,
      return_note: null,
    });
    expect(await approvals(s)).toEqual([
      { action: 'submitted', user_id: s.purchaser.userId, note: null, order_ids: [] },
    ]);

    // Alıcılar: İşletme Admini (`all`) + bu şubenin admini; başka şubenin admini ve gönderen almaz.
    const sent = await events('cart.approval_requested', s.buyer.businessId);
    expect(sent.map((p) => p.userId).sort()).toEqual(
      [s.buyer.admin.userId, s.branchAdmin.userId].sort(),
    );
    expect(Object.keys(sent[0] ?? {}).sort()).toEqual(['branchId', 'buyerId', 'cartId', 'userId']);
    expect(sent[0]).toMatchObject({ branchId: s.branchId, buyerId: s.buyer.businessId });

    const view = (await w.getCart(s, s.purchaser.userId)).body as CartView;
    expect(view.status).toBe('pending_approval');
    expect(view.approvalRequired).toBe(true);
    expect(view.submittedBy?.userId).toBe(s.purchaser.userId);
    expect(view.submittedAt).toBe(NOW.toISOString());
    expect(view.groups[0]?.items).toHaveLength(1);

    const edit = await w.putItem(s, item.product.caseId, '3', s.purchaser.userId);
    expect(edit.status).toBe(409);
    expect(edit.body).toMatchObject({ code: 'CART_NOT_OPEN' });
    const again = await submit(s, s.purchaser.userId);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'CART_NOT_OPEN' });
  });

  it('F4.2a-AC2 F4.2b-K1 şube admini miktarı düzeltir ve onaylar: siparişler, sepet açılır, atlanan grup kalır, onay geçmişi', async () => {
    const s = await shop();
    const sent = await w.connectedProduct(s, { at: NOW, price: '10' });
    const small = await w.connectedProduct(s, { at: NOW, price: '5' });
    await platformRows(
      'update seller_profiles set min_order_amount = 1000 where business_id = $1',
      [small.seller.businessId],
    );
    await put(s, sent.product.caseId, '2', s.purchaser.userId);
    await put(s, small.product.caseId, '1', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);

    // K2: onay bekleyen sepete yalnız onaylayıcı yazar (US-041 AC2 "miktarları düzeltip").
    const fixed = await put(s, sent.product.caseId, '3', s.branchAdmin.userId);
    expect(fixed.status).toBe('pending_approval');

    const res = await approve(s, s.branchAdmin.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const result = res.body as SubmitResultView;
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0]?.sellerId).toBe(sent.seller.businessId);
    expect(result.skippedGroups).toEqual([
      { sellerId: small.seller.businessId, reason: 'BELOW_MIN_ORDER_AMOUNT' },
    ]);

    // F4.2b-K1 (kullanıcı kararı A): sipariş onaya gönderenin adına, onaylayan ayrı alanda;
    // teslim iletişimi gönderenin. Durum geçmişinin aktörü onaylayan.
    expect(await orderPeople(s)).toEqual([
      {
        total: '30.00',
        submitted_by_user_id: s.purchaser.userId,
        branch_approved_by_user_id: s.branchAdmin.userId,
        contact_phone: await phoneOf(s.purchaser.userId),
        actor_user_id: s.branchAdmin.userId,
      },
    ]);
    expect(await cartRow(s)).toEqual({
      status: 'open',
      submitted_by_user_id: null,
      return_note: null,
    });
    const view = (await w.getCart(s, s.purchaser.userId)).body as CartView;
    expect(view.groups.map((group) => group.sellerId)).toEqual([small.seller.businessId]);
    expect(view.submittedBy).toBeNull();
    expect(await approvals(s)).toEqual([
      { action: 'submitted', user_id: s.purchaser.userId, note: null, order_ids: [] },
      {
        action: 'approved',
        user_id: s.branchAdmin.userId,
        note: null,
        order_ids: [result.orders[0]?.id],
      },
    ]);

    // Açık sepet onaylanamaz.
    const twice = await approve(s, s.branchAdmin.userId);
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  });

  it('F4.4a-CONTACT onaya gönderen işletmeden çıkarılsa da onay 200; sipariş gönderenin adına, iletişim onaylayanın', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);
    await platformRows(`update memberships set status = 'removed' where id = $1`, [
      s.purchaser.membershipId,
    ]);

    const res = await approve(s, s.branchAdmin.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as SubmitResultView).orders).toHaveLength(1);
    const [order] = await orderPeople(s);
    expect(order).toMatchObject({
      submitted_by_user_id: s.purchaser.userId,
      branch_approved_by_user_id: s.branchAdmin.userId,
      contact_phone: await phoneOf(s.branchAdmin.userId),
    });
  });

  it('F4.2a-IDEM approve anahtarsız 422; aynı anahtarla tekrar aynı yanıt ve tek sipariş; farklı anahtarla ikinci onay 409 (R55)', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);

    const keyless = await w.h
      .http()
      .post('/api/v1/cart/approve')
      .set({
        ...(await w.h.bearer(s.branchAdmin.userId)),
        'X-Business-Id': s.buyer.businessId,
      })
      .send({ branchId: s.branchId });
    expect(keyless.status).toBe(422);
    expect(keyless.body).toMatchObject({ code: 'VALIDATION_FAILED' });

    const key = randomUUID();
    const first = await approve(s, s.branchAdmin.userId, key);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const second = await approve(s, s.branchAdmin.userId, key);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await orderCount(s)).toBe(1);

    const other = await approve(s, s.buyer.admin.userId);
    expect(other.status).toBe(409);
    expect(await orderCount(s)).toBe(1);
  });

  it('F4.2a-AC3 şube admini notla geri gönderir: sepet açılır, not görünür, gönderene bildirim; yeniden gönderimde not silinir', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);

    const blank = await giveBack(s, s.branchAdmin.userId, '   ');
    expect(blank.status).toBe(422);
    expect(blank.body).toMatchObject({ code: 'VALIDATION_FAILED' });

    const res = await giveBack(s, s.branchAdmin.userId, 'Şəkəri azalt');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const returned = res.body as CartView;
    expect(returned.status).toBe('open');
    expect(returned.returnNote).toBe('Şəkəri azalt');
    expect(returned.groups[0]?.items).toHaveLength(1);
    expect(await orderCount(s)).toBe(0);

    const seen = (await w.getCart(s, s.purchaser.userId)).body as CartView;
    expect(seen.returnNote).toBe('Şəkəri azalt');
    expect(seen.submittedBy).toBeNull();
    expect((await approvals(s)).map((row) => [row.action, row.user_id, row.note])).toEqual([
      ['submitted', s.purchaser.userId, null],
      ['returned', s.branchAdmin.userId, 'Şəkəri azalt'],
    ]);
    const notified = await events('cart.returned', s.buyer.businessId);
    expect(notified).toEqual([
      {
        cartId: expect.any(String) as string,
        buyerId: s.buyer.businessId,
        branchId: s.branchId,
        userId: s.purchaser.userId,
      },
    ]);

    // Açık sepet geri gönderilemez; sepet yeniden düzenlenebilir ve gönderilince not silinir.
    const openReturn = await giveBack(s, s.branchAdmin.userId, 'yenə');
    expect(openReturn.status).toBe(409);
    expect(openReturn.body).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    await put(s, item.product.caseId, '1', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);
    expect((await cartRow(s))?.return_note).toBeNull();
  });

  it('F4.2a-AC4 K1 = A: şube admininin ve İşletme Admininin gönderimi onaya düşmez; onay geçmişine "approved" yazılır', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.branchAdmin.userId);
    const own = await submit(s, s.branchAdmin.userId);
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const result = own.body as SubmitResultView;
    expect(result.orders).toHaveLength(1);
    expect(await approvals(s)).toEqual([
      {
        action: 'approved',
        user_id: s.branchAdmin.userId,
        note: null,
        order_ids: [result.orders[0]?.id],
      },
    ]);
    expect(await events('cart.approval_requested', s.buyer.businessId)).toEqual([]);
    // F4.2b-K1: onaylayıcının kendi gönderiminde iki alan da gönderen.
    expect(
      (await orderPeople(s)).map((row) => [
        row.submitted_by_user_id,
        row.branch_approved_by_user_id,
      ]),
    ).toEqual([[s.branchAdmin.userId, s.branchAdmin.userId]]);

    await put(s, item.product.caseId, '1', s.buyer.admin.userId);
    expect((await submit(s, s.buyer.admin.userId)).status).toBe(200);
    expect(await orderCount(s)).toBe(2);
  });

  it('F4.2a-AC4 onay kuralı none: çalışan da doğrudan gönderir, onay geçmişi yazılmaz', async () => {
    const s = await shop();
    await businessRows(
      s.buyer.businessId,
      `update branches set approval_rule = 'none' where id = $1`,
      [s.branchId],
    );
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    const view = (await w.getCart(s, s.purchaser.userId)).body as CartView;
    expect(view.approvalRequired).toBe(false);
    expect((await submit(s, s.purchaser.userId)).status).toBe(200);
    expect(await approvals(s)).toEqual([]);
    // F4.2b-K1: onay gerekmeyen gönderimde onaylayan alanı boş.
    expect(
      (await orderPeople(s)).map((row) => [
        row.submitted_by_user_id,
        row.branch_approved_by_user_id,
      ]),
    ).toEqual([[s.purchaser.userId, null]]);
  });

  it('F4.2a-SCOPE başka şubenin admini 404; şubesi boş şube kapsamlı üye 404 (#94); onay yetkisi olmayan 403', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);

    // R50: başka şubenin admini bu şubeyi onaylayamaz, geri gönderemez, sepetine yazamaz.
    expect((await approve(s, s.otherBranchAdmin.userId)).status).toBe(404);
    expect((await giveBack(s, s.otherBranchAdmin.userId, 'yox')).status).toBe(404);
    expect((await w.putItem(s, item.product.caseId, '5', s.otherBranchAdmin.userId)).status).toBe(
      404,
    );

    // #94: şube kapsamlı rol, şubesi atanmamış üye: hiçbir şubede çalışamaz.
    const unscoped = await addMember(s.buyer.businessId, 'buyer_branch_admin');
    expect((await approve(s, unscoped.userId)).status).toBe(404);
    expect((await giveBack(s, unscoped.userId, 'yox')).status).toBe(404);
    expect((await submit(s, unscoped.userId)).status).toBe(404);

    // Onay yetkisi olmayan rol (Satın Alma Sorumlusu) 403; şube çalışanı gönderemez.
    expect((await approve(s, s.purchaser.userId)).status).toBe(403);
    expect((await giveBack(s, s.purchaser.userId, 'yox')).status).toBe(403);
    const staff = await w.branchMember(s, 'buyer_branch_staff');
    expect((await submit(s, staff.userId)).status).toBe(403);

    // Hiçbiri sepeti değiştirmedi.
    expect((await cartRow(s))?.status).toBe('pending_approval');
    expect(await orderCount(s)).toBe(0);
  });

  it('F4.2a-ARC arşivlenen perakendecinin onay geçmişi sepetle birlikte silinir', async () => {
    const s = await shop();
    const item = await w.connectedProduct(s, { at: NOW, price: '10' });
    await put(s, item.product.caseId, '2', s.purchaser.userId);
    expect((await submit(s, s.purchaser.userId)).status).toBe(202);
    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      s.buyer.businessId,
    ]);
    const left = await platformRows<{ total: string }>(
      'select count(*)::text as total from cart_approvals where buyer_id = $1',
      [s.buyer.businessId],
    );
    expect(left[0]?.total).toBe('0');
  });
});
