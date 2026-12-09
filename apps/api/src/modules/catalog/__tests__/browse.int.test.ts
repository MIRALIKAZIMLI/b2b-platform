// F3.12a perakendecinin ürün listesi (US-032 AC1, AC2, AC4; kart F3.12a; kullanıcı kararları
// S1 = A, S2 = A; Müfettiş 26 N5; V7, V9). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi
// app_user. Saat sabit: Asia/Baku 2026-11-10 12:00 (08:00Z). Paylaşılan veritabanında her test
// kendi toptancısını `sellerId` süzgeciyle ayırır. Kiracı izolasyonu browse.isolation dosyasında.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  activeConnection,
  addMember,
  businessRows,
  type Buyer,
  newActiveBrand,
  newBuyer,
  newCategory,
  newRegion,
  newSeller,
  platformRows,
  productBody,
  runSeeds,
  type SeedCategories,
  seedCategories,
  type Seller,
  TestHttp,
} from './product-fixtures';

const NOW = new Date('2026-11-10T08:00:00Z');

interface BrowseItem {
  productId: string;
  variantId: string;
  packagingId: string;
  sellerId: string;
  sellerName: string;
  name: string;
  sku: string;
  attributes: Record<string, unknown>;
  brand: string | null;
  imageUrl: string | null;
  salesUnit: string;
  baseQtyPerUnit: string;
  minOrderQty: string;
  orderMultiple: string;
  price: {
    source: string;
    unitPrice: { amount: string; currency: string } | null;
    finalUnitPrice: { amount: string; currency: string } | null;
    tierDiscountPercent: string | null;
    vatIncluded: boolean | null;
    vatRate: string | null;
  };
  stock: { state: string; lowQty: string | null };
  isFavorite: boolean;
}

interface BrowsePage {
  items: BrowseItem[];
  nextCursor: string | null;
}

interface Published {
  readonly productId: string;
  readonly variantId: string;
  readonly caseId: string;
}

