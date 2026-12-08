// F4.3a sepet gönderimi ve bölünme (US-042 AC1–AC5, US-041 AC4, US-006 AC4–AC5, US-054; kullanıcı
// kararları S4 = A, S5 = A, K1 = A, K2 = A; Mimar V6–V8). Gerçek PostgreSQL; uygulama bağlantısı
// RLS'e tabi app_user. Kiracı izolasyonu orders.isolation dosyasında.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CartView, SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { OutboxWriter } from '../../../core/outbox';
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

const NOW = new Date('2026-12-04T08:00:00Z');

interface OrderRow extends Record<string, unknown> {
  id: string;
  number: string;
  seller_id: string;
  branch_id: string;
  currency_code: string;
  language_code: string;
  status: string;
  vat_included: boolean;
  subtotal: string;
  discount_total: string;
  vat_total: string;
  total: string;
  payment_term_days: number;
  delivery_snapshot: Record<string, unknown>;
  submitted_by_user_id: string;
}

describe('F4.3a sepet gönderimi ve bölünme (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;
  const clock = new FixedClock(NOW);

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.3a gönderim');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: clock },
      ],
    });
    w = new CartWorld(new TestHttp(app), region, cats);
  });

  beforeEach(() => {
    clock.set(NOW);
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  /** Gönderime hazır perakendeci: VÖEN (doğrulanmamış), şube onay kuralı `none`. */
  async function readyBuyer(rule: 'none' | 'every_order' = 'none'): Promise<Who> {
    const who = await w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    await businessRows(
      who.buyer.businessId,
      'update branches set approval_rule = $2, approval_threshold = null where id = $1',
      [who.branchId, rule],
    );
    return who;
  }

  async function put(who: Who, packagingId: string, qty: string) {
    const res = await w.putItem(who, packagingId, qty);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as CartView;
  }

  async function submit(
    who: Who,
    key: string = randomUUID(),
    lang?: string,
    branchId = who.branchId,
    userId = who.buyer.admin.userId,
  ) {
    const api = await w.as(who.buyer.businessId, userId, lang);
    return await api.post('/api/v1/cart/submit', { branchId }).set('Idempotency-Key', key);
  }

  async function ok(
    who: Who,
    key?: string,
    lang?: string,
    userId?: string,
  ): Promise<SubmitResultView> {
    const res = await submit(who, key, lang, who.branchId, userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as SubmitResultView;
  }

  async function buyerOrders(who: Who): Promise<OrderRow[]> {
    return await businessRows<OrderRow>(
      who.buyer.businessId,
      'select * from orders where buyer_id = $1 order by number, seller_id',
      [who.buyer.businessId],
    );
  }

  async function cartPackagings(who: Who): Promise<string[]> {
    const rows = await businessRows<{ packaging_id: string }>(
      who.buyer.businessId,
      `select ci.packaging_id from cart_items ci join carts c on c.id = ci.cart_id
        where c.branch_id = $1 order by ci.packaging_id`,
      [who.branchId],
    );
    return rows.map((row) => row.packaging_id);
  }

  it('F4.3a-AC1 üç toptancılı sepet üç sipariş olur: numara, taraflar, şube, para birimi, durum geçmişi', async () => {
    const who = await readyBuyer();
    const sellers = [];
    for (let i = 0; i < 3; i += 1) {
      const item = await w.connectedProduct(who, { at: NOW, price: '10' });
      sellers.push(item);
      await put(who, item.product.caseId, '2');
    }
    const result = await ok(who);
    expect(result.orders).toHaveLength(3);
    expect(result.skippedGroups).toEqual([]);
    expect(result.skippedItems).toEqual([]);
    expect(new Set(result.orders.map((o) => o.sellerId))).toEqual(
      new Set(sellers.map((s) => s.seller.businessId)),
    );
    for (const order of result.orders) {
      expect(order.number).toBe('2026-000001');
      expect(order.total).toEqual({ amount: '20.00', currency: 'AZN' });
    }

    const rows = await buyerOrders(who);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({
        branch_id: who.branchId,
        currency_code: 'AZN',
        status: 'submitted',
        submitted_by_user_id: who.buyer.admin.userId,
      });
      const history = await businessRows<{ from_status: string | null; to_status: string }>(
        row.seller_id,
        'select from_status, to_status from order_status_history where order_id = $1',
        [row.id],
      );
      expect(history).toEqual([{ from_status: null, to_status: 'submitted' }]);
    }
    // Gönderilen kalemler sepetten silinir.
    expect(await cartPackagings(who)).toEqual([]);

    // Aynı toptancıya ikinci sipariş sıradaki numarayı alır (V7).
    const first = sellers[0];
    if (first === undefined) throw new Error('toptancı yok');
    await put(who, first.product.caseId, '2');
    const again = await ok(who);
    expect(again.orders.map((o) => o.number)).toEqual(['2026-000002']);
  });

  it('F4.3a-AC1 numara yılı toptancının saat diliminde (V7: Bakı 31 Aralık 21:00 UTC = yeni yıl)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    clock.set(new Date('2026-12-31T21:00:00Z'));
    const result = await ok(who);
    expect(result.orders.map((o) => o.number)).toEqual(['2027-000001']);
  });

  it('F4.3a-AC2 satır kopyası (ad tüm dillerde, birim, fiyat, kaynak, KDV) ve toplamlar; dil, vade ve teslim bilgisi (K2 = A)', async () => {
    const who = await readyBuyer();
    // KDV hariç liste (%18): 3 koli × 12,5 = 37,50 net + 6,75 KDV = 44,25.
    const item = await w.connectedProduct(who, { at: NOW, price: '12.5', vatIncluded: false });
    await businessRows(
      item.seller.businessId,
      'update connections set payment_term_days = 14 where id = $1',
      [item.connectionId],
    );
    const cart = await put(who, item.product.caseId, '3');
    const source = cart.groups[0]?.items[0]?.price.source;
    const result = await ok(who, undefined, 'ru');
    expect(result.orders[0]?.total).toEqual({ amount: '44.25', currency: 'AZN' });

    const [order] = await buyerOrders(who);
    expect(order).toMatchObject({
      language_code: 'ru',
      vat_included: false,
      subtotal: '37.50',
      discount_total: '0.00',
      vat_total: '6.75',
      total: '44.25',
      payment_term_days: 14,
    });
    const [contact] = await platformRows<{ full_name: string; phone_e164: string }>(
      'select full_name, phone_e164 from users where id = $1',
      [who.buyer.admin.userId],
    );
    expect(order?.delivery_snapshot).toEqual({
      branchName: expect.stringMatching(/^Şube /) as unknown,
      addressLine: 'Ünvan',
      regionId: null,
      geoLat: null,
      geoLng: null,
      contactName: contact?.full_name,
      contactPhone: contact?.phone_e164,
    });
    const lines = await businessRows(
      who.buyer.businessId,
      `select variant_id, packaging_id, name_snapshot, unit_code, base_qty_per_unit, qty_ordered,
              qty_approved, unit_price, base_unit_price, price_source, tier_discount_pct,
              branch_discount_pct, line_total, vat_rate, vat_included
         from order_items where order_id = $1`,
      [order?.id],
    );
    expect(lines).toEqual([
      {
        variant_id: item.product.variantId,
        packaging_id: item.product.caseId,
        name_snapshot: { az: 'Şampun 400 ml', ru: 'Шампунь 400 мл' },
        unit_code: 'XCT',
        base_qty_per_unit: '24.000',
        qty_ordered: '3.000',
        qty_approved: null,
        unit_price: '12.5000',
        base_unit_price: '12.5000',
        price_source: source,
        tier_discount_pct: '0.00',
        branch_discount_pct: '0.00',
        line_total: '37.50',
        vat_rate: '18.00',
        vat_included: false,
      },
    ]);
  });

  it('F4.3a-AC2 fiyat gönderim anında yeniden hesaplanır; değişen satır bildirilir, gönderim durmaz (SF-04)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    clock.set(new Date(NOW.getTime() + 60 * 60 * 1000));
    await w.setPrice(item.seller, item.listId, item.product.caseId, '11');
    clock.set(new Date(NOW.getTime() + 2 * 60 * 60 * 1000));
    const result = await ok(who);
    expect(result.priceChangedPackagingIds).toEqual([item.product.caseId]);
    expect(result.orders[0]?.total).toEqual({ amount: '22.00', currency: 'AZN' });
  });

  it('F4.3a-AC3 bağlantısı aktif olmayan grup sipariş olmaz ve sepette kalır; diğeri oluşur', async () => {
    const who = await readyBuyer();
    const live = await w.connectedProduct(who, { at: NOW, price: '10' });
    const ended = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, live.product.caseId, '2');
    await put(who, ended.product.caseId, '2');
    await businessRows(
      ended.seller.businessId,
      `update connections set status = 'cancelled', ended_at = $2, ended_by_side = 'seller',
              end_reason = 'other', ended_by_user_id = $3 where id = $1`,
      [ended.connectionId, NOW, ended.seller.admin.userId],
    );
    const result = await ok(who);
    expect(result.orders.map((o) => o.sellerId)).toEqual([live.seller.businessId]);
    expect(result.skippedGroups).toEqual([
      { sellerId: ended.seller.businessId, reason: 'CONNECTION_NOT_ACTIVE' },
    ]);
    expect(await cartPackagings(who)).toEqual([ended.product.caseId]);
  });

  it('F4.3a-AC4 en az tutarın altındaki grup gönderilmez ve sepette kalır (S5 = A, eşitlik geçer)', async () => {
    const who = await readyBuyer();
    const low = await w.connectedProduct(who, { at: NOW, price: '10' });
    const equal = await w.connectedProduct(who, { at: NOW, price: '10' });
    await businessRows(
      low.seller.businessId,
      'update seller_profiles set min_order_amount = 20.01 where business_id = $1',
      [low.seller.businessId],
    );
    await businessRows(
      equal.seller.businessId,
      'update seller_profiles set min_order_amount = 20 where business_id = $1',
      [equal.seller.businessId],
    );
    await put(who, low.product.caseId, '2');
    await put(who, equal.product.caseId, '2');
    const result = await ok(who);
    expect(result.orders.map((o) => o.sellerId)).toEqual([equal.seller.businessId]);
    expect(result.skippedGroups).toEqual([
      { sellerId: low.seller.businessId, reason: 'BELOW_MIN_ORDER_AMOUNT' },
    ]);
    expect(await cartPackagings(who)).toEqual([low.product.caseId]);
  });

  it('F4.3a-K1 grupta artık alınamayan satır sepette kalır, grubun geri kalanı gönderilir; sağlam satırı olmayan grup PRICE_NOT_AVAILABLE', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    const archivedProduct = await w.publish(item.seller);
    await w.setPrice(item.seller, item.listId, archivedProduct.caseId, '10');
    await put(who, item.product.caseId, '2');
    await put(who, archivedProduct.caseId, '2');
    const only = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, only.product.caseId, '2');
    const seller = await w.seller$(item.seller);
    const archived = await seller.patch(`/api/v1/products/${archivedProduct.productId}`, {
      status: 'archived',
    });
    expect(archived.status, JSON.stringify(archived.body)).toBe(200);
    const onlySeller = await w.seller$(only.seller);
    expect(
      (await onlySeller.patch(`/api/v1/products/${only.product.productId}`, { status: 'archived' }))
        .status,
    ).toBe(200);

    const result = await ok(who);
    expect(result.orders.map((o) => o.sellerId)).toEqual([item.seller.businessId]);
    expect(result.skippedItems).toEqual([
      {
        sellerId: item.seller.businessId,
        packagingId: archivedProduct.caseId,
        status: 'unavailable',
      },
    ]);
    expect(result.skippedGroups).toEqual([
      { sellerId: only.seller.businessId, reason: 'PRICE_NOT_AVAILABLE' },
    ]);
    expect(await cartPackagings(who)).toEqual([archivedProduct.caseId, only.product.caseId].sort());
    const [order] = await buyerOrders(who);
    const count = await businessRows<{ n: string }>(
      who.buyer.businessId,
      'select count(*)::text as n from order_items where order_id = $1',
      [order?.id],
    );
    expect(count[0]?.n).toBe('1');
  });

  it('F4.3a-AC5 bölünmenin ortasında hata: hiç sipariş oluşmaz, sepet değişmez (tek işlem)', async () => {
    const who = await readyBuyer();
    const a = await w.connectedProduct(who, { at: NOW, price: '10' });
    const b = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, a.product.caseId, '2');
    await put(who, b.product.caseId, '2');
    const before = await cartPackagings(who);

    const writer = app.get(OutboxWriter, { strict: false });
    const original = writer.write.bind(writer);
    let calls = 0;
    vi.spyOn(writer, 'write').mockImplementation(async (tx, event) => {
      calls += 1;
      // İlk sipariş tamamen yazıldıktan sonra ikinci siparişin olayında yapay hata.
      if (calls === 2) throw new Error('yapay hata (F4.3a-AC5)');
      await original(tx, event);
    });
    const res = await submit(who);
    expect(res.status).toBe(500);
    expect(calls).toBe(2);
    vi.restoreAllMocks();

    expect(await buyerOrders(who)).toEqual([]);
    expect(await cartPackagings(who)).toEqual(before);
    // Numara sayacı da geri alınır: sonraki gönderim 000001 ile başlar.
    const result = await ok(who);
    expect(result.orders.map((o) => o.number)).toEqual(['2026-000001', '2026-000001']);
  });

  it('F4.3a-VOEN VÖEN yoksa 422 VOEN_REQUIRED, sepet değişmez; doğrulanmamış VÖEN gönderir (US-006 AC4, AC5)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    await platformRows('update businesses set voen = null where id = $1', [who.buyer.businessId]);
    const res = await submit(who);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: 'VOEN_REQUIRED' });
    expect(await cartPackagings(who)).toEqual([item.product.caseId]);

    await platformRows('update businesses set voen = $2, verified_at = null where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}2`,
    ]);
    expect((await ok(who)).orders).toHaveLength(1);
  });

  it('F4.3a-ADDR adresi olmayan şube 422 BRANCH_ADDRESS_REQUIRED; boş sepet 422 CART_EMPTY', async () => {
    const who = await readyBuyer();
    const empty = await submit(who);
    expect(empty.status).toBe(422);
    expect(empty.body).toMatchObject({ code: 'CART_EMPTY' });

    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    await businessRows(
      who.buyer.businessId,
      'update branches set address_line = null where id = $1',
      [who.branchId],
    );
    const res = await submit(who);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: 'BRANCH_ADDRESS_REQUIRED' });
  });

  /** F4.2a: onaya düşen sepeti testte yeniden açar (onay akışı cart-approval dosyasında). */
  async function reopen(who: Who): Promise<void> {
    await businessRows(
      who.buyer.businessId,
      `update carts set status = 'open', submitted_by_user_id = null, submitted_at = null
        where branch_id = $1`,
      [who.branchId],
    );
  }

  it('F4.3a-APR onay kuralı: every_order onaya düşer (F4.2a 202, sipariş yok); eşiğe eşit doğrudan, eşik üstü onaya (US-041 AC4)', async () => {
    const who = await readyBuyer('every_order');
    // K1 = A (F4.2a): onay yetkisi olmayan gönderen (Satın Alma Sorumlusu).
    const purchaser = await w.branchMember(who, 'buyer_purchaser');
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    const every = await submit(who, undefined, undefined, who.branchId, purchaser.userId);
    expect(every.status).toBe(202);
    expect(every.body).toEqual({ status: 'pending_approval' });
    expect(await cartPackagings(who)).toEqual([item.product.caseId]);
    expect(await buyerOrders(who)).toEqual([]);
    await reopen(who);

    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'above_amount', approval_threshold = 19.99 where id = $1`,
      [who.branchId],
    );
    const above = await submit(who, undefined, undefined, who.branchId, purchaser.userId);
    expect(above.status).toBe(202);
    await reopen(who);

    await businessRows(
      who.buyer.businessId,
      'update branches set approval_threshold = 20 where id = $1',
      [who.branchId],
    );
    expect((await ok(who, undefined, undefined, purchaser.userId)).orders).toHaveLength(1);
  });

  it('F4.3a-APR karışık para birimi (M3 = A): none doğrudan gönderir; above_amount onaya düşer', async () => {
    const who = await readyBuyer();
    const purchaser = await w.branchMember(who, 'buyer_purchaser');
    const azn = await w.connectedProduct(who, { at: NOW, price: '10' });
    const other = await w.connectedProduct(who, { at: NOW, price: '1' });
    await platformRows(
      `insert into currencies (code, symbol, decimals, is_active)
       values ('XMC', 'X', 2, true) on conflict do nothing`,
    );
    await platformRows(`update businesses set currency_code = 'XMC' where id = $1`, [
      other.seller.businessId,
    ]);
    const relisted = await businessRows<{ id: string }>(
      other.seller.businessId,
      `update price_lists set currency_code = 'XMC' where seller_id = $1 returning id`,
      [other.seller.businessId],
    );
    expect(relisted.length).toBeGreaterThan(0);
    await put(who, azn.product.caseId, '1');
    await put(who, other.product.caseId, '1');

    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'above_amount', approval_threshold = 1000 where id = $1`,
      [who.branchId],
    );
    const mixed = await submit(who, undefined, undefined, who.branchId, purchaser.userId);
    expect(mixed.status).toBe(202);
    expect(await buyerOrders(who)).toEqual([]);
    await reopen(who);

    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'none', approval_threshold = null where id = $1`,
      [who.branchId],
    );
    const result = await ok(who, undefined, undefined, purchaser.userId);
    expect(result.orders.map((order) => order.total.currency).sort()).toEqual(['AZN', 'XMC']);
  });

  it('F4.3a-IDEM anahtarsız istek 422 VALIDATION_FAILED; aynı anahtarla tekrar aynı yanıt ve tek sipariş (R55)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    const keyless = await w.h
      .http()
      .post('/api/v1/cart/submit')
      .set({
        ...(await w.h.bearer(who.buyer.admin.userId)),
        'X-Business-Id': who.buyer.businessId,
      })
      .send({ branchId: who.branchId });
    expect(keyless.status).toBe(422);
    expect(keyless.body).toMatchObject({ code: 'VALIDATION_FAILED' });

    const key = randomUUID();
    const first = await ok(who, key);
    const second = await ok(who, key);
    expect(second).toEqual(first);
    expect(await buyerOrders(who)).toHaveLength(1);
  });

  it('F4.3a-CRED kredi limiti uyarısı açık siparişleri ekler (S4 = A)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await businessRows(
      item.seller.businessId,
      'update connections set credit_limit = 25 where id = $1',
      [item.connectionId],
    );
    await put(who, item.product.caseId, '2');
    await ok(who);
    // Açık sipariş 20 + yeni grup 20 = 40 > 25 (grup tek başına 20 < 25).
    const cart = await put(who, item.product.caseId, '2');
    expect(cart.groups[0]?.creditLimitWarning).toBe(true);
  });

  it('F4.3a-HIST siparişli perakendeci "geçmişli"; arşivde teslim bilgisinden iletişim silinir, adres kalır (R52, K2 = A)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    await ok(who);
    const [history] = await platformRows<{ h: boolean; d: boolean }>(
      'select business_has_history($1) as h, dormant_eligible($1) as d',
      [who.buyer.businessId],
    );
    expect(history).toEqual({ h: true, d: false });

    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      who.buyer.businessId,
    ]);
    const [order] = await platformRows<{ delivery_snapshot: Record<string, unknown> }>(
      'select delivery_snapshot from orders where buyer_id = $1',
      [who.buyer.businessId],
    );
    expect(order?.delivery_snapshot).not.toHaveProperty('contactName');
    expect(order?.delivery_snapshot).not.toHaveProperty('contactPhone');
    expect(order?.delivery_snapshot).toMatchObject({ addressLine: 'Ünvan' });
  });

  it('F4.3a-NOTIFY toptancının orders.approve izinli üyesine order.submitted olayı (yükte yalnız kimlik)', async () => {
    const who = await readyBuyer();
    const item = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, item.product.caseId, '2');
    const result = await ok(who);
    const orderId = result.orders[0]?.id;
    const events = await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = 'order.submitted' and aggregate_id = $1`,
      [orderId],
    );
    expect(events.map((e) => e.payload)).toEqual([
      {
        orderId,
        sellerId: item.seller.businessId,
        buyerId: who.buyer.businessId,
        userId: item.seller.admin.userId,
      },
    ]);
  });

  it('F4.3a-PERF NFR-12: 5 toptancı × 20 kalem gönderim süresi (yalnız rapor)', async () => {
    const who = await readyBuyer();
    const packagings: string[] = [];
    for (let s = 0; s < 5; s += 1) {
      const first = await w.connectedProduct(who, { at: NOW, price: '10' });
      packagings.push(first.product.caseId);
      for (let i = 1; i < 20; i += 1) {
        const product = await w.publish(first.seller);
        await w.setPrice(first.seller, first.listId, product.caseId, '10');
        packagings.push(product.caseId);
      }
    }
    const timings: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      for (const id of packagings) await put(who, id, '2');
      const started = performance.now();
      const result = await ok(who);
      timings.push(performance.now() - started);
      expect(result.orders).toHaveLength(5);
    }
    timings.sort((a, b) => a - b);
    // CI süresi kararsız: eşik yalnız raporlanır (faz spesifikasyonu R54).
    process.stdout.write(
      `F4.3a-PERF gönderim (5 × 20): ${timings.map((t) => t.toFixed(0)).join(', ')} ms\n`,
    );
    expect(timings).toHaveLength(3);
  }, 240_000);
});
