// F4.6a sipariş listesi ve detay (kart docs/tasks/F4.6a.md; R50, R53; F4.2b K1 = A; V11).
// Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Fikstürler sepet modülünde (sipariş
// yalnız sepet gönderimiyle doğar), bu yüzden test burada (F4.4a ile aynı modül sınırı).
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OrderDetailView, OrderListView, SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  businessRows,
  CartWorld,
  type Member,
  newRegion,
  platformRows,
  type Published,
  runSeeds,
  seedCategories,
  type Seller,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-09T09:00:00Z');

interface Supplier {
  readonly seller: Seller;
  readonly product: Published;
  readonly connectionId: string;
}

describe('F4.6a sipariş listesi ve detay (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.6a liste');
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

  async function readyBuyer(): Promise<Who> {
    const who = await w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    return who;
  }

  async function supplier(who: Who, price = '10'): Promise<Supplier> {
    const made = await w.connectedProduct(who, { at: NOW, price });
    return { seller: made.seller, product: made.product, connectionId: made.connectionId };
  }

  /** Bir toptancının ürününden `qty` koli; `userId` gönderir (varsayılan alıcı admini). */
  async function order(
    who: Who,
    from: Supplier,
    options: { qty?: string; userId?: string; branchId?: string } = {},
  ): Promise<string> {
    const userId = options.userId ?? who.buyer.admin.userId;
    const branchId = options.branchId ?? who.branchId;
    const put = await w.putItem(who, from.product.caseId, options.qty ?? '2', userId, branchId);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const res = await (
      await w.as(who.buyer.businessId, userId)
    ).post('/api/v1/cart/submit', {
      branchId,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = (res.body as SubmitResultView).orders.find(
      (item) => item.sellerId === from.seller.businessId,
    )?.id;
    if (id === undefined) throw new Error('sipariş oluşmadı');
    return id;
  }

  async function approve(from: Supplier, orderId: string, body: object = {}) {
    const res = await (
      await w.seller$(from.seller)
    )
      .post(`/api/v1/orders/${orderId}/approve`, body)
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async function list(businessId: string, userId: string, query = '') {
    return await (await w.as(businessId, userId)).get(`/api/v1/orders${query}`);
  }

  function ids(body: unknown): string[] {
    return (body as OrderListView).items.map((item) => item.id);
  }

  it('F4.6a-AC1 toptancı kendi siparişlerini görür; durum, müşteri, tarih süzgeci ve imleç', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const other = await readyBuyer();
    await activeConnectionFor(s, other);
    const a = await order(who, s);
    const b = await order(who, s);
    const c = await order(other, s);
    await approve(s, b);

    const all = await list(s.seller.businessId, s.seller.admin.userId);
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(ids(all.body)).toEqual([c, b, a]);
    const first = (all.body as OrderListView).items[0];
    expect(first).toMatchObject({
      status: 'submitted',
      sellerId: s.seller.businessId,
      buyerId: other.buyer.businessId,
      itemCount: 1,
      currency: 'AZN',
    });
    expect(first?.number).toMatch(/^2026-\d{6}$/);
    expect(first?.buyerName).toMatch(/\S/);
    expect(first?.sellerName).toMatch(/\S/);
    expect(first?.branchName).toMatch(/\S/);

    const approved = await list(s.seller.businessId, s.seller.admin.userId, '?status=approved');
    expect(ids(approved.body)).toEqual([b]);
    const two = await list(
      s.seller.businessId,
      s.seller.admin.userId,
      '?status=approved&status=submitted',
    );
    expect(ids(two.body)).toEqual([c, b, a]);
    const byBuyer = await list(
      s.seller.businessId,
      s.seller.admin.userId,
      `?counterpartyId=${who.buyer.businessId}`,
    );
    expect(ids(byBuyer.body)).toEqual([b, a]);
    const late = await list(
      s.seller.businessId,
      s.seller.admin.userId,
      `?from=${encodeURIComponent('2026-12-10T00:00:00Z')}`,
    );
    expect(ids(late.body)).toEqual([]);
    const inRange = await list(
      s.seller.businessId,
      s.seller.admin.userId,
      `?from=${encodeURIComponent('2026-12-09T00:00:00Z')}&to=${encodeURIComponent('2026-12-09T23:59:59Z')}`,
    );
    expect(ids(inRange.body)).toEqual([c, b, a]);

    const page1 = await list(s.seller.businessId, s.seller.admin.userId, '?limit=2');
    const body1 = page1.body as OrderListView;
    expect(ids(body1)).toEqual([c, b]);
    expect(body1.nextCursor).toBe(b);
    const page2 = await list(s.seller.businessId, s.seller.admin.userId, `?limit=2&cursor=${b}`);
    expect(ids(page2.body)).toEqual([a]);
    expect((page2.body as OrderListView).nextCursor).toBeNull();

    const bad = await list(
      s.seller.businessId,
      s.seller.admin.userId,
      `?from=${encodeURIComponent('2026-12-10T00:00:00Z')}&to=${encodeURIComponent('2026-12-09T00:00:00Z')}`,
    );
    expect(bad.status).toBe(422);
  });

  it('F4.6a-AC2 şube kapsamı yalnız kendi şubesi; başka şube süzgeci 404; şubesiz üye boş; admin tüm şubeler', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const otherBranch = await w.newBranch(who.buyer);
    const own = await order(who, s);
    const elsewhere = await order(who, s, { branchId: otherBranch });

    const admin = await list(who.buyer.businessId, who.buyer.admin.userId);
    expect(ids(admin.body)).toEqual([elsewhere, own]);
    const filtered = await list(
      who.buyer.businessId,
      who.buyer.admin.userId,
      `?branchId=${otherBranch}`,
    );
    expect(ids(filtered.body)).toEqual([elsewhere]);

    const staff = await w.branchMember(who, 'buyer_branch_staff');
    const scoped = await list(who.buyer.businessId, staff.userId);
    expect(ids(scoped.body)).toEqual([own]);
    const foreign = await list(who.buyer.businessId, staff.userId, `?branchId=${otherBranch}`);
    expect(foreign.status).toBe(404);
    const detail = await (
      await w.as(who.buyer.businessId, staff.userId)
    ).get(`/api/v1/orders/${elsewhere}`);
    expect(detail.status).toBe(404);

    const branchless = await addMember(who.buyer.businessId, 'buyer_branch_staff');
    const none = await list(who.buyer.businessId, branchless.userId);
    expect(none.status).toBe(200);
    expect(ids(none.body)).toEqual([]);
  });

  it('F4.6a-AC3 mine=true yalnız çağıranın gönderdiği siparişler', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const purchaser = await w.branchMember(who, 'buyer_purchaser');
    const byAdmin = await order(who, s);
    // Satın alma sorumlusunun sepeti onaya düşer; şube admini onaylar (F4.2b K1 = A: sipariş
    // gönderenindir).
    const put = await w.putItem(who, s.product.caseId, '2', purchaser.userId);
    expect(put.status).toBe(200);
    const sent = await (
      await w.as(who.buyer.businessId, purchaser.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(202);
    const approved = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/approve', { branchId: who.branchId });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const byPurchaser = (approved.body as SubmitResultView).orders[0]?.id;

    const mine = await list(who.buyer.businessId, purchaser.userId, '?mine=true');
    expect(ids(mine.body)).toEqual([byPurchaser]);
    const adminMine = await list(who.buyer.businessId, who.buyer.admin.userId, '?mine=true');
    expect(ids(adminMine.body)).toEqual([byAdmin]);
    const everyone = await list(who.buyer.businessId, purchaser.userId, '?mine=false');
    expect(ids(everyone.body)).toEqual([byPurchaser, byAdmin]);
  });

  it('F4.6a-AC4 temsilci (assigned) yalnız atandığı bağlantıların siparişlerini görür', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const other = await readyBuyer();
    const otherConnection = await activeConnectionFor(s, other);
    const rep = await addMember(s.seller.businessId, 'seller_sales_rep');
    const assigned = await order(who, s);
    await order(other, s);

    const before = await list(s.seller.businessId, rep.userId);
    expect(before.status).toBe(200);
    expect(ids(before.body)).toEqual([]);

    await assignRep(s, s.connectionId, rep);
    const after = await list(s.seller.businessId, rep.userId);
    expect(ids(after.body)).toEqual([assigned]);
    const notMine = await (
      await w.as(s.seller.businessId, rep.userId)
    ).get(
      `/api/v1/orders/${ids((await list(s.seller.businessId, s.seller.admin.userId, `?counterpartyId=${other.buyer.businessId}`)).body)[0] ?? ''}`,
    );
    expect(notMine.status).toBe(404);
    expect(otherConnection).toBeDefined();

    // Kargocu F5.1'e kadar bu kurala düşer: atanmış müşterisi yoksa boş.
    const courier = await addMember(s.seller.businessId, 'seller_courier');
    expect(ids((await list(s.seller.businessId, courier.userId)).body)).toEqual([]);
  });

  it('F4.6a-AC5 depo kapsamı (K1 = A) yalnız karşılama deposu kendi deposu olan siparişler', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const api = await w.seller$(s.seller);
    const main = await api.post('/api/v1/warehouses', { name: 'Əsas anbar' });
    expect(main.status, JSON.stringify(main.body)).toBe(201);
    const second = await api.post('/api/v1/warehouses', { name: 'İkinci anbar' });
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const mainId = (main.body as { id: string }).id;
    const secondId = (second.body as { id: string }).id;

    const approvedId = await order(who, s);
    await approve(s, approvedId);
    const submittedId = await order(who, s);

    const keeper = async (warehouseId: string) => {
      const member = await addMember(s.seller.businessId, 'seller_warehouse');
      await platformRows('update memberships set warehouse_id = $2 where id = $1', [
        member.membershipId,
        warehouseId,
      ]);
      return member;
    };
    const mainKeeper = await keeper(mainId);
    const otherKeeper = await keeper(secondId);

    const seen = await list(s.seller.businessId, mainKeeper.userId);
    expect(seen.status, JSON.stringify(seen.body)).toBe(200);
    expect(ids(seen.body)).toEqual([approvedId]);
    expect(ids((await list(s.seller.businessId, otherKeeper.userId)).body)).toEqual([]);
    const own = await (
      await w.as(s.seller.businessId, mainKeeper.userId)
    ).get(`/api/v1/orders/${approvedId}`);
    expect(own.status).toBe(200);
    // Depo boş (henüz onaylanmamış) sipariş depo sorumlusuna görünmez.
    const pending = await (
      await w.as(s.seller.businessId, mainKeeper.userId)
    ).get(`/api/v1/orders/${submittedId}`);
    expect(pending.status).toBe(404);
    const foreign = await (
      await w.as(s.seller.businessId, otherKeeper.userId)
    ).get(`/api/v1/orders/${approvedId}`);
    expect(foreign.status).toBe(404);
    // Deposuz depo sorumlusu hiçbir şey görmez.
    const loose = await addMember(s.seller.businessId, 'seller_warehouse');
    expect(ids((await list(s.seller.businessId, loose.userId)).body)).toEqual([]);
  });

  it('F4.6a-AC6 detay: satırlar, değişiklik gerekçesi, geçmiş, taraf adları, teslim bilgisi; red gerekçesi', async () => {
    const who = await readyBuyer();
    const s = await supplier(who, '12.5');
    const orderId = await order(who, s, { qty: '4' });
    const [item] = await businessRows<{ id: string }>(
      who.buyer.businessId,
      'select id from order_items where order_id = $1',
      [orderId],
    );
    if (item === undefined) throw new Error('satır yok');
    await approve(s, orderId, {
      lines: [{ itemId: item.id, qtyApproved: '2', reason: 'Az qalıb' }],
    });

    for (const [businessId, userId] of [
      [who.buyer.businessId, who.buyer.admin.userId],
      [s.seller.businessId, s.seller.admin.userId],
    ] as const) {
      const res = await (await w.as(businessId, userId)).get(`/api/v1/orders/${orderId}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const detail = res.body as OrderDetailView;
      expect(detail).toMatchObject({
        id: orderId,
        status: 'approved',
        rejectReason: null,
        total: '25.00',
      });
      expect(detail.sellerName).toMatch(/\S/);
      expect(detail.buyerName).toMatch(/\S/);
      expect(detail.deliverySnapshot.branchName).toMatch(/\S/);
      expect(detail.deliverySnapshot.contactName).toMatch(/\S/);
      expect(detail.items).toHaveLength(1);
      expect(detail.items[0]).toMatchObject({
        id: item.id,
        qtyOrdered: '4.000',
        qtyApproved: '2.000',
        unitPrice: '12.5000',
        changeReason: 'Az qalıb',
      });
      expect(detail.items[0]?.name.az).toMatch(/\S/);
      expect(detail.history.map((entry) => [entry.from, entry.to, entry.actor])).toEqual([
        [null, 'submitted', 'buyer'],
        ['submitted', 'approved', 'seller'],
      ]);
    }

    const rejected = await order(who, s);
    const rej = await (
      await w.seller$(s.seller)
    ).post(`/api/v1/orders/${rejected}/reject`, {
      reason: 'Stok yoxdur',
    });
    expect(rej.status, JSON.stringify(rej.body)).toBe(200);
    const view = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).get(`/api/v1/orders/${rejected}`);
    expect((view.body as OrderDetailView).rejectReason).toBe('Stok yoxdur');
    expect((view.body as OrderDetailView).items[0]?.changeReason).toBeNull();

    const missing = await (await w.seller$(s.seller)).get(`/api/v1/orders/${randomUUID()}`);
    expect(missing.status).toBe(404);
    const invalid = await (await w.seller$(s.seller)).get('/api/v1/orders/abc');
    expect(invalid.status).toBe(422);
  });

  it('F4.6a-AC7 purchasedBefore: o şubenin onaylanmış satırları; gönderilmiş, reddedilmiş, 0 onaylı ve başka şube hariç', async () => {
    const who = await readyBuyer();
    const s = await supplier(who);
    const bought = s.product;
    const pending = await w.publish(s.seller);
    const rejectedProduct = await w.publish(s.seller);
    const zeroed = await w.publish(s.seller);
    const elsewhereProduct = await w.publish(s.seller);
    const list$ = (
      await businessRows<{ id: string }>(
        s.seller.businessId,
        'select id from price_lists where seller_id = $1 order by created_at limit 1',
        [s.seller.businessId],
      )
    )[0]?.id;
    if (list$ === undefined) throw new Error('liste yok');
    for (const product of [pending, rejectedProduct, zeroed, elsewhereProduct]) {
      await w.setPrice(s.seller, list$, product.caseId, '10');
    }
    const otherBranch = await w.newBranch(who.buyer);

    const page = async (branchId: string) => {
      const res = await (
        await w.as(who.buyer.businessId, who.buyer.admin.userId)
      ).get(`/api/v1/browse/products?branchId=${branchId}&purchasedBefore=true`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return (res.body as { items: { variantId: string }[] }).items.map((item) => item.variantId);
    };
    expect(await page(who.branchId)).toEqual([]);

    // Onaylanan iki satırlı sipariş: biri 0'a indirildi.
    await w.putItem(who, bought.caseId, '2');
    await w.putItem(who, zeroed.caseId, '2');
    const res = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const approvedId = (res.body as SubmitResultView).orders[0]?.id ?? '';
    const [zeroItem] = await businessRows<{ id: string }>(
      who.buyer.businessId,
      'select id from order_items where order_id = $1 and packaging_id = $2',
      [approvedId, zeroed.caseId],
    );
    await approve(s, approvedId, { lines: [{ itemId: zeroItem?.id, qtyApproved: '0' }] });

    // Yalnız gönderilmiş; reddedilmiş; başka şubede onaylanmış.
    await order(who, { ...s, product: pending });
    const rejected = await order(who, { ...s, product: rejectedProduct });
    const rej = await (
      await w.seller$(s.seller)
    ).post(`/api/v1/orders/${rejected}/reject`, {
      reason: 'Yox',
    });
    expect(rej.status).toBe(200);
    const elsewhere = await order(
      who,
      { ...s, product: elsewhereProduct },
      { branchId: otherBranch },
    );
    await approve(s, elsewhere);

    expect(await page(who.branchId)).toEqual([bought.variantId]);
    expect(await page(otherBranch)).toEqual([elsewhereProduct.variantId]);
  });

  async function activeConnectionFor(s: Supplier, other: Who): Promise<string> {
    return await activeConnection(s.seller, other.buyer, NOW);
  }

  async function assignRep(s: Supplier, connectionId: string, rep: Member): Promise<void> {
    const res = await (
      await w.seller$(s.seller)
    ).patch(`/api/v1/connections/${connectionId}/terms`, {
      salesRepMembershipId: rep.membershipId,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }
});