describe('F3.12a perakendecinin ürün listesi (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let region: string;
  let otherRegion: string;
  let cats: SeedCategories;
  const clock = new FixedClock(NOW);

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.12a liste');
    otherRegion = await newRegion('F3.12a başka bölge');
    cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: clock },
      ],
    });
    h = new TestHttp(app);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  async function as(businessId: string, userId: string, lang?: string) {
    const set: Record<string, string> = {
      ...(await h.bearer(userId)),
      'X-Business-Id': businessId,
      ...(lang === undefined ? {} : { 'Accept-Language': lang }),
    };
    return {
      get: (url: string) => h.http().get(url).set(set),
      post: (url: string, body: object) =>
        h.http().post(url).set(set).set('Idempotency-Key', randomUUID()).send(body),
      patch: (url: string, body: object) => h.http().patch(url).set(set).send(body),
      put: (url: string, body: object) => h.http().put(url).set(set).send(body),
    };
  }

  const seller$ = (seller: Seller) => as(seller.businessId, seller.admin.userId);

  async function newBranch(buyer: Buyer, status: 'active' | 'inactive' = 'active') {
    const id = randomUUID();
    await businessRows(
      buyer.businessId,
      `insert into branches (id, business_id, name, address_line, status)
       values ($1, $2, $3, 'Ünvan', $4)`,
      [id, buyer.businessId, `Şube ${id.slice(0, 6)}`, status],
    );
    return id;
  }

  /** Perakendeci + aktif şube. */
  async function buyerWithBranch(regionId = region) {
    const buyer = await newBuyer(regionId);
    return { buyer, branchId: await newBranch(buyer) };
  }

  async function newList(seller: Seller, name: string): Promise<string> {
    const res = await (
      await seller$(seller)
    ).post('/api/v1/price-lists', { name, currency: 'AZN', vatIncluded: true, vatRate: '18' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  }

  async function setPrice(seller: Seller, listId: string, packagingId: string, unitPrice: string) {
    const res = await (
      await seller$(seller)
    ).put(`/api/v1/price-lists/${listId}/items`, { items: [{ packagingId, unitPrice }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  /** Ürün açılır ve yayınlanır; satış birimi koli (24). */
  async function publish(
    seller: Seller,
    overrides: Record<string, unknown> = {},
    categoryId = cats.child,
  ): Promise<Published> {
    const created = await (
      await seller$(seller)
    ).post('/api/v1/products', productBody(categoryId, overrides));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { id: string; packaging: { id: string; level: string }[] }[];
    };
    const published = await (
      await seller$(seller)
    ).patch(`/api/v1/products/${product.id}`, { status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const variant = product.variants[0];
    const caseId = variant?.packaging.find((item) => item.level === 'case')?.id;
    if (variant === undefined || caseId === undefined) throw new Error('ambalaj yok');
    return { productId: product.id, variantId: variant.id, caseId };
  }

  /** Varsayılan liste ("Əsas") + yayınlanmış bir ürün, koli fiyatı. */
  async function sellerWithProduct(price = '20') {
    const seller = await newSeller(region);
    const defaultList = await newList(seller, 'Əsas');
    const product = await publish(seller);
    await setPrice(seller, defaultList, product.caseId, price);
    return { seller, defaultList, product };
  }

  async function browse(
    who: { buyer: Buyer; branchId: string },
    params: Record<string, string | string[]> = {},
    lang?: string,
    userId = who.buyer.admin.userId,
  ) {
    const search = new URLSearchParams({ branchId: who.branchId });
    for (const [key, value] of Object.entries(params)) {
      for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
    }
    return await (
      await as(who.buyer.businessId, userId, lang)
    ).get(`/api/v1/browse/products?${search.toString()}`);
  }

  async function page(
    who: { buyer: Buyer; branchId: string },
    params: Record<string, string | string[]> = {},
    lang?: string,
  ): Promise<BrowsePage> {
    const res = await browse(who, params, lang);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as BrowsePage;
  }

  const variants = (result: BrowsePage) => result.items.map((item) => item.variantId).sort();

  it('F3.12a-AC1 yalnız aktif bağlantılı toptancının yayındaki ürünü, perakendecinin fiyatıyla; en küçük satış birimi (S1 = A)', async () => {
    const { seller, product } = await sellerWithProduct('20');
    const draft = await (await seller$(seller)).post('/api/v1/products', productBody(cats.child));
    expect(draft.status).toBe(201);
    const who = await buyerWithBranch();
    const vip = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    await activeConnection(seller, vip.buyer, NOW);

    // Müşteri fiyatı yalnız `vip` için (P3).
    const customer = await (
      await seller$(seller)
    ).put('/api/v1/customer-prices', {
      buyerId: vip.buyer.businessId,
      items: [{ packagingId: product.caseId, unitPrice: '17.5' }],
    });
    expect(customer.status, JSON.stringify(customer.body)).toBe(200);

    const result = await page(who, { sellerId: seller.businessId }, 'ru');
    expect(result.nextCursor).toBeNull();
    expect(result.items).toHaveLength(1);
    const [item] = result.items;
    const [business] = await platformRows<{ legal_name: string }>(
      'select legal_name from businesses where id = $1',
      [seller.businessId],
    );
    expect(item).toMatchObject({
      productId: product.productId,
      variantId: product.variantId,
      packagingId: product.caseId,
      sellerId: seller.businessId,
      sellerName: business?.legal_name,
      name: 'Шампунь 400 мл',
      attributes: { volume_ml: 400 },
      brand: null,
      imageUrl: null,
      salesUnit: 'XCT',
      baseQtyPerUnit: '24',
      minOrderQty: '2',
      orderMultiple: '1',
      price: {
        source: 'default_list',
        unitPrice: { amount: '20.0000', currency: 'AZN' },
        finalUnitPrice: { amount: '20.0000', currency: 'AZN' },
        vatIncluded: true,
        vatRate: '18.00',
      },
      stock: { state: 'in_stock', lowQty: null },
      isFavorite: false,
    });
    // Liste adı ve kimliği perakendeciye gitmez (V10).
    expect(JSON.stringify(result)).not.toContain('Əsas');
    expect(Object.keys(item?.price ?? {}).sort()).toEqual([
      'branchDiscountPercent',
      'finalUnitPrice',
      'source',
      'tierDiscountPercent',
      'unitPrice',
      'vatIncluded',
      'vatRate',
    ]);

    // Dil geri dönüşü: tr adı yok → az.
    expect((await page(who, { sellerId: seller.businessId }, 'tr')).items[0]?.name).toBe(
      'Şampun 400 ml',
    );

    const vipItems = (await page(vip, { sellerId: seller.businessId })).items;
    expect(vipItems[0]?.price).toMatchObject({
      source: 'customer_price',
      finalUnitPrice: { amount: '17.5000', currency: 'AZN' },
    });
  });

  it('F3.12a-AC1 bağlantıya atanmış liste varsayılandan önce gelir; kademe 1 satış biriminde uygulanmaz', async () => {
    const { seller, product } = await sellerWithProduct('20');
    const assigned = await newList(seller, 'Bayi');
    await setPrice(seller, assigned, product.caseId, '18');
    const tiers = await (
      await seller$(seller)
    ).put('/api/v1/tier-prices', {
      packagingId: product.caseId,
      tiers: [{ minQty: '10', discountPercent: '3' }],
    });
    expect(tiers.status, JSON.stringify(tiers.body)).toBe(200);
    const who = await buyerWithBranch();
    const connectionId = await activeConnection(seller, who.buyer, NOW);
    await businessRows(
      seller.businessId,
      'update connections set price_list_id = $2 where id = $1',
      [connectionId, assigned],
    );

    const [item] = (await page(who, { sellerId: seller.businessId })).items;
    expect(item?.price).toMatchObject({
      source: 'price_list',
      finalUnitPrice: { amount: '18.0000', currency: 'AZN' },
      tierDiscountPercent: null,
    });
  });

  it('F3.12a-AC2 toptancı, kategori (alt dahil), marka, fiyat aralığı, yeni eklenenler ve gtin süzgeçleri', async () => {
    const { seller, defaultList, product: cheap } = await sellerWithProduct('5');
    const brandId = await newActiveBrand();
    const branded = await publish(seller, {
      brandId,
      variants: [
        {
          sku: `V-${randomUUID().slice(0, 8)}`,
          gtin: '4006381333948',
          packaging: [
            { level: 'unit', unitCode: 'H87', baseQty: '1', isSalesUnit: true },
            { level: 'case', unitCode: 'XCT', baseQty: '12', isSalesUnit: true },
          ],
        },
      ],
    });
    // S1 = A: iki satış biriminden en küçüğü (adet) gösterilir.
    const [brandedUnit] = await businessRows<{ id: string }>(
      seller.businessId,
      `select id from product_packaging where variant_id = $1 and level = 'unit'`,
      [branded.variantId],
    );
    await setPrice(seller, defaultList, brandedUnit?.id ?? '', '50');
    const other = await publish(seller, {}, cats.otherChild);
    await setPrice(seller, defaultList, other.caseId, '30');
    // Eski ürün: yayın tarihi 40 gün önce (V9, `catalog.new_product_days` = 30).
    await businessRows(seller.businessId, `update products set published_at = $2 where id = $1`, [
      other.productId,
      new Date(NOW.getTime() - 40 * 86_400_000),
    ]);
    const secondSeller = await sellerWithProduct('7');

    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    await activeConnection(secondSeller.seller, who.buyer, NOW);
    const own = { sellerId: seller.businessId };

    expect(variants(await page(who, own))).toEqual(
      [cheap.variantId, branded.variantId, other.variantId].sort(),
    );
    expect(
      variants(await page(who, { sellerId: [seller.businessId, secondSeller.seller.businessId] })),
    ).toEqual(
      [cheap.variantId, branded.variantId, other.variantId, secondSeller.product.variantId].sort(),
    );
    expect(variants(await page(who, { ...own, categoryId: cats.root }))).toEqual(
      [cheap.variantId, branded.variantId].sort(),
    );
    expect(variants(await page(who, { ...own, categoryId: cats.otherChild }))).toEqual([
      other.variantId,
    ]);
    const brandPage = await page(who, { ...own, brandId });
    expect(variants(brandPage)).toEqual([branded.variantId]);
    expect(brandPage.items[0]).toMatchObject({
      salesUnit: 'H87',
      baseQtyPerUnit: '1',
      brand: expect.stringContaining('Marka') as string,
      price: { finalUnitPrice: { amount: '50.0000', currency: 'AZN' } },
    });
    expect(variants(await page(who, { ...own, priceMin: '10', priceMax: '40' }))).toEqual([
      other.variantId,
    ]);
    expect(variants(await page(who, { ...own, priceMin: '30' }))).toEqual(
      [branded.variantId, other.variantId].sort(),
    );
    expect(variants(await page(who, { ...own, isNew: 'true' }))).toEqual(
      [cheap.variantId, branded.variantId].sort(),
    );
    // Barkod: varyant veya ambalaj barkoduyla tam eşleşme.
    expect(variants(await page(who, { ...own, gtin: '4006381333948' }))).toEqual([
      branded.variantId,
    ]);
    expect((await page(who, { ...own, gtin: '1234567890128' })).items).toEqual([]);
    // V1: sipariş kaydı yok (F4.6), boş liste. Favoriler F3.14'te (favorites.int.test.ts).
    expect(await page(who, { ...own, purchasedBefore: 'true' })).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it('F3.12a-AC2 sıralama en yeni önce; imleç tekrarsız devam eder; fiyat süzgecinde sayfa kısa dönebilir', async () => {
    const seller = await newSeller(region);
    const list = await newList(seller, 'Əsas');
    const products: Published[] = [];
    for (let index = 0; index < 5; index += 1) {
      clock.set(new Date(NOW.getTime() - (5 - index) * 60_000));
      const product = await publish(seller);
      await setPrice(seller, list, product.caseId, index % 2 === 0 ? '100' : '1');
      products.push(product);
    }
    clock.set(NOW);
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const own = { sellerId: seller.businessId };

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const result: BrowsePage = await page(who, {
        ...own,
        limit: '2',
        ...(cursor === null ? {} : { cursor }),
      });
      seen.push(...result.items.map((item) => item.variantId));
      cursor = result.nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(products.map((product) => product.variantId).reverse());

    // Pahalılar (indeks 0, 2, 4) en yeniden eskiye; limit 2 → iki sayfa.
    const first = await page(who, { ...own, limit: '2', priceMin: '50' });
    expect(first.items.map((item) => item.variantId)).toEqual([
      products[4]?.variantId,
      products[2]?.variantId,
    ]);
    expect(first.nextCursor).not.toBeNull();
    const second = await page(who, {
      ...own,
      limit: '2',
      priceMin: '50',
      cursor: first.nextCursor ?? '',
    });
    expect(second.items.map((item) => item.variantId)).toEqual([products[0]?.variantId]);
    expect(second.nextCursor).toBeNull();
  });

  it('F3.12a-AC4 fiyat listesi kuralı: yalnız etkin listesi uyan perakendeci görür; varsayılan liste etkin liste sayılır (S2 = A); bölge kuralıyla VEYA', async () => {
    const { seller, defaultList } = await sellerWithProduct('20');
    const vipList = await newList(seller, 'VIP');
    const vipOnly = await publish(seller, { visibility: { priceListIds: [vipList] } });
    const defaultOnly = await publish(seller, { visibility: { priceListIds: [defaultList] } });
    const regionOrVip = await publish(seller, {
      visibility: { regionIds: [region], priceListIds: [vipList] },
    });

    const plain = await buyerWithBranch(region);
    const vip = await buyerWithBranch(otherRegion);
    const outsider = await buyerWithBranch(otherRegion);
    await activeConnection(seller, plain.buyer, NOW);
    const vipConnection = await activeConnection(seller, vip.buyer, NOW);
    await activeConnection(seller, outsider.buyer, NOW);
    await businessRows(
      seller.businessId,
      'update connections set price_list_id = $2 where id = $1',
      [vipConnection, vipList],
    );
    const own = { sellerId: seller.businessId };
    const ids = async (who: { buyer: Buyer; branchId: string }) =>
      new Set(variants(await page(who, own)));

    const plainSees = await ids(plain);
    expect(plainSees.has(vipOnly.variantId)).toBe(false);
    expect(plainSees.has(defaultOnly.variantId)).toBe(true);
    expect(plainSees.has(regionOrVip.variantId)).toBe(true);

    const vipSees = await ids(vip);
    expect(vipSees.has(vipOnly.variantId)).toBe(true);
    expect(vipSees.has(defaultOnly.variantId)).toBe(false);
    expect(vipSees.has(regionOrVip.variantId)).toBe(true);

    const outsiderSees = await ids(outsider);
    expect(outsiderSees.has(vipOnly.variantId)).toBe(false);
    expect(outsiderSees.has(defaultOnly.variantId)).toBe(true);
    expect(outsiderSees.has(regionOrVip.variantId)).toBe(false);

    // Bağlantıdan liste kaldırılırsa etkin liste varsayılana döner (S2 = A).
    await businessRows(
      seller.businessId,
      'update connections set price_list_id = null where id = $1',
      [vipConnection],
    );
    const after = await ids(vip);
    expect(after.has(vipOnly.variantId)).toBe(false);
    expect(after.has(defaultOnly.variantId)).toBe(true);
  });

  it('F3.12a-N5 pasif kategori veya pasif üst kategorideki ürün görünmez', async () => {
    const seller = await newSeller(region);
    const root = await newCategory(true);
    const child = await newCategory(true, root);
    const leaf = await newCategory(true, child);
    const inLeaf = await publish(seller, {}, leaf);
    const inChild = await publish(seller, {}, child);
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const own = { sellerId: seller.businessId };
    expect(variants(await page(who, own))).toEqual([inLeaf.variantId, inChild.variantId].sort());

    await platformRows('update categories set is_active = false where id = $1', [root]);
    expect((await page(who, own)).items).toEqual([]);
    await platformRows('update categories set is_active = true where id = $1', [root]);
    await platformRows('update categories set is_active = false where id = $1', [leaf]);
    expect(variants(await page(who, own))).toEqual([inChild.variantId]);
  });

  it('F3.12a-V7 fiyatı olmayan ürün `source: none` ile listelenir; arşivli ürün ve varyant görünmez', async () => {
    const seller = await newSeller(region);
    const product = await publish(seller);
    const archived = await publish(seller);
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const own = { sellerId: seller.businessId };
    const archive = await (
      await seller$(seller)
    ).patch(`/api/v1/products/${archived.productId}`, { status: 'archived' });
    expect(archive.status, JSON.stringify(archive.body)).toBe(200);

    const result = await page(who, own);
    expect(variants(result)).toEqual([product.variantId]);
    expect(result.items[0]?.price).toEqual({
      unitPrice: null,
      source: 'none',
      tierDiscountPercent: null,
      branchDiscountPercent: null,
      finalUnitPrice: null,
      vatIncluded: null,
      vatRate: null,
    });
    // Fiyat süzgeci fiyatsız ürünü düşürür.
    expect((await page(who, { ...own, priceMax: '1000' })).items).toEqual([]);
  });

  it('F3.12a-STK stok etiketi none / availability / quantity ve stokta olanlar süzgeci', async () => {
    const who = await buyerWithBranch();

    const untracked = await newSeller(region);
    const untrackedProduct = await publish(untracked);
    expect(
      (
        await (
          await seller$(untracked)
        ).patch('/api/v1/business/seller-profile', { stockMode: 'none' })
      ).status,
    ).toBe(200);
    await activeConnection(untracked, who.buyer, NOW);
    const none = await page(who, { sellerId: untracked.businessId, inStock: 'true' });
    expect(variants(none)).toEqual([untrackedProduct.variantId]);
    expect(none.items[0]?.stock).toEqual({ state: 'untracked', lowQty: null });

    const flagged = await newSeller(region);
    const available = await publish(flagged);
    const missing = await publish(flagged);
    const flag = await (
      await seller$(flagged)
    ).put(`/api/v1/variants/${missing.variantId}/availability`, { isAvailable: false });
    expect(flag.status, JSON.stringify(flag.body)).toBe(200);
    await activeConnection(flagged, who.buyer, NOW);
    const all = await page(who, { sellerId: flagged.businessId });
    expect(Object.fromEntries(all.items.map((item) => [item.variantId, item.stock.state]))).toEqual(
      { [available.variantId]: 'in_stock', [missing.variantId]: 'out_of_stock' },
    );
    expect(variants(await page(who, { sellerId: flagged.businessId, inStock: 'true' }))).toEqual([
      available.variantId,
    ]);

    const counted = await newSeller(region);
    const warehouse = await (await seller$(counted)).post('/api/v1/warehouses', { name: 'Əsas' });
    expect(warehouse.status, JSON.stringify(warehouse.body)).toBe(201);
    const warehouseId = (warehouse.body as { id: string }).id;
    const low = await publish(counted);
    const plenty = await publish(counted);
    const empty = await publish(counted);
    for (const [variantId, qty] of [
      [low.variantId, '48'],
      [plenty.variantId, '240'],
      [empty.variantId, '23'],
    ] as const) {
      const moved = await (
        await seller$(counted)
      ).post('/api/v1/stock/movements', { warehouseId, variantId, type: 'receipt', qty });
      expect(moved.status, JSON.stringify(moved.body)).toBe(201);
    }
    const uncounted = await publish(counted);
    const activated = await (
      await seller$(counted)
    ).post('/api/v1/stock-mode/quantity', { confirmUncounted: true });
    expect(activated.status, JSON.stringify(activated.body)).toBe(200);
    await activeConnection(counted, who.buyer, NOW);
    const quantity = await page(who, { sellerId: counted.businessId });
    expect(Object.fromEntries(quantity.items.map((item) => [item.variantId, item.stock]))).toEqual({
      [low.variantId]: { state: 'low', lowQty: '2' },
      [plenty.variantId]: { state: 'in_stock', lowQty: null },
      [empty.variantId]: { state: 'out_of_stock', lowQty: null },
      [uncounted.variantId]: { state: 'out_of_stock', lowQty: null },
    });
    expect(variants(await page(who, { sellerId: counted.businessId, inStock: 'true' }))).toEqual(
      [low.variantId, plenty.variantId].sort(),
    );
  });

  it('F3.12a-BR şube: başka işletmenin veya pasif şube 404; şube kapsamlı üye başka şube 403; kısa q 422; toptancı 403', async () => {
    const { seller } = await sellerWithProduct('20');
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const foreign = await buyerWithBranch();
    const inactive = await newBranch(who.buyer, 'inactive');
    const second = await newBranch(who.buyer);

    expect((await browse({ buyer: who.buyer, branchId: foreign.branchId })).status).toBe(404);
    expect((await browse({ buyer: who.buyer, branchId: inactive })).status).toBe(404);

    const purchaser = await addMember(who.buyer.businessId, 'buyer_purchaser');
    await platformRows('update memberships set branch_id = $2 where id = $1', [
      purchaser.membershipId,
      who.branchId,
    ]);
    const own = { sellerId: seller.businessId };
    expect((await browse(who, own, undefined, purchaser.userId)).status).toBe(200);
    expect(
      (await browse({ buyer: who.buyer, branchId: second }, own, undefined, purchaser.userId))
        .status,
    ).toBe(403);

    // F3.12a2: `q` artık destekleniyor; 2 karakterden kısa sorgu 422.
    const q = await browse(who, { q: 'ş' });
    expect(q.status).toBe(422);
    expect(q.body).toMatchObject({ details: { q: ['too_short'] } });
    expect((await browse(who, { priceMin: '10', priceMax: '5' })).status).toBe(422);
    expect((await browse(who, { cursor: 'bozuk' })).status).toBe(422);

    const asSeller = await (
      await seller$(seller)
    ).get(`/api/v1/browse/products?branchId=${who.branchId}`);
    expect(asSeller.status).toBe(403);
  });

  it('F3.12b-OPT seçenekler: aktif şubeler ada göre, şube kapsamlı üye yalnız kendi şubesi; yalnız bağlı toptancılar; toptancı 403', async () => {
    const { seller } = await sellerWithProduct('20');
    const unrelated = await newSeller(region);
    const who = await buyerWithBranch();
    await activeConnection(seller, who.buyer, NOW);
    const inactive = await newBranch(who.buyer, 'inactive');
    const second = await newBranch(who.buyer);
    const options = async (userId: string) => {
      const res = await (await as(who.buyer.businessId, userId)).get('/api/v1/browse/options');
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body as { branches: { id: string; name: string }[]; sellers: { id: string }[] };
    };

    const all = await options(who.buyer.admin.userId);
    const ids = all.branches.map((branch) => branch.id);
    expect(new Set(ids)).toEqual(new Set([who.branchId, second]));
    expect(ids).not.toContain(inactive);
    const names = all.branches.map((branch) => branch.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(all.sellers.map((item) => item.id)).toEqual([seller.businessId]);
    expect(all.sellers.map((item) => item.id)).not.toContain(unrelated.businessId);
    expect(Object.keys(all.sellers[0] ?? {}).sort()).toEqual(['id', 'name']);

    const purchaser = await addMember(who.buyer.businessId, 'buyer_purchaser');
    await platformRows('update memberships set branch_id = $2 where id = $1', [
      purchaser.membershipId,
      second,
    ]);
    const own = await options(purchaser.userId);
    expect(own.branches.map((branch) => branch.id)).toEqual([second]);
    expect(own.sellers.map((item) => item.id)).toEqual([seller.businessId]);

    const asSeller = await (await seller$(seller)).get('/api/v1/browse/options');
    expect(asSeller.status).toBe(403);
  });

  it('F3.12a-VIS ürün formu fiyat listesi kuralı: yalnız satıcının aktif listesi; GET kuralı döner', async () => {
    const { seller, defaultList } = await sellerWithProduct('20');
    const other = await sellerWithProduct('20');
    const archived = await newList(seller, 'Köhnə');
    expect(
      (
        await (
          await seller$(seller)
        ).patch(`/api/v1/price-lists/${archived}`, { status: 'archived' })
      ).status,
    ).toBe(200);

    for (const priceListIds of [[other.defaultList], [archived], [randomUUID()]]) {
      const res = await (
        await seller$(seller)
      ).post('/api/v1/products', productBody(cats.child, { visibility: { priceListIds } }));
      expect(res.status, JSON.stringify(res.body)).toBe(422);
      expect(res.body).toMatchObject({ details: { 'visibility.priceListIds': ['not_found'] } });
    }

    const created = await (
      await seller$(seller)
    ).post(
      '/api/v1/products',
      productBody(cats.child, { visibility: { regionIds: [region], priceListIds: [defaultList] } }),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((created.body as { visibility: unknown }).visibility).toEqual({
      regionIds: [region],
      priceListIds: [defaultList],
    });
    const id = (created.body as { id: string }).id;
    const patched = await (
      await seller$(seller)
    ).patch(`/api/v1/products/${id}`, { visibility: { regionIds: [] } });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect((patched.body as { visibility: unknown }).visibility).toEqual({
      regionIds: [],
      priceListIds: [],
    });
  });

  it('F3.12a-SCHEMA DEFINER fonksiyonlarının kolon listesi sabit; app_user iç yardımcıyı çalıştıramaz', async () => {
    // T3: DEFINER fonksiyonlarında sabit arama yolu.
    const configs = await platformRows<{ proname: string; config: string[] | null }>(
      `select proname, proconfig as config from pg_proc
        where proname in ('buyer_browse_sellers', 'buyer_visible_products', 'buyer_price_inputs')
        order by proname`,
    );
    expect(configs).toEqual(
      ['buyer_browse_sellers', 'buyer_price_inputs', 'buyer_visible_products'].map((proname) => ({
        proname,
        config: ['search_path=pg_catalog, public, pg_temp'],
      })),
    );
    const rows = await platformRows<{ proname: string; result: string; definer: boolean }>(
      `select proname, pg_get_function_result(oid) as result, prosecdef as definer
         from pg_proc
        where proname in ('buyer_browse_sellers', 'buyer_visible_products', 'buyer_price_inputs',
                          'browse_visible_variants')
        order by proname`,
    );
    expect(rows).toEqual([
      {
        proname: 'browse_visible_variants',
        definer: false,
        result:
          'TABLE(seller_id uuid, product_id uuid, variant_id uuid, packaging_id uuid, published_at timestamp with time zone)',
      },
      {
        proname: 'buyer_browse_sellers',
        definer: true,
        result:
          'TABLE(seller_id uuid, legal_name text, currency_code text, stock_mode text, low_stock_display_threshold numeric)',
      },
      {
        proname: 'buyer_price_inputs',
        definer: true,
        result:
          'TABLE(packaging_id uuid, kind text, unit_price numeric, valid_from timestamp with time zone, vat_included boolean, vat_rate numeric, currency_code text, min_qty numeric, discount_percent numeric)',
      },
      {
        proname: 'buyer_visible_products',
        definer: true,
        result:
          'TABLE(product_id uuid, variant_id uuid, packaging_id uuid, seller_id uuid, published_at timestamp with time zone, name jsonb, variant_sku text, attributes jsonb, brand_name text, unit_code text, base_qty numeric, min_order_qty numeric, order_multiple numeric, is_available boolean, available_base numeric, image_bucket text, image_object_key text)',
      },
    ]);
    const [grants] = await platformRows<Record<string, boolean>>(
      `select has_function_privilege('app_user', 'browse_visible_variants(uuid)', 'EXECUTE') as helper,
              has_function_privilege('app_user', 'buyer_browse_sellers()', 'EXECUTE') as sellers,
              has_function_privilege('app_user',
                'buyer_visible_products(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean, uuid)',
                'EXECUTE') as products,
              has_function_privilege('app_user', 'buyer_price_inputs(uuid[], timestamptz, uuid)', 'EXECUTE')
                as prices`,
    );
    // F3.8a: `buyer_price_inputs` şube parametresi aldı (varsayılan null; kolon listesi aynı).
    expect(grants).toEqual({ helper: false, sellers: true, products: true, prices: true });
  });
});
