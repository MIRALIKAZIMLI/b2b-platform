// F4.4a toptancı onayı, red, hazırlık ve stok rezervasyonu (US-043 AC1–AC5, US-039 AC2–AC4,
// US-055 AC4, SF-05; kullanıcı kararları S3 = A, S6 = A, K1 = A; plan T1–T6). Gerçek PostgreSQL;
// uygulama bağlantısı RLS'e tabi app_user. Eşzamanlı son stok testi ayrı dosyada (concurrency),
// kiracı izolasyonu orders-approval.isolation dosyasında.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OrderDecisionView, SubmitResultView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { withTenantTx } from '../../../core/db';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { StockService } from '../../inventory';
import {
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  type Published,
  runSeeds,
  seedCategories,
  type Seller,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-08T09:00:00Z');

interface StockRow extends Record<string, unknown> {
  on_hand: string;
  reserved: string;
}

interface Placed {
  readonly who: Who;
  readonly seller: Seller;
  readonly listId: string;
  readonly warehouseId: string;
  readonly orderId: string;
  /** Satır kimlikleri sepet sırasıyla (ambalaj → satır). */
  readonly itemByPackaging: Map<string, string>;
  readonly variants: string[];
  readonly products: Published[];
}

describe('F4.4a toptancı sipariş kararı (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.4a onay');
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

  async function warehouse(seller: Seller, name = 'Əsas anbar'): Promise<string> {
    const res = await (await w.seller$(seller)).post('/api/v1/warehouses', { name });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  }

  async function receive(seller: Seller, warehouseId: string, variantId: string, qty: string) {
    const res = await (
      await w.seller$(seller)
    ).post('/api/v1/stock/movements', { warehouseId, variantId, type: 'receipt', qty });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  }

  async function quantityMode(seller: Seller) {
    const res = await (
      await w.seller$(seller)
    ).post('/api/v1/stock-mode/quantity', { confirmUncounted: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async function stockRow(seller: Seller, warehouseId: string, variantId: string) {
    const [row] = await businessRows<StockRow>(
      seller.businessId,
      `select on_hand::text, reserved::text from stock where warehouse_id = $1 and variant_id = $2`,
      [warehouseId, variantId],
    );
    return row;
  }

  /**
   * Bir toptancıdan sipariş: `lines` ürün başına koli miktarı ve fiyatı. `stock` verilirse miktarlı
   * mod açılır ve her ürüne varsayılan depoya o kadar adet (temel birim) girilir.
   */
  async function placeOrder(options: {
    lines: { qty: string; price: string; rule?: { min: string; multiple: string } }[];
    stock?: string[];
    vatIncluded?: boolean;
    who?: Who;
    /** Müfettiş #113 M1: toptancı hiç depo açmaz (`warehouseId` boş). */
    noWarehouse?: boolean;
    /** Miktarlı moda geçmeden ve sepete yazmadan önce ek kurulum (ör. başka depoya stok). */
    beforeMode?: (seller: Seller, products: Published[]) => Promise<void>;
  }): Promise<Placed> {
    const who = options.who ?? (await readyBuyer());
    const [first, ...rest] = options.lines;
    if (first === undefined) throw new Error('satır yok');
    const base = await w.connectedProduct(who, {
      at: NOW,
      price: first.price,
      vatIncluded: options.vatIncluded ?? true,
      ...(first.rule === undefined ? {} : { rule: first.rule }),
    });
    const products = [base.product];
    for (const line of rest) {
      const product = await w.publish(base.seller, line.rule);
      await w.setPrice(base.seller, base.listId, product.caseId, line.price);
      products.push(product);
    }
    const warehouseId = options.noWarehouse === true ? '' : await warehouse(base.seller);
    if (options.stock !== undefined) {
      for (const [index, qty] of options.stock.entries()) {
        const product = products[index];
        if (product !== undefined && qty !== '0') {
          await receive(base.seller, warehouseId, product.variantId, qty);
        }
      }
      await options.beforeMode?.(base.seller, products);
      await quantityMode(base.seller);
    }
    for (const [index, line] of options.lines.entries()) {
      const product = products[index];
      if (product === undefined) continue;
      const res = await w.putItem(who, product.caseId, line.qty);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    const submitted = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const orderId = (submitted.body as SubmitResultView).orders[0]?.id;
    if (orderId === undefined) throw new Error('sipariş oluşmadı');
    const items = await businessRows<{ id: string; packaging_id: string }>(
      base.seller.businessId,
      'select id, packaging_id from order_items where order_id = $1',
      [orderId],
    );
    return {
      who,
      seller: base.seller,
      listId: base.listId,
      warehouseId,
      orderId,
      itemByPackaging: new Map(items.map((item) => [item.packaging_id, item.id])),
      variants: products.map((product) => product.variantId),
      products,
    };
  }

  function itemOf(placed: Placed, index: number): string {
    const id = placed.itemByPackaging.get(placed.products[index]?.caseId ?? '');
    if (id === undefined) throw new Error('satır yok');
    return id;
  }

  async function approve(
    placed: Placed,
    body: object = {},
    key: string = randomUUID(),
    userId = placed.seller.admin.userId,
  ) {
    const res = await (
      await w.as(placed.seller.businessId, userId)
    )
      .post(`/api/v1/orders/${placed.orderId}/approve`, body)
      .set('Idempotency-Key', key);
    return res;
  }

  async function reject(placed: Placed, reason: string) {
    return await (
      await w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/reject`, { reason });
  }

  async function prepare(placed: Placed, userId = placed.seller.admin.userId) {
    return await (
      await w.as(placed.seller.businessId, userId)
    ).post(`/api/v1/orders/${placed.orderId}/prepare`, {});
  }

  async function orderRow(placed: Placed) {
    const [row] = await businessRows<{
      status: string;
      approved_at: Date | null;
      seller_decided_by_user_id: string | null;
      reject_reason: string | null;
      fulfillment_warehouse_id: string | null;
      subtotal: string;
      discount_total: string;
      vat_total: string;
      total: string;
    }>(placed.seller.businessId, 'select * from orders where id = $1', [placed.orderId]);
    return row;
  }

  async function history(placed: Placed) {
    return await businessRows<{
      from_status: string | null;
      to_status: string;
      actor_user_id: string;
    }>(
      placed.seller.businessId,
      `select from_status, to_status, actor_user_id from order_status_history
        where order_id = $1 order by created_at, id`,
      [placed.orderId],
    );
  }

  async function movements(placed: Placed) {
    return await businessRows<{
      type: string;
      variant_id: string;
      warehouse_id: string;
      on_hand_delta: string;
      reserved_delta: string;
    }>(
      placed.seller.businessId,
      `select type, variant_id, warehouse_id, on_hand_delta::text, reserved_delta::text
         from stock_movements where order_id = $1
        order by created_at, (type = 'reserve') desc, type, variant_id`,
      [placed.orderId],
    );
  }

  async function events(placed: Placed, type: string) {
    return await platformRows<{ payload: Record<string, unknown> }>(
      `select payload from outbox_events where type = $1 and aggregate_id = $2
        order by payload->>'userId'`,
      [type, placed.orderId],
    );
  }

  async function settle(placed: Placed, kind: 'release' | 'ship') {
    const stock = app.get(StockService);
    await withTenantTx(
      { businessId: placed.seller.businessId, userId: placed.seller.admin.userId },
      async (tx) => {
        const input = {
          sellerId: placed.seller.businessId,
          orderId: placed.orderId,
          userId: placed.seller.admin.userId,
          now: NOW,
        };
        if (kind === 'release') await stock.releaseTx(tx, input);
        else await stock.shipTx(tx, input);
      },
    );
  }

  it('F4.4a-AC1 tam onay: approved, onay anı, karar veren, depo, qty_approved = istenen, geçmiş, bildirim', async () => {
    const placed = await placeOrder({
      lines: [
        { qty: '3', price: '10' },
        { qty: '2', price: '5' },
      ],
    });
    const res = await approve(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = res.body as OrderDecisionView;
    expect(view).toMatchObject({ id: placed.orderId, status: 'approved', changedItemIds: [] });
    expect(view.total).toBe('40.00');

    const order = await orderRow(placed);
    expect(order?.status).toBe('approved');
    expect(order?.approved_at?.toISOString()).toBe(NOW.toISOString());
    expect(order?.seller_decided_by_user_id).toBe(placed.seller.admin.userId);
    expect(order?.fulfillment_warehouse_id).toBe(placed.warehouseId);
    expect(order?.total).toBe('40.00');
    const items = await businessRows<{ qty_ordered: string; qty_approved: string }>(
      placed.seller.businessId,
      'select qty_ordered::text, qty_approved::text from order_items where order_id = $1',
      [placed.orderId],
    );
    for (const item of items) expect(item.qty_approved).toBe(item.qty_ordered);
    expect(await history(placed)).toEqual([
      { from_status: null, to_status: 'submitted', actor_user_id: placed.who.buyer.admin.userId },
      {
        from_status: 'submitted',
        to_status: 'approved',
        actor_user_id: placed.seller.admin.userId,
      },
    ]);
    // Miktarlı mod değil (S6): rezervasyon yok.
    expect(await movements(placed)).toEqual([]);
    expect((await events(placed, 'order.approved')).map((e) => e.payload)).toEqual([
      {
        orderId: placed.orderId,
        sellerId: placed.seller.businessId,
        buyerId: placed.who.buyer.businessId,
        userId: placed.who.buyer.admin.userId,
        outcome: 'full',
      },
    ]);
  });

  it('F4.4a-AC1 miktarlı modda tam onay varsayılan depodan rezerve eder (koli × 24 adet)', async () => {
    const placed = await placeOrder({
      lines: [{ qty: '3', price: '10' }],
      stock: ['100'],
    });
    const res = await approve(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '100.000',
      reserved: '72.000',
    });
    expect(await movements(placed)).toEqual([
      {
        type: 'reserve',
        variant_id: placed.variants[0],
        warehouse_id: placed.warehouseId,
        on_hand_delta: '0.000',
        reserved_delta: '72.000',
      },
    ]);
  });

  it('F4.4a-AC2 kısmi onay: önceki/yeni kaydı, satır çıkarma, toplamlar sabit beklenen değerle, bildirim partial', async () => {
    // KDV dahil liste %18: A 10 × 10,00; B 5 × 7,35; C 3 × 4,00.
    const placed = await placeOrder({
      lines: [
        { qty: '10', price: '10' },
        { qty: '5', price: '7.35' },
        { qty: '3', price: '4' },
      ],
    });
    const a = itemOf(placed, 0);
    const c = itemOf(placed, 2);
    const res = await approve(placed, {
      lines: [
        {
          itemId: a,
          qtyApproved: '4',
          reason: 'Anbarda az qalıb',
          lotNo: 'L-77',
          expiryDate: '2027-06-30',
        },
        { itemId: c, qtyApproved: '0' },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = res.body as OrderDecisionView;
    expect([...view.changedItemIds].sort()).toEqual([a, c].sort());
    // A 4 × 10 = 40,00 → net 33,90 + KDV 6,10; B 5 × 7,35 = 36,75 → net 31,14 + KDV 5,61; C 0.
    expect(view).toMatchObject({
      subtotal: '65.04',
      vatTotal: '11.71',
      total: '76.75',
      discountTotal: '0.00',
    });
    expect(await orderRow(placed)).toMatchObject({
      subtotal: '65.04',
      vat_total: '11.71',
      total: '76.75',
      discount_total: '0.00',
    });
    const changes = await businessRows<{
      order_item_id: string;
      old_qty: string;
      new_qty: string;
      reason: string | null;
      user_id: string;
    }>(
      placed.who.buyer.businessId,
      `select order_item_id, old_qty::text, new_qty::text, reason, user_id
         from order_item_changes where order_id = $1 order by new_qty desc`,
      [placed.orderId],
    );
    expect(changes).toEqual([
      {
        order_item_id: a,
        old_qty: '10.000',
        new_qty: '4.000',
        reason: 'Anbarda az qalıb',
        user_id: placed.seller.admin.userId,
      },
      {
        order_item_id: c,
        old_qty: '3.000',
        new_qty: '0.000',
        reason: null,
        user_id: placed.seller.admin.userId,
      },
    ]);
    const [lotted] = await businessRows<{
      lot_no: string;
      expiry_date: string;
      unit_price: string;
    }>(
      placed.who.buyer.businessId,
      `select lot_no, expiry_date::text, unit_price::text from order_items where id = $1`,
      [a],
    );
    // T1: birim fiyat değişmez.
    expect(lotted).toEqual({ lot_no: 'L-77', expiry_date: '2027-06-30', unit_price: '10.0000' });
    expect((await events(placed, 'order.approved')).map((e) => e.payload.outcome)).toEqual([
      'partial',
    ]);
  });

  it('F4.4a-AC2 K1 = A: en az sipariş miktarının altına inen onay geçer (yalnız kat denetlenir)', async () => {
    // Koli en az 2, kat 1: 5 → 1 (en azın altında) onaylanır.
    const placed = await placeOrder({ lines: [{ qty: '5', price: '10' }] });
    const res = await approve(placed, { lines: [{ itemId: itemOf(placed, 0), qtyApproved: '1' }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as OrderDecisionView).total).toBe('10.00');
  });

  it('F4.4a-AC2 KDV hariç listede kısmi onay toplamları', async () => {
    // KDV hariç %18: 7 × 3,33 = 23,31 → 3'e düşer: 9,99 + KDV 1,80 = 11,79.
    const placed = await placeOrder({ lines: [{ qty: '7', price: '3.33' }], vatIncluded: false });
    const res = await approve(placed, { lines: [{ itemId: itemOf(placed, 0), qtyApproved: '3' }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ subtotal: '9.99', vatTotal: '1.80', total: '11.79' });
  });

  it('F4.4a-AC3 gerekçeli red: rejected, gerekçe, karar veren, geçmiş, bildirim; toplamlar aynı', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    const before = await orderRow(placed);
    const res = await reject(placed, '  Bu məhsul artıq satılmır  ');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'rejected', total: before?.total });
    expect(await orderRow(placed)).toMatchObject({
      status: 'rejected',
      reject_reason: 'Bu məhsul artıq satılmır',
      seller_decided_by_user_id: placed.seller.admin.userId,
      approved_at: null,
      total: before?.total,
    });
    expect((await history(placed)).at(-1)).toMatchObject({
      from_status: 'submitted',
      to_status: 'rejected',
    });
    const sent = await events(placed, 'order.rejected');
    expect(sent.map((e) => e.payload.userId)).toEqual([placed.who.buyer.admin.userId]);
    expect(JSON.stringify(sent)).not.toContain('satılmır');
  });

  it('F4.4a-AC3 boş veya 500 karakterden uzun gerekçe 422; sipariş değişmez', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    expect((await reject(placed, '   ')).status).toBe(422);
    expect((await reject(placed, 'x'.repeat(501))).status).toBe(422);
    expect((await orderRow(placed))?.status).toBe('submitted');
  });

  it('F4.4a-AC4 artırma, olmayan satır, hepsi 0 ve kata uymayan miktar reddedilir; hiçbir şey yazılmaz', async () => {
    const placed = await placeOrder({
      lines: [
        { qty: '4', price: '10', rule: { min: '2', multiple: '2' } },
        { qty: '2', price: '5' },
      ],
    });
    const a = itemOf(placed, 0);
    const b = itemOf(placed, 1);
    const increase = await approve(placed, { lines: [{ itemId: a, qtyApproved: '6' }] });
    expect(increase.status).toBe(422);
    expect(increase.body).toMatchObject({ code: 'ORDER_QTY_INCREASE_NOT_ALLOWED' });

    const unknown = await approve(placed, { lines: [{ itemId: randomUUID(), qtyApproved: '1' }] });
    expect(unknown.status).toBe(422);
    expect(unknown.body).toMatchObject({ code: 'VALIDATION_FAILED' });

    const empty = await approve(placed, {
      lines: [
        { itemId: a, qtyApproved: '0' },
        { itemId: b, qtyApproved: '0' },
      ],
    });
    expect(empty.status).toBe(422);
    expect(empty.body).toMatchObject({ code: 'ORDER_EMPTY_USE_REJECT' });

    const notMultiple = await approve(placed, { lines: [{ itemId: a, qtyApproved: '3' }] });
    expect(notMultiple.status).toBe(422);
    expect(notMultiple.body).toMatchObject({ code: 'QTY_NOT_MULTIPLE' });

    const duplicate = await approve(placed, {
      lines: [
        { itemId: a, qtyApproved: '2' },
        { itemId: a, qtyApproved: '2' },
      ],
    });
    expect(duplicate.status).toBe(422);

    expect((await orderRow(placed))?.status).toBe('submitted');
    const touched = await businessRows<{ n: number }>(
      placed.seller.businessId,
      `select (select count(*) from order_item_changes where order_id = $1)::int
            + (select count(*) from order_items where order_id = $1 and qty_approved is not null)::int as n`,
      [placed.orderId],
    );
    expect(touched[0]?.n).toBe(0);

    const valid = await approve(placed, { lines: [{ itemId: a, qtyApproved: '2' }] });
    expect(valid.status, JSON.stringify(valid.body)).toBe(200);
  });

  it('F4.4a-AC5 onaylı sipariş hazırlanıyor olur; depo sorumlusu yalnız kendi deposunun siparişi', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    const otherWarehouse = await warehouse(placed.seller, 'İkinci anbar');
    const own = await addMember(placed.seller.businessId, 'seller_warehouse');
    const foreign = await addMember(placed.seller.businessId, 'seller_warehouse');
    await platformRows('update memberships set warehouse_id = $1 where id = $2', [
      placed.warehouseId,
      own.membershipId,
    ]);
    await platformRows('update memberships set warehouse_id = $1 where id = $2', [
      otherWarehouse,
      foreign.membershipId,
    ]);
    expect((await approve(placed)).status).toBe(200);

    const denied = await prepare(placed, foreign.userId);
    expect(denied.status).toBe(404);
    const res = await prepare(placed, own.userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'preparing' });
    expect((await history(placed)).at(-1)).toEqual({
      from_status: 'approved',
      to_status: 'preparing',
      actor_user_id: own.userId,
    });
    // Depo sorumlusu onaylayamaz (izin yok).
    const other = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    const noPermission = await approve(other, {}, randomUUID(), own.userId);
    expect([403, 404]).toContain(noPermission.status);
  });

  it('F4.4a-STK2 stok yetmezse 409 STOCK_INSUFFICIENT satır başına kullanılabilir miktarla; hiçbir şey yazılmaz', async () => {
    // 2 koli = 48 adet; depoda 40 adet → satılabilir 1,666 koli.
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['40'] });
    const res = await approve(placed);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: 'STOCK_INSUFFICIENT',
      details: { lines: [{ itemId: itemOf(placed, 0), availableQty: '1.666' }] },
    });
    expect((await orderRow(placed))?.status).toBe('submitted');
    expect(await movements(placed)).toEqual([]);
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '40.000',
      reserved: '0.000',
    });
    // Miktar düşürülünce (1 koli = 24 adet) onay geçer.
    const lower = await approve(placed, {
      lines: [{ itemId: itemOf(placed, 0), qtyApproved: '1' }],
    });
    expect(lower.status, JSON.stringify(lower.body)).toBe(200);
  });

  it('F4.4a-STK2 S3 = A: başka depodaki stok sayılmaz; sayılmamış varyant 0', async () => {
    let second = '';
    const placed = await placeOrder({
      lines: [
        { qty: '2', price: '10' },
        { qty: '2', price: '10' },
      ],
      stock: ['48', '0'],
      // İkinci ürünün stoğu yalnız yan depoda: perakendeci toplamı görür (F3 V6), onay görmez.
      beforeMode: async (seller, products) => {
        second = await warehouse(seller, 'Yan anbar');
        await receive(seller, second, products[1]?.variantId ?? '', '500');
      },
    });
    const res = await approve(placed);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      details: { lines: [{ itemId: itemOf(placed, 1), availableQty: '0' }] },
    });
    expect(await stockRow(placed.seller, second, placed.variants[1] ?? '')).toEqual({
      on_hand: '500.000',
      reserved: '0.000',
    });
  });

  it('F4.4a-STK3 sevk: on_hand ve reserved aynı miktarda düşer, siparişin hareketlerinden', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['100'] });
    expect((await approve(placed)).status).toBe(200);
    // F5.1a R58 (kullanıcı onaylı F5 spes): `ship` artık `approved`'da değil; F5.5 (Müfettiş #122)
    // `preparing`'de yalnız dış kargo yoldayken. Kargocu atanmış (`ready_to_ship`) siparişte sevk
    // kuralı (miktar, kaynak) aynı.
    expect((await prepare(placed)).status).toBe(200);
    const assigned = await (
      await w.as(placed.seller.businessId, placed.seller.admin.userId)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, {
      provider: 'own_courier',
      courierMembershipId: placed.seller.admin.membershipId,
    });
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(201);
    await settle(placed, 'ship');
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '52.000',
      reserved: '0.000',
    });
    expect(
      (await movements(placed)).map((m) => [m.type, m.on_hand_delta, m.reserved_delta]),
    ).toEqual([
      ['reserve', '0.000', '48.000'],
      ['ship', '-48.000', '-48.000'],
    ]);
    // İkinci çağrı no-op (rezervasyon kalmadı).
    await settle(placed, 'ship');
    expect(await movements(placed)).toHaveLength(2);
  });

  it('F4.4a-STK4 geri bırakma rezervasyonu iade eder; ikinci çağrı no-op', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['100'] });
    expect((await approve(placed)).status).toBe(200);
    await settle(placed, 'release');
    await settle(placed, 'release');
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '100.000',
      reserved: '0.000',
    });
    expect((await movements(placed)).map((m) => [m.type, m.reserved_delta])).toEqual([
      ['reserve', '48.000'],
      ['release', '-48.000'],
    ]);
  });

  it('F4.4a-AC1 M1 depo açmamış toptancı (miktarsız mod) onaylar: depo boş; hazırlık çalışır', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], noWarehouse: true });
    const res = await approve(placed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [row] = await businessRows<{ status: string; fulfillment_warehouse_id: string | null }>(
      placed.seller.businessId,
      'select status, fulfillment_warehouse_id from orders where id = $1',
      [placed.orderId],
    );
    expect(row).toEqual({ status: 'approved', fulfillment_warehouse_id: null });
    expect(await movements(placed)).toHaveLength(0);
    expect((await prepare(placed)).status).toBe(200);
  });

  it('F3.11a-V4 sayılan miktar rezerveden az olamaz (409 STOCK_INSUFFICIENT); stok değişmez (F4.4a: gerçek rezervasyonla)', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['100'] });
    expect((await approve(placed)).status).toBe(200);
    const variantId = placed.variants[0] ?? '';
    const count = async (qty: string) =>
      await (
        await w.seller$(placed.seller)
      ).post('/api/v1/stock/movements', {
        warehouseId: placed.warehouseId,
        variantId,
        type: 'adjustment',
        qty,
      });
    const low = await count('47');
    expect(low.status).toBe(409);
    expect((low.body as { code: string }).code).toBe('STOCK_INSUFFICIENT');
    expect(await stockRow(placed.seller, placed.warehouseId, variantId)).toEqual({
      on_hand: '100.000',
      reserved: '48.000',
    });
    const ok = await count('48');
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(await stockRow(placed.seller, placed.warehouseId, variantId)).toEqual({
      on_hand: '48.000',
      reserved: '48.000',
    });
  });

  it('F4.4a-S6 miktarlı moddan çıkış serbest; açık rezervasyon kalır ve geri bırakılır; yeni onay rezerve etmez', async () => {
    const who = await readyBuyer();
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['100'], who });
    expect((await approve(placed)).status).toBe(200);
    const off = await (
      await w.seller$(placed.seller)
    ).patch('/api/v1/business/seller-profile', { stockMode: 'availability' });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '100.000',
      reserved: '48.000',
    });

    // Aynı toptancıdan yeni sipariş: mod miktarlı değil, rezervasyon yok.
    const put = await w.putItem(who, placed.products[0]?.caseId ?? '', '3');
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const sent = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    const nextId = (sent.body as SubmitResultView).orders[0]?.id ?? '';
    const next = await (
      await w.seller$(placed.seller)
    )
      .post(`/api/v1/orders/${nextId}/approve`, {})
      .set('Idempotency-Key', randomUUID());
    expect(next.status, JSON.stringify(next.body)).toBe(200);
    expect(await movements({ ...placed, orderId: nextId })).toEqual([]);

    await settle(placed, 'release');
    expect(await stockRow(placed.seller, placed.warehouseId, placed.variants[0] ?? '')).toEqual({
      on_hand: '100.000',
      reserved: '0.000',
    });
  });

  it('F4.4a-STATE ikinci onay, onaydan sonra red ve submitted siparişte hazırlık 409', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    const early = await prepare(placed);
    expect(early.status).toBe(409);
    expect(early.body).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    expect((await approve(placed)).status).toBe(200);
    const again = await approve(placed);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    expect((await reject(placed, 'gec')).status).toBe(409);

    const rejected = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    expect((await reject(rejected, 'yox')).status).toBe(200);
    expect((await approve(rejected)).status).toBe(409);
    expect((await prepare(rejected)).status).toBe(409);
  });

  it('F4.4a-IDEM anahtarsız onay 422; aynı anahtarla tekrar aynı yanıt, ikinci rezervasyon yok', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], stock: ['100'] });
    const noKey = await (
      await w.seller$(placed.seller)
    )
      .post(`/api/v1/orders/${placed.orderId}/approve`, {})
      .unset('Idempotency-Key');
    expect(noKey.status).toBe(422);
    const key = randomUUID();
    const first = await approve(placed, {}, key);
    const second = await approve(placed, {}, key);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await movements(placed)).toHaveLength(1);
  });

  it('F4.4a-RO US-055 AC4: salt-okunur abonelik onaylayamaz; red yapabilir', async () => {
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }] });
    await platformRows(`update subscriptions set status = 'read_only' where business_id = $1`, [
      placed.seller.businessId,
    ]);
    const res = await approve(placed);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: 'SUBSCRIPTION_READ_ONLY' });
    expect((await orderRow(placed))?.status).toBe('submitted');
    expect((await reject(placed, 'Abunə bitib')).status).toBe(200);
  });

  it('F4.4a-NOTIFY alıcılar: gönderen + şube onaylayıcıları (başka şubenin admini ve çıkarılmış üye yok)', async () => {
    const who = await readyBuyer();
    const branchAdmin = await w.branchMember(who, 'buyer_branch_admin');
    const otherBranch = await w.newBranch(who.buyer);
    await w.branchMember(who, 'buyer_branch_admin', otherBranch);
    const removed = await w.branchMember(who, 'buyer_branch_admin');
    await platformRows(`update memberships set status = 'removed' where id = $1`, [
      removed.membershipId,
    ]);
    const placed = await placeOrder({ lines: [{ qty: '2', price: '10' }], who });
    expect((await approve(placed)).status).toBe(200);
    const recipients = (await events(placed, 'order.approved')).map((e) => e.payload.userId);
    expect(recipients.sort()).toEqual([who.buyer.admin.userId, branchAdmin.userId].sort());
  });

  it('F4.4a-PERF NFR-13: 100 satırlı onay süresi (yalnız rapor)', async () => {
    const lines = Array.from({ length: 100 }, () => ({ qty: '2', price: '10' }));
    const placed = await placeOrder({ lines, stock: Array.from({ length: 100 }, () => '100') });
    const started = performance.now();
    const res = await approve(placed);
    const elapsed = performance.now() - started;
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await movements(placed)).toHaveLength(100);
    // CI süresi kararsız: eşik yalnız raporlanır (faz spesifikasyonu R54).
    process.stdout.write(`F4.4a-PERF onay (100 satır, miktarlı): ${elapsed.toFixed(0)} ms\n`);
  }, 300_000);
});
