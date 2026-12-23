// F4.8 tekrar sipariş (US-045 AC1; R42; kullanıcı kararları K1 = A, K2 = A, K3 = A; plan T1–T5).
// Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Kapsam / kiracı izolasyonu
// orders-reorder.isolation dosyasında.
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CartView, ReorderResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { SettingsService } from '../../settings';
import {
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  runSeeds,
  seedCategories,
  TestHttp,
  type Who,
} from './cart-fixtures';
import { OrderWorld } from './order-fixtures';

const NOW = new Date('2026-12-23T14:00:00Z');
const clock = new FixedClock(NOW);

/** Fiyat değişikliği yeni bir anda geçerli olur (geçerli olmuş fiyat satırı değişmez, K5). */
function tick(): void {
  clock.set(new Date(clock.now().getTime() + 60_000));
}

describe('F4.8 tekrar sipariş (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.8 tekrar');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: clock },
      ],
    });
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), NOW);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function reorder(who: Who, orderId: string, userId = who.buyer.admin.userId) {
    return await (
      await o.w.as(who.buyer.businessId, userId, 'az')
    ).post(`/api/v1/orders/${orderId}/reorder`, {});
  }

  async function cartLines(who: Who) {
    const res = await o.w.getCart(who);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body as CartView).groups.flatMap((group) =>
      group.items.map((item) => ({
        packagingId: item.packagingId,
        qty: item.qty,
        unitPrice: item.price.finalUnitPrice?.amount ?? null,
      })),
    );
  }

  /** Bir toptancıdan iki ürünlü sipariş: A 3 koli × 10, B 2 koli × 20. */
  async function twoLineOrder() {
    const who = await o.readyBuyer();
    const base = await o.sellerFor(who);
    const second = await o.w.publish(base.seller);
    await o.w.setPrice(base.seller, base.listId, second.caseId, '20');
    expect((await o.w.putItem(who, base.product.caseId, '3')).status).toBe(200);
    const orderId = await o.submit(who, second.caseId, '2');
    return { who, base, second, orderId, a: base.product.caseId, b: second.caseId };
  }

  it('US-045-AC1 alınabilir kalemler sepete güncel fiyatla eklenir; fiyat sepete yazılmaz', async () => {
    const { who, base, orderId, a, b } = await twoLineOrder();
    expect(await cartLines(who)).toEqual([]);

    const res = await reorder(who, orderId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as ReorderResultView;
    expect(body.branchId).toBe(who.branchId);
    expect(body.skipped).toEqual([]);
    expect(
      body.added.map(({ packagingId, qty, rounded, kept }) => ({
        packagingId,
        qty,
        rounded,
        kept,
      })),
    ).toEqual([
      { packagingId: a, qty: '3', rounded: false, kept: false },
      { packagingId: b, qty: '2', rounded: false, kept: false },
    ]);
    expect(body.added.every((line) => line.name !== '')).toBe(true);
    expect(await cartLines(who)).toEqual(
      expect.arrayContaining([
        { packagingId: a, qty: '3', unitPrice: '10.0000' },
        { packagingId: b, qty: '2', unitPrice: '20.0000' },
      ]),
    );

    // Fiyat sonradan değişir: sepet yeni fiyatı gösterir (US-040 AC4).
    tick();
    await o.w.setPrice(base.seller, base.listId, a, '12');
    expect(await cartLines(who)).toEqual(
      expect.arrayContaining([{ packagingId: a, qty: '3', unitPrice: '12.0000' }]),
    );
  });

  it('F4.8-AC1 eklenemeyenler gerekçeli: arşivlenen ürün not_available, fiyatı 0 no_price, stok engeli out_of_stock', async () => {
    const { who, base, second, orderId, a, b } = await twoLineOrder();
    const archived = await (
      await o.w.seller$(base.seller)
    ).patch(`/api/v1/products/${second.productId}`, { status: 'archived' });
    expect(archived.status, JSON.stringify(archived.body)).toBe(200);
    tick();
    await o.w.setPrice(base.seller, base.listId, a, '0');

    const res = await reorder(who, orderId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as ReorderResultView;
    expect(body.added).toEqual([]);
    expect(body.skipped.map(({ packagingId, reason }) => ({ packagingId, reason }))).toEqual([
      { packagingId: a, reason: 'no_price' },
      { packagingId: b, reason: 'not_available' },
    ]);
    // Arşivli üründe ad siparişin anlık görüntüsünden.
    expect(body.skipped.every((line) => line.name !== '')).toBe(true);
    expect(await cartLines(who)).toEqual([]);

    // Stok engeli: ürün "stokta yok" işaretlenir.
    const flagged = await o.place();
    const flag = await (
      await o.w.seller$(flagged.seller)
    ).put(`/api/v1/variants/${flagged.product.variantId}/availability`, { isAvailable: false });
    expect(flag.status, JSON.stringify(flag.body)).toBe(200);
    const blocked = await reorder(flagged.who, flagged.orderId);
    expect(blocked.status).toBe(200);
    expect((blocked.body as ReorderResultView).skipped).toMatchObject([
      { packagingId: flagged.product.caseId, reason: 'out_of_stock' },
    ]);
  });

  it('F4.8-AC1 bağlantı bitince kalemler not_available', async () => {
    const placed = await o.place();
    const cancel = await (
      await o.w.seller$(placed.seller)
    ).post(`/api/v1/connections/${placed.connectionId}/cancel`, { reason: 'other', confirm: true });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    const res = await reorder(placed.who, placed.orderId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as ReorderResultView).skipped).toMatchObject([
      { packagingId: placed.product.caseId, reason: 'not_available' },
    ]);
  });

  it('F4.8-AC1 sepet satır sınırı dolunca yeni ürünler cart_limit; sepette olan ürün sınırı aşmaz', async () => {
    const { who, orderId, a, b } = await twoLineOrder();
    const settings = app.get(SettingsService);
    const original = settings.get.bind(settings);
    const spy = vi
      .spyOn(settings, 'get')
      .mockImplementation(((key: Parameters<SettingsService['get']>[0], ...rest: unknown[]) =>
        key === 'cart.max_items'
          ? Promise.resolve(1)
          : (original as (...args: unknown[]) => Promise<unknown>)(
              key,
              ...rest,
            )) as SettingsService['get']);
    try {
      const res = await reorder(who, orderId);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const body = res.body as ReorderResultView;
      expect(body.added.map((line) => line.packagingId)).toEqual([a]);
      expect(body.skipped).toMatchObject([{ packagingId: b, reason: 'cart_limit' }]);
      // A sepette: ikinci çağrıda A yine eklenmiş sayılır, B yine sınırda.
      const again = await reorder(who, orderId);
      expect((again.body as ReorderResultView).added.map((line) => line.packagingId)).toEqual([a]);
    } finally {
      spy.mockRestore();
    }
  });

  it('F4.8-AC2 K1 = A istenen miktar (kısmi onaydan bağımsız); bugünkü kata yuvarlanır', async () => {
    const { who, base, orderId, a, b } = await twoLineOrder();
    const [itemA] = await businessRows<{ id: string }>(
      base.seller.businessId,
      'select id from order_items where order_id = $1 and packaging_id = $2',
      [orderId, a],
    );
    const approved = await (
      await o.w.seller$(base.seller)
    ).post(`/api/v1/orders/${orderId}/approve`, {
      lines: [{ itemId: itemA?.id, qtyApproved: '2', reason: 'Az qalıb' }],
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    // B'nin katı bugün 4: istenen 2 → en az / kat kuralıyla 4.
    await businessRows(
      base.seller.businessId,
      'update product_packaging set order_multiple = 4, min_order_qty = 4 where id = $1',
      [b],
    );

    const res = await reorder(who, orderId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(
      (res.body as ReorderResultView).added.map(({ packagingId, qty, rounded }) => ({
        packagingId,
        qty,
        rounded,
      })),
    ).toEqual([
      { packagingId: a, qty: '3', rounded: false },
      { packagingId: b, qty: '4', rounded: true },
    ]);
  });

  it('F4.8-AC2 K2 = A sepette büyük miktar korunur, küçükse siparişin miktarına çıkar; ikinci çağrı aynı sonuç', async () => {
    const { who, orderId, a, b } = await twoLineOrder();
    // Sepette A 2 (siparişte 3), B 5 (siparişte 2).
    expect((await o.w.putItem(who, a, '2')).status).toBe(200);
    expect((await o.w.putItem(who, b, '5')).status).toBe(200);

    const first = await reorder(who, orderId);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const pick = (body: unknown) =>
      (body as ReorderResultView).added.map(({ packagingId, qty, kept }) => ({
        packagingId,
        qty,
        kept,
      }));
    expect(pick(first.body)).toEqual([
      { packagingId: a, qty: '3', kept: false },
      { packagingId: b, qty: '5', kept: true },
    ]);
    // İkinci basış miktarı katlamaz.
    const second = await reorder(who, orderId);
    expect(pick(second.body)).toEqual([
      { packagingId: a, qty: '3', kept: true },
      { packagingId: b, qty: '5', kept: true },
    ]);
    expect(await cartLines(who)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ packagingId: a, qty: '3' }),
        expect.objectContaining({ packagingId: b, qty: '5' }),
      ]),
    );
  });

  it('F4.8-AC3 onay bekleyen sepet 409 CART_NOT_OPEN, pasif şube 409 BRANCH_INACTIVE; sepet değişmez', async () => {
    const { who, base, orderId } = await twoLineOrder();
    await businessRows(
      who.buyer.businessId,
      `update branches set approval_rule = 'every_order', approval_threshold = null where id = $1`,
      [who.branchId],
    );
    const purchaser = await o.w.branchMember(who, 'buyer_purchaser');
    expect((await o.w.putItem(who, base.product.caseId, '2', purchaser.userId)).status).toBe(200);
    const sent = await (
      await o.w.as(who.buyer.businessId, purchaser.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(202);
    const before = await cartLines(who);

    const pending = await reorder(who, orderId);
    expect(pending.status).toBe(409);
    expect(pending.body).toMatchObject({ code: 'CART_NOT_OPEN' });
    expect(await cartLines(who)).toEqual(before);

    const other = await twoLineOrder();
    await businessRows(
      other.who.buyer.businessId,
      `update branches set status = 'inactive' where id = $1`,
      [other.who.branchId],
    );
    const inactive = await reorder(other.who, other.orderId);
    expect(inactive.status).toBe(409);
    expect(inactive.body).toMatchObject({ code: 'BRANCH_INACTIVE' });
  });

  it('F4.8-K3 iptal ve red edilen sipariş de tekrarlanabilir; şube kapsamlı üye kendi şubesinin siparişini tekrarlar', async () => {
    const rejected = await o.place();
    const reject = await (
      await o.w.seller$(rejected.seller)
    ).post(`/api/v1/orders/${rejected.orderId}/reject`, { reason: 'Yoxdur' });
    expect(reject.status, JSON.stringify(reject.body)).toBe(200);
    const fromRejected = await reorder(rejected.who, rejected.orderId);
    expect(fromRejected.status, JSON.stringify(fromRejected.body)).toBe(200);
    expect((fromRejected.body as ReorderResultView).added).toHaveLength(1);

    const cancelled = await o.place();
    const cancel = await o.cancelAs(
      cancelled.who.buyer.businessId,
      cancelled.who.buyer.admin.userId,
      cancelled.orderId,
    );
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    const staff = await o.w.branchMember(cancelled.who, 'buyer_branch_staff');
    const fromCancelled = await reorder(cancelled.who, cancelled.orderId, staff.userId);
    expect(fromCancelled.status, JSON.stringify(fromCancelled.body)).toBe(200);
    expect((fromCancelled.body as ReorderResultView).added).toHaveLength(1);
  });

  it('F4.8-AC4 cart.edit izni olmayan perakendeci üyesi 403', async () => {
    const placed = await o.place();
    const accountant = await addMember(placed.who.buyer.businessId, 'buyer_accountant');
    const res = await reorder(placed.who, placed.orderId, accountant.userId);
    expect(res.status).toBe(403);
  });
});
