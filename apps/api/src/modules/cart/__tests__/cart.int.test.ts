// F4.1a şube sepeti (US-040 AC1–AC4, US-037 AC1, US-038 AC2; kullanıcı kararları S1 = B, S2 = A,
// S4 = A, S5 = A, S7 = A; Mimar varsayımları V1–V5, V12). Gerçek PostgreSQL; uygulama bağlantısı
// RLS'e tabi app_user. Kiracı izolasyonu cart.isolation dosyasında.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CartGroupView, CartLineView, CartView } from '@b2b/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { SettingsService } from '../../settings';
import {
  activeConnection,
  businessRows,
  CartWorld,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
  type Who,
} from './cart-fixtures';

const NOW = new Date('2026-12-04T08:00:00Z');
const HOUR = 60 * 60 * 1000;

function onlyGroup(cart: CartView): CartGroupView {
  expect(cart.groups).toHaveLength(1);
  const group = cart.groups[0];
  if (group === undefined) throw new Error('grup yok');
  return group;
}

function onlyLine(cart: CartView): CartLineView {
  const group = onlyGroup(cart);
  expect(group.items).toHaveLength(1);
  const line = group.items[0];
  if (line === undefined) throw new Error('satır yok');
  return line;
}

describe('F4.1a şube sepeti (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;
  const clock = new FixedClock(NOW);

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.1a sepet');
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
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function put(who: Who, packagingId: string, qty: string, userId?: string) {
    const res = await w.putItem(who, packagingId, qty, userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as CartView;
  }

  async function cart(who: Who, userId?: string): Promise<CartView> {
    const res = await w.getCart(who, userId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as CartView;
  }

  it('F4.1a-AC1 aynı şubenin iki kullanıcısı aynı sepeti görür; her kalemde ekleyen kişi', async () => {
    const who = await w.buyerWithBranch();
    const { seller, listId, product } = await w.connectedProduct(who, { at: NOW });
    await w.setPrice(seller, listId, product.palletId, '500');
    const staff = await w.branchMember(who, 'buyer_branch_staff');
    const purchaser = await w.branchMember(who, 'buyer_purchaser');

    await put(who, product.caseId, '2', staff.userId);
    await put(who, product.palletId, '1', purchaser.userId);
    // İkinci kullanıcı aynı satırın miktarını değiştirir; ekleyen kişi ilk ekleyen kalır.
    await put(who, product.caseId, '3', purchaser.userId);

    const seenByStaff = await cart(who, staff.userId);
    const seenByAdmin = await cart(who);
    expect(seenByAdmin).toEqual(seenByStaff);
    const lines = onlyGroup(seenByStaff).items;
    expect(lines.map((line) => [line.packagingId, line.qty, line.addedBy.userId])).toEqual([
      [product.caseId, '3', staff.userId],
      [product.palletId, '1', purchaser.userId],
    ]);
    expect(lines[0]?.addedBy.name).not.toBe('');
    // F4.2a: şubenin varsayılan onay kuralı `every_order` → sepet onaya düşer.
    expect(seenByStaff).toMatchObject({
      branchId: who.branchId,
      status: 'open',
      approvalRequired: true,
      submittedBy: null,
      returnNote: null,
    });
  });

  it('F4.1a-AC2 toptancıya göre gruplu; ara toplam, KDV, en az tutar (KDV dahil, eşitlik geçer) ve kredi limiti uyarısı', async () => {
    const who = await w.buyerWithBranch();
    // KDV dahil liste: 2 koli × 10 = 20,00 brüt.
    const a = await w.connectedProduct(who, { at: NOW, price: '10' });
    // KDV hariç liste (%18): 2 koli × 12,5 = 25,00 net + 4,50 KDV = 29,50.
    const b = await w.connectedProduct(who, { at: NOW, price: '12.5', vatIncluded: false });
    await businessRows(
      a.seller.businessId,
      'update seller_profiles set min_order_amount = 20 where business_id = $1',
      [a.seller.businessId],
    );
    await businessRows(
      b.seller.businessId,
      'update seller_profiles set min_order_amount = 29.51 where business_id = $1',
      [b.seller.businessId],
    );
    await businessRows(
      a.seller.businessId,
      'update connections set credit_limit = 20 where id = $1',
      [a.connectionId],
    );
    await businessRows(
      b.seller.businessId,
      'update connections set credit_limit = 29.49 where id = $1',
      [b.connectionId],
    );

    await put(who, a.product.caseId, '2');
    const result = await put(who, b.product.caseId, '2');
    expect(result.groups).toHaveLength(2);
    const byId = new Map(result.groups.map((group) => [group.sellerId, group]));
    expect(byId.get(a.seller.businessId)).toMatchObject({
      connectionActive: true,
      currency: 'AZN',
      subtotal: { amount: '16.95', currency: 'AZN' },
      vatTotal: { amount: '3.05', currency: 'AZN' },
      total: { amount: '20.00', currency: 'AZN' },
      minOrderAmount: { amount: '20.00', currency: 'AZN' },
      belowMinimum: false,
      creditLimit: { amount: '20.00', currency: 'AZN' },
      creditLimitWarning: false,
    });
    expect(byId.get(b.seller.businessId)).toMatchObject({
      subtotal: { amount: '25.00', currency: 'AZN' },
      vatTotal: { amount: '4.50', currency: 'AZN' },
      total: { amount: '29.50', currency: 'AZN' },
      belowMinimum: true,
      creditLimitWarning: true,
    });
    expect(byId.get(b.seller.businessId)?.items[0]?.lineTotal).toEqual({
      amount: '25.00',
      currency: 'AZN',
    });
  });

  it('F4.1a-AC3 geçersiz miktar en yakın kata yuvarlanır (eşitlikte yukarı, en az miktarın altına inmez) ve işaretlenir', async () => {
    const who = await w.buyerWithBranch();
    const { product } = await w.connectedProduct(who, {
      at: NOW,
      rule: { min: '6', multiple: '6' },
    });

    const rounded = onlyLine(await put(who, product.caseId, '8'));
    expect(rounded).toMatchObject({ qty: '6', qtyRounded: true, requestedQty: '8' });
    expect(onlyLine(await put(who, product.caseId, '9'))).toMatchObject({
      qty: '12',
      qtyRounded: true,
    });
    expect(onlyLine(await put(who, product.caseId, '2'))).toMatchObject({
      qty: '6',
      qtyRounded: true,
    });
    expect(onlyLine(await put(who, product.caseId, '18'))).toMatchObject({
      qty: '18',
      qtyRounded: false,
      requestedQty: '18',
    });
    // İşaret yalnız yazılan istekte; okumada yok.
    expect(onlyLine(await cart(who))).toMatchObject({
      qty: '18',
      qtyRounded: false,
      requestedQty: null,
    });
  });

  it('F4.1a-AC4 fiyat değişince sepet yeni fiyatla döner, değişen satır eski fiyatla işaretli; miktar değişince işaret söner', async () => {
    const who = await w.buyerWithBranch();
    const { seller, listId, product } = await w.connectedProduct(who, { at: NOW, price: '10' });
    await put(who, product.caseId, '2');
    expect(onlyLine(await cart(who))).toMatchObject({
      priceChanged: false,
      previousUnitPrice: null,
    });

    clock.set(new Date(NOW.getTime() + HOUR));
    await w.setPrice(seller, listId, product.caseId, '12');
    clock.set(new Date(NOW.getTime() + 2 * HOUR));
    const changed = onlyLine(await cart(who));
    expect(changed).toMatchObject({
      priceChanged: true,
      previousUnitPrice: { amount: '10.0000', currency: 'AZN' },
      price: { finalUnitPrice: { amount: '12.0000', currency: 'AZN' } },
      lineTotal: { amount: '24.00', currency: 'AZN' },
    });

    expect(onlyLine(await put(who, product.caseId, '3'))).toMatchObject({
      priceChanged: false,
      previousUnitPrice: null,
    });
  });

  it('F4.1a-AC5 kademe miktarına ulaşınca birim fiyat kendiliğinden düşer (US-037 AC1)', async () => {
    const who = await w.buyerWithBranch();
    const { seller, product } = await w.connectedProduct(who, { at: NOW, price: '10' });
    const tiers = await (
      await w.seller$(seller)
    ).put('/api/v1/tier-prices', {
      packagingId: product.caseId,
      tiers: [{ minQty: '10', discountPercent: '5' }],
    });
    expect(tiers.status, JSON.stringify(tiers.body)).toBe(200);

    expect(onlyLine(await put(who, product.caseId, '9'))).toMatchObject({
      tierApplied: false,
      price: { finalUnitPrice: { amount: '10.0000' } },
    });
    expect(onlyLine(await put(who, product.caseId, '10'))).toMatchObject({
      tierApplied: true,
      price: { tierDiscountPercent: '5.00', finalUnitPrice: { amount: '9.5000' } },
      lineTotal: { amount: '95.00' },
    });
  });

  it('F4.1a-AC6 qty = 0 kalemi siler; aynı ambalaj ikinci kez eklenince satır güncellenir', async () => {
    const who = await w.buyerWithBranch();
    const { product } = await w.connectedProduct(who, { at: NOW });
    await put(who, product.caseId, '2');
    const updated = await put(who, product.caseId, '4');
    expect(onlyLine(updated).qty).toBe('4');
    const [count] = await businessRows<{ total: string }>(
      who.buyer.businessId,
      'select count(*)::text as total from cart_items where buyer_id = $1',
      [who.buyer.businessId],
    );
    expect(count?.total).toBe('1');
    expect((await put(who, product.caseId, '0')).groups).toEqual([]);
    // Olmayan satırı silmek de 200.
    expect((await put(who, product.caseId, '0')).groups).toEqual([]);
  });

  it('F4.1a-AC7 stokta yok varyant eklenemez; miktarlı stokta fazla miktar uyarıyla eklenir (S2 = A)', async () => {
    const who = await w.buyerWithBranch();
    const flagged = await w.connectedProduct(who, { at: NOW });
    const flag = await (
      await w.seller$(flagged.seller)
    ).put(`/api/v1/variants/${flagged.product.variantId}/availability`, { isAvailable: false });
    expect(flag.status, JSON.stringify(flag.body)).toBe(200);
    const blocked = await w.putItem(who, flagged.product.caseId, '2');
    expect(blocked.status).toBe(422);
    expect(blocked.body).toMatchObject({ code: 'VARIANT_UNAVAILABLE' });

    const counted = await newSeller(w.region);
    const listId = await w.newList(counted);
    const product = await w.publish(counted);
    await w.setPrice(counted, listId, product.caseId, '10');
    const api = await w.seller$(counted);
    const warehouse = await api.post('/api/v1/warehouses', { name: 'Əsas' });
    expect(warehouse.status, JSON.stringify(warehouse.body)).toBe(201);
    const moved = await api.post('/api/v1/stock/movements', {
      warehouseId: (warehouse.body as { id: string }).id,
      variantId: product.variantId,
      type: 'receipt',
      qty: '72',
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(201);
    expect((await api.post('/api/v1/stock-mode/quantity', { confirmUncounted: true })).status).toBe(
      200,
    );
    await activeConnection(counted, who.buyer, NOW);

    expect(onlyLine(await put(who, product.caseId, '3')).stockWarning).toBeNull();
    expect(onlyLine(await put(who, product.caseId, '5'))).toMatchObject({
      status: 'ok',
      stockWarning: { availableQty: '3' },
    });
  });

  it('F4.1a-AC8 fiyatı 0 (S1 = B) veya fiyatı olmayan ambalaj eklenemez; ürün listesinde fiyat yok', async () => {
    const who = await w.buyerWithBranch();
    const zero = await w.connectedProduct(who, { at: NOW, price: '0' });
    const rejected = await w.putItem(who, zero.product.caseId, '2');
    expect(rejected.status).toBe(422);
    expect(rejected.body).toMatchObject({ code: 'PRICE_NOT_AVAILABLE' });
    const noPrice = await w.putItem(who, zero.product.palletId, '1');
    expect(noPrice.status).toBe(422);
    expect(noPrice.body).toMatchObject({ code: 'PRICE_NOT_AVAILABLE' });

    const listed = await (
      await w.as(who.buyer.businessId, who.buyer.admin.userId)
    ).get(`/api/v1/browse/products?branchId=${who.branchId}&sellerId=${zero.seller.businessId}`);
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    expect((listed.body as { items: { price: unknown }[] }).items[0]?.price).toMatchObject({
      source: 'none',
      finalUnitPrice: null,
    });
  });

  it('F4.1a-AC9 pasif şubenin sepetine yazılamaz (409), okunabilir; onay bekleyen sepet düzenlenemez', async () => {
    const who = await w.buyerWithBranch();
    const { product } = await w.connectedProduct(who, { at: NOW });
    await put(who, product.caseId, '2');
    await businessRows(
      who.buyer.businessId,
      "update branches set status = 'inactive' where id = $1",
      [who.branchId],
    );
    const res = await w.putItem(who, product.caseId, '3');
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'BRANCH_INACTIVE' });
    expect(onlyLine(await cart(who)).qty).toBe('2');

    const other = await w.buyerWithBranch();
    const second = await w.connectedProduct(other, { at: NOW });
    await put(other, second.product.caseId, '2');
    await businessRows(
      other.buyer.businessId,
      "update carts set status = 'pending_approval' where branch_id = $1",
      [other.branchId],
    );
    // F4.2a K2: onay bekleyen sepete onay yetkisi olmayan yazamaz; onaylayıcı (admin) yazar.
    const purchaser = await w.branchMember(other, 'buyer_purchaser');
    const closed = await w.putItem(other, second.product.caseId, '3', purchaser.userId);
    expect(closed.status).toBe(409);
    expect(closed.body).toMatchObject({ code: 'CART_NOT_OPEN' });
    expect((await w.putItem(other, second.product.caseId, '3')).status).toBe(200);
  });

  it('F4.1a-V5 görünmez olan ürün sepette "artık alınamaz"; satış birimi olmayan ambalaj 404; satır sınırı 422', async () => {
    const who = await w.buyerWithBranch();
    const { seller, product } = await w.connectedProduct(who, { at: NOW });
    expect((await w.putItem(who, product.unitId, '1')).status).toBe(404);
    await put(who, product.caseId, '2');
    const archived = await (
      await w.seller$(seller)
    ).patch(`/api/v1/products/${product.productId}`, { status: 'archived' });
    expect(archived.status, JSON.stringify(archived.body)).toBe(200);
    const group = onlyGroup(await cart(who));
    expect(group.items[0]).toMatchObject({
      status: 'unavailable',
      productId: null,
      lineTotal: null,
      price: { source: 'none' },
    });
    expect(group.items[0]?.name).not.toBe('');
    expect(group.total).toEqual({ amount: '0.00', currency: 'AZN' });
    expect((await w.putItem(who, product.caseId, '3')).status).toBe(404);

    const limited = await w.buyerWithBranch();
    const first = await w.connectedProduct(limited, { at: NOW });
    const second = await w.publish(first.seller);
    await w.setPrice(first.seller, first.listId, second.caseId, '1');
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
      await put(limited, first.product.caseId, '2');
      // Var olan satırın güncellenmesi sınırdan etkilenmez; yeni satır 422.
      await put(limited, first.product.caseId, '3');
      const over = await w.putItem(limited, second.caseId, '2');
      expect(over.status).toBe(422);
      expect(over.body).toMatchObject({ code: 'CART_ITEM_LIMIT' });
    } finally {
      spy.mockRestore();
    }
  });

  it('F4.1a-S7 perakendeci İşletme Admini her şubede sepeti kullanır; şube kapsamlı üye yalnız kendi şubesi', async () => {
    const who = await w.buyerWithBranch();
    const secondBranch = await w.newBranch(who.buyer);
    const { product } = await w.connectedProduct(who, { at: NOW });
    const ok = await w.putItem(who, product.caseId, '2', who.buyer.admin.userId, secondBranch);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((ok.body as CartView).branchId).toBe(secondBranch);

    const staff = await w.branchMember(who, 'buyer_branch_staff');
    expect((await w.getCart(who, staff.userId)).status).toBe(200);
    expect((await w.getCart(who, staff.userId, secondBranch)).status).toBe(404);
    expect((await w.putItem(who, product.caseId, '2', staff.userId, secondBranch)).status).toBe(
      404,
    );

    const [perms] = await platformRows<{ codes: string[] }>(
      `select array_agg(rp.permission_code || ':' || rp.scope order by rp.permission_code) as codes
         from role_permissions rp join roles r on r.id = rp.role_id
        where r.business_id = $1 and r.is_business_admin
          and rp.permission_code in ('cart.edit', 'cart.submit', 'cart.approve',
                                     'orders.cancel_own', 'orders.confirm_delivery')`,
      [who.buyer.businessId],
    );
    expect(perms?.codes).toEqual([
      'cart.approve:all',
      'cart.edit:all',
      'cart.submit:all',
      'orders.cancel_own:all',
      'orders.confirm_delivery:all',
    ]);
  });

  it('F4.1a-ARC arşivlenen perakendecinin sepeti silinir; kalıcı silme sepetli perakendeciyi siler', async () => {
    const who = await w.buyerWithBranch();
    const { product } = await w.connectedProduct(who, { at: NOW });
    await put(who, product.caseId, '2');
    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      who.buyer.businessId,
    ]);
    const left = await platformRows<{ carts: string; items: string }>(
      `select (select count(*) from carts where buyer_id = $1)::text as carts,
              (select count(*) from cart_items where buyer_id = $1)::text as items`,
      [who.buyer.businessId],
    );
    expect(left[0]).toEqual({ carts: '0', items: '0' });

    // Geçmişi olmayan (bağlantısız) perakendecinin sepet satırı: kalıcı silme FK'ya takılmaz.
    const lone = await w.buyerWithBranch();
    const seller = await newSeller(w.region);
    const loneProduct = await w.publish(seller);
    const cartId = randomUUID();
    await businessRows(
      lone.buyer.businessId,
      `insert into carts (id, buyer_id, branch_id, status, created_at, updated_at)
       values ($1, $2, $3, 'open', now(), now())`,
      [cartId, lone.buyer.businessId, lone.branchId],
    );
    await businessRows(
      lone.buyer.businessId,
      `insert into cart_items (id, cart_id, buyer_id, seller_id, packaging_id, qty, added_by_user_id,
                               created_at, updated_at)
       values ($1, $2, $3, $4, $5, 2, $6, now(), now())`,
      [
        randomUUID(),
        cartId,
        lone.buyer.businessId,
        seller.businessId,
        loneProduct.caseId,
        lone.buyer.admin.userId,
      ],
    );
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.is_platform', 'true', true)");
      await client.query("select set_config('app.user_id', $1, true)", [seller.admin.userId]);
      const purged = await client.query<{ purged: boolean }>('select * from business_purge($1)', [
        lone.buyer.businessId,
      ]);
      expect(purged.rows[0]?.purged).toBe(true);
      await client.query('commit');
    } finally {
      await client.end();
    }
    const gone = await platformRows<{ total: string }>(
      'select count(*)::text as total from carts where id = $1',
      [cartId],
    );
    expect(gone[0]?.total).toBe('0');
  });

  // #106 Müfettiş notu (F4.1b'de eklendi): miktarlı stokta satılabilir 0 ise ekleme reddi.
  it('F4.1a-AC7b miktarlı stokta satılabilir stok 0 olan varyant eklenemez (422 VARIANT_UNAVAILABLE)', async () => {
    const who = await w.buyerWithBranch();
    const counted = await newSeller(w.region);
    const listId = await w.newList(counted);
    const product = await w.publish(counted);
    await w.setPrice(counted, listId, product.caseId, '10');
    const api = await w.seller$(counted);
    const warehouse = await api.post('/api/v1/warehouses', { name: 'Əsas' });
    expect(warehouse.status, JSON.stringify(warehouse.body)).toBe(201);
    expect((await api.post('/api/v1/stock-mode/quantity', { confirmUncounted: true })).status).toBe(
      200,
    );
    await activeConnection(counted, who.buyer, NOW);

    const blocked = await w.putItem(who, product.caseId, '1');
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(422);
    expect(blocked.body).toMatchObject({ code: 'VARIANT_UNAVAILABLE' });
    expect((await cart(who)).groups).toEqual([]);
  });

  // #106 Müfettiş notu (F4.1b'de eklendi): sepet satırı kilidi eşzamanlı yeni satırları sıraya sokar.
  it('F4.1a-LIM eşzamanlı iki yeni satır sınırı aşamaz: biri 200, diğeri 422 CART_ITEM_LIMIT', async () => {
    const who = await w.buyerWithBranch();
    const first = await w.connectedProduct(who, { at: NOW });
    const second = await w.publish(first.seller);
    await w.setPrice(first.seller, first.listId, second.caseId, '1');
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
      const results = await Promise.all([
        w.putItem(who, first.product.caseId, '2'),
        w.putItem(who, second.caseId, '2'),
      ]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 422]);
      expect(results.find((res) => res.status === 422)?.body).toMatchObject({
        code: 'CART_ITEM_LIMIT',
      });
      expect(onlyGroup(await cart(who)).items).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('F4.1a-DEF DEFINER fonksiyonları: search_path, kolon listesi, app_user yetkisi', async () => {
    const rows = await platformRows<{ proname: string; definer: boolean; config: string[] }>(
      `select proname, prosecdef as definer, proconfig as config from pg_proc
        where proname in ('buyer_cart_packagings', 'buyer_cart_sellers', 'businesses_archived_clear_carts')
        order by proname`,
    );
    expect(rows.map((row) => [row.proname, row.definer, row.config])).toEqual([
      ['businesses_archived_clear_carts', true, ['search_path=pg_catalog, public, pg_temp']],
      ['buyer_cart_packagings', true, ['search_path=pg_catalog, public, pg_temp']],
      ['buyer_cart_sellers', true, ['search_path=pg_catalog, public, pg_temp']],
    ]);
    const [grants] = await platformRows<Record<string, boolean>>(
      `select has_function_privilege('app_user', 'buyer_cart_packagings(uuid[])', 'EXECUTE') as packagings,
              has_function_privilege('app_user', 'buyer_cart_sellers(uuid[])', 'EXECUTE') as sellers,
              has_function_privilege('public', 'buyer_cart_packagings(uuid[])', 'EXECUTE') as public_packagings`,
    );
    expect(grants).toEqual({ packagings: true, sellers: true, public_packagings: false });
  });
});
