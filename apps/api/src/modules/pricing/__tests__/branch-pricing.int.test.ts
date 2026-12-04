// F3.8a şube fiyatı ve şube indirimi API (US-036 AC1–AC2; ADR-0019 P4, P5, P8; kullanıcı kararları
// S1–S5 = A; R30, R31, R40). Gerçek PostgreSQL; uygulama bağlantısı RLS'e tabi app_user. Saat sabit:
// Asia/Baku 2026-11-10 23:59 (19:59Z); gün sınırı için 00:01'e ilerletilir. Kiracı izolasyonu
// branch-pricing.isolation dosyasında.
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
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  productBody,
  runSeeds,
  type SeedCategories,
  seedCategories,
  type Seller,
  TestHttp,
} from './pricing-fixtures';

const BAKU_2359 = new Date('2026-11-10T19:59:00Z');
const BAKU_0001 = new Date('2026-11-10T20:01:00Z');
const BAKU_NEXT_0001 = new Date('2026-11-11T20:01:00Z');

interface PriceJson {
  source: string;
  unitPrice: { amount: string } | null;
  finalUnitPrice: { amount: string } | null;
  tierDiscountPercent: string | null;
  branchDiscountPercent: string | null;
}

interface DiscountJson {
  id: string;
  branchId: string;
  target: string;
  brandId: string | null;
  brandName: string | null;
  categoryId: string | null;
  percent: string;
  validFrom: string;
  validTo: string | null;
  state: string;
}

interface ErrorJson {
  code: string;
  details?: Record<string, unknown>;
}

interface BrowseJson {
  items: { packagingId: string; price: PriceJson }[];
}

describe('F3.8a şube fiyatı ve şube indirimi (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: TestHttp;
  let region: string;
  let cats: SeedCategories;
  const clock = new FixedClock(BAKU_2359);

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F3.8a şube fiyatı');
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

  async function as(who: { businessId: string; admin: { userId: string } }, userId?: string) {
    const set = {
      ...(await h.bearer(userId ?? who.admin.userId)),
      'X-Business-Id': who.businessId,
    };
    return {
      get: (url: string) => h.http().get(url).set(set),
      del: (url: string) => h.http().delete(url).set(set),
      patch: (url: string, body: object) => h.http().patch(url).set(set).send(body),
      post: (url: string, body: object) =>
        h.http().post(url).set(set).set('Idempotency-Key', randomUUID()).send(body),
      put: (url: string, body: object) => h.http().put(url).set(set).send(body),
    };
  }

  const code = (res: { body: unknown }) => (res.body as ErrorJson).code;
  const details = (res: { body: unknown }) => (res.body as ErrorJson).details;

  async function newBrand(): Promise<string> {
    const id = randomUUID();
    await platformRows(`insert into brands (id, name, status) values ($1, $2, 'active')`, [
      id,
      `Marka ${id.slice(0, 8)}`,
    ]);
    return id;
  }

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

  /** Ürün açılır ve yayınlanır; satış birimi koli. */
  async function publish(seller: Seller, overrides: Record<string, unknown> = {}) {
    const created = await (
      await as(seller)
    ).post('/api/v1/products', productBody(cats.child, overrides));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as {
      id: string;
      variants: { packaging: { id: string; level: string }[] }[];
    };
    const published = await (
      await as(seller)
    ).patch(`/api/v1/products/${product.id}`, { status: 'active' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const caseId = product.variants[0]?.packaging.find((item) => item.level === 'case')?.id;
    if (caseId === undefined) throw new Error('ambalaj yok');
    return caseId;
  }

  /** Varsayılan liste, markalı ve markasız iki ürün (liste fiyatı 20), bağlı perakendeci + iki şube. */
  async function scenario() {
    const seller = await newSeller(region);
    const list = await (
      await as(seller)
    ).post('/api/v1/price-lists', {
      name: 'Əsas',
      currency: 'AZN',
      vatIncluded: true,
      vatRate: '18',
    });
    expect(list.status, JSON.stringify(list.body)).toBe(201);
    const listId = (list.body as { id: string }).id;
    const brandId = await newBrand();
    const branded = await publish(seller, { brandId });
    const plain = await publish(seller);
    const set = await (
      await as(seller)
    ).put(`/api/v1/price-lists/${listId}/items`, {
      items: [
        { packagingId: branded, unitPrice: '20' },
        { packagingId: plain, unitPrice: '20' },
      ],
    });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    const buyer = await newBuyer(region);
    const connectionId = await activeConnection(seller, buyer, BAKU_2359);
    const branch = await newBranch(buyer);
    const otherBranch = await newBranch(buyer);
    return { seller, buyer, connectionId, brandId, branded, plain, branch, otherBranch };
  }

  async function explain(
    seller: Seller,
    buyer: Buyer,
    packagingId: string,
    branchId?: string,
    qty?: string,
  ): Promise<PriceJson> {
    const params = new URLSearchParams({ buyerId: buyer.businessId, packagingId });
    if (branchId !== undefined) params.set('branchId', branchId);
    if (qty !== undefined) params.set('qty', qty);
    const res = await (await as(seller)).get(`/api/v1/prices/explain?${params.toString()}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as PriceJson;
  }

  async function browsePrice(buyer: Buyer, branchId: string, packagingId: string) {
    const res = await (await as(buyer)).get(`/api/v1/browse/products?branchId=${branchId}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const item = (res.body as BrowseJson).items.find((row) => row.packagingId === packagingId);
    if (item === undefined) throw new Error('ürün listede yok');
    return item.price;
  }

  async function enableBranchPricing(seller: Seller, connectionId: string, enabled = true) {
    return await (
      await as(seller)
    ).patch(`/api/v1/connections/${connectionId}/terms`, { branchPricingEnabled: enabled });
  }

  async function setBranchPrice(
    seller: Seller,
    buyer: Buyer,
    branchId: string,
    packagingId: string,
    unitPrice: string,
    extra: Record<string, unknown> = {},
  ) {
    return await (
      await as(seller)
    ).put('/api/v1/customer-prices', {
      buyerId: buyer.businessId,
      branchId,
      items: [{ packagingId, unitPrice }],
      ...extra,
    });
  }

  async function createDiscount(seller: Seller, body: Record<string, unknown>) {
    return await (await as(seller)).post('/api/v1/branch-discounts', body);
  }

  async function denyBranchPricing(seller: Seller) {
    await platformRows(
      `insert into entitlement_overrides (business_id, key, value, reason)
       values ($1, 'feature.branch_pricing', 'false'::jsonb, 'F3.8a test')`,
      [seller.businessId],
    );
  }

  it('F3.8a-AC1 şube fiyatı: anahtar açıkken şubeye özel fiyat yazılır, açıklama ve perakendeci listesi branch_price; diğer şube ve şubesiz bakış liste fiyatı', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, connectionId, plain, branch, otherBranch } = await scenario();

    const off = await setBranchPrice(seller, buyer, branch, plain, '15');
    expect(off.status, JSON.stringify(off.body)).toBe(422);
    expect(details(off)).toMatchObject({ branchId: ['branch_pricing_disabled'] });

    const on = await enableBranchPricing(seller, connectionId);
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(
      (on.body as { terms: { branchPricingEnabled: boolean } }).terms.branchPricingEnabled,
    ).toBe(true);
    const written = await setBranchPrice(seller, buyer, branch, plain, '15');
    expect(written.status, JSON.stringify(written.body)).toBe(200);
    // Müşteri fiyatı da var: şube fiyatı ondan önce gelir (ADR-0019, P5).
    const customer = await (
      await as(seller)
    ).put('/api/v1/customer-prices', {
      buyerId: buyer.businessId,
      items: [{ packagingId: plain, unitPrice: '18' }],
    });
    expect(customer.status, JSON.stringify(customer.body)).toBe(200);

    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      source: 'branch_price',
      unitPrice: { amount: '15.0000' },
      finalUnitPrice: { amount: '15.0000' },
    });
    expect(await explain(seller, buyer, plain, otherBranch)).toMatchObject({
      source: 'customer_price',
      unitPrice: { amount: '18.0000' },
    });
    expect(await explain(seller, buyer, plain)).toMatchObject({ source: 'customer_price' });
    expect(await browsePrice(buyer, branch, plain)).toMatchObject({
      source: 'branch_price',
      finalUnitPrice: { amount: '15.0000' },
    });
    expect(await browsePrice(buyer, otherBranch, plain)).toMatchObject({
      source: 'customer_price',
    });

    // Şube fiyatı listesi yalnız o şubenin satırlarını, müşteri fiyatı listesi yalnız şubesizleri gösterir.
    const branchPage = await (
      await as(seller)
    ).get(`/api/v1/customer-prices?buyerId=${buyer.businessId}&branchId=${branch}`);
    expect(branchPage.status, JSON.stringify(branchPage.body)).toBe(200);
    expect(branchPage.body).toMatchObject({
      items: [{ packagingId: plain, current: { unitPrice: '15.0000' } }],
    });
    const customerPage = await (
      await as(seller)
    ).get(`/api/v1/customer-prices?buyerId=${buyer.businessId}`);
    expect(customerPage.body).toMatchObject({
      items: [{ packagingId: plain, current: { unitPrice: '18.0000' } }],
    });

    const audits = await platformRows<{ action: string; after: Record<string, unknown> }>(
      `select action, after from audit_logs where business_id = $1 and action = 'branch_price.set'`,
      [seller.businessId],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]?.after).toMatchObject({ branchId: branch, count: 1 });
  });

  it('F3.8a-P4 anahtar kapanınca şube fiyatı yok sayılır ama silinmez; yeniden açılınca geri gelir; kaldırma yalnız o şubeyi siler', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, connectionId, plain, branch } = await scenario();
    await enableBranchPricing(seller, connectionId);
    expect((await setBranchPrice(seller, buyer, branch, plain, '15')).status).toBe(200);

    expect((await enableBranchPricing(seller, connectionId, false)).status).toBe(200);
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      source: 'default_list',
      unitPrice: { amount: '20.0000' },
    });
    expect(await browsePrice(buyer, branch, plain)).toMatchObject({ source: 'default_list' });
    const kept = await platformRows<{ n: string }>(
      `select count(*)::text as n from customer_prices where buyer_id = $1 and branch_id = $2`,
      [buyer.businessId, branch],
    );
    expect(kept[0]?.n).toBe('1');

    await enableBranchPricing(seller, connectionId);
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({ source: 'branch_price' });

    const removed = await (
      await as(seller)
    ).del(
      `/api/v1/customer-prices?buyerId=${buyer.businessId}&packagingId=${plain}&branchId=${branch}`,
    );
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(removed.body).toEqual({ count: 1 });
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({ source: 'default_list' });
  });

  it('F3.8a-AC2 şube indirimi tümü / marka / kategori: ayrı alan; bir ürüne birden çok kural uyarsa en büyüğü (S1 = A); kategori alt kategoriyi kapsar (S2 = A); anahtar kapalıyken de uygulanır (D3)', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, brandId, branded, plain, branch, otherBranch } = await scenario();
    const base = { buyerId: buyer.businessId, branchId: branch };

    const all = await createDiscount(seller, { ...base, target: 'all', percent: '2' });
    expect(all.status, JSON.stringify(all.body)).toBe(201);
    expect(all.body).toMatchObject({
      target: 'all',
      percent: '2.00',
      state: 'active',
      validTo: null,
    });
    // Ürünler `cats.child` altında; kural üst kategoriye (S2 = A).
    const category = await createDiscount(seller, {
      ...base,
      target: 'category',
      categoryId: cats.root,
      percent: '3',
    });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const brand = await createDiscount(seller, { ...base, target: 'brand', brandId, percent: '5' });
    expect(brand.status, JSON.stringify(brand.body)).toBe(201);
    expect(brand.body).toMatchObject({ brandId, brandName: expect.any(String) as string });

    // Markalı ürün: 2, 3, 5 uyar → 5; 20 × 0.95 = 19.
    expect(await explain(seller, buyer, branded, branch)).toMatchObject({
      source: 'default_list',
      unitPrice: { amount: '20.0000' },
      branchDiscountPercent: '5.00',
      finalUnitPrice: { amount: '19.0000' },
    });
    // Markasız ürün: 2, 3 uyar → 3.
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: '3.00',
      finalUnitPrice: { amount: '19.4000' },
    });
    // Başka şubede ve şubesiz bakışta indirim yok.
    expect(await explain(seller, buyer, plain, otherBranch)).toMatchObject({
      branchDiscountPercent: null,
    });
    expect(await explain(seller, buyer, plain)).toMatchObject({ branchDiscountPercent: null });
    expect(await browsePrice(buyer, branch, branded)).toMatchObject({
      source: 'default_list',
      branchDiscountPercent: '5.00',
      finalUnitPrice: { amount: '19.0000' },
    });
    expect(await browsePrice(buyer, otherBranch, branded)).toMatchObject({
      branchDiscountPercent: null,
    });

    const list = await (
      await as(seller)
    ).get(`/api/v1/branch-discounts?buyerId=${buyer.businessId}`);
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect((list.body as { items: DiscountJson[] }).items.map((row) => row.target).sort()).toEqual([
      'all',
      'brand',
      'category',
    ]);
  });

  it('F3.8a-P8 kademe + şube indirimi: önce kademe, sonra şube indirimi (her adım 4 hane)', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, plain, branch } = await scenario();
    const tiers = await (
      await as(seller)
    ).put('/api/v1/tier-prices', {
      packagingId: plain,
      tiers: [{ minQty: '10', discountPercent: '3' }],
    });
    expect(tiers.status, JSON.stringify(tiers.body)).toBe(200);
    expect(
      (
        await createDiscount(seller, {
          buyerId: buyer.businessId,
          branchId: branch,
          target: 'all',
          percent: '2.5',
        })
      ).status,
    ).toBe(201);
    // 20 × 0.97 = 19.4; 19.4 × 0.975 = 18.915.
    expect(await explain(seller, buyer, plain, branch, '10')).toMatchObject({
      tierDiscountPercent: '3.00',
      branchDiscountPercent: '2.50',
      finalUnitPrice: { amount: '18.9150' },
    });
  });

  it('F3.8a-S4 tarihler: başlangıç günü yarın 00:00, bitiş günü dahil; geçmiş gün ve ters aralık 422', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, plain, branch } = await scenario();
    const base = { buyerId: buyer.businessId, branchId: branch };

    const today = await createDiscount(seller, {
      ...base,
      target: 'all',
      percent: '4',
      validFrom: '2026-11-10',
    });
    expect(today.status).toBe(422);
    expect(details(today)).toMatchObject({ validFrom: ['must_be_future_day'] });
    const reversed = await createDiscount(seller, {
      ...base,
      target: 'all',
      percent: '4',
      validFrom: '2026-11-12',
      validTo: '2026-11-11',
    });
    expect(reversed.status).toBe(422);
    expect(details(reversed)).toMatchObject({ validTo: ['before_valid_from'] });

    // Yarın (11 Kasım) başlar, yalnız o gün sürer.
    const scheduled = await createDiscount(seller, {
      ...base,
      target: 'all',
      percent: '4',
      validFrom: '2026-11-11',
      validTo: '2026-11-11',
    });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(201);
    expect(scheduled.body).toMatchObject({
      state: 'scheduled',
      validFrom: '2026-11-10T20:00:00.000Z',
      validTo: '2026-11-11T20:00:00.000Z',
    });
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: null,
    });
    clock.set(BAKU_0001);
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: '4.00',
      finalUnitPrice: { amount: '19.2000' },
    });
    clock.set(BAKU_NEXT_0001);
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: null,
    });
    const list = await (
      await as(seller)
    ).get(`/api/v1/branch-discounts?buyerId=${buyer.businessId}&branchId=${branch}`);
    expect((list.body as { items: DiscountJson[] }).items).toMatchObject([{ state: 'expired' }]);
  });

  it('F3.8a-UPD indirim değiştirilir (yüzde, bitiş) ve kaldırılır; audit önce/sonra', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, plain, branch } = await scenario();
    const created = await createDiscount(seller, {
      buyerId: buyer.businessId,
      branchId: branch,
      target: 'all',
      percent: '2',
    });
    const id = (created.body as DiscountJson).id;
    const updated = await (
      await as(seller)
    ).patch(`/api/v1/branch-discounts/${id}`, { percent: '6', validTo: '2026-11-30' });
    expect(updated.status, JSON.stringify(updated.body)).toBe(200);
    expect(updated.body).toMatchObject({ percent: '6.00', validTo: '2026-11-30T20:00:00.000Z' });
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: '6.00',
    });
    const open = await (
      await as(seller)
    ).patch(`/api/v1/branch-discounts/${id}`, { validTo: null });
    expect(open.body).toMatchObject({ validTo: null });

    const removed = await (await as(seller)).del(`/api/v1/branch-discounts/${id}`);
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      branchDiscountPercent: null,
    });
    expect((await (await as(seller)).del(`/api/v1/branch-discounts/${id}`)).status).toBe(404);
    const audits = await platformRows<{ action: string }>(
      `select action from audit_logs where target_id = $1`,
      [id],
    );
    expect(audits.map((row) => row.action).sort()).toEqual([
      'branch_discount.created',
      'branch_discount.removed',
      'branch_discount.updated',
      'branch_discount.updated',
    ]);
  });

  it('F3.8a-VAL doğrulama: tekrar kural, hedef kimliği, pasif/başka şube, bilinmeyen marka, yüzde sınırı; bağlantı yoksa 404', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, branch } = await scenario();
    const base = { buyerId: buyer.businessId, branchId: branch };
    expect((await createDiscount(seller, { ...base, target: 'all', percent: '2' })).status).toBe(
      201,
    );
    const duplicate = await createDiscount(seller, { ...base, target: 'all', percent: '3' });
    expect(duplicate.status).toBe(422);
    expect(details(duplicate)).toMatchObject({ target: ['duplicate'] });

    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{ ...base, target: 'brand', percent: '2' }, { brandId: ['required'] }],
      [
        { ...base, target: 'all', categoryId: cats.root, percent: '2' },
        { categoryId: ['not_allowed'] },
      ],
      [
        { ...base, target: 'brand', brandId: randomUUID(), percent: '2' },
        { brandId: ['not_found'] },
      ],
      [{ ...base, target: 'category', categoryId: cats.child, percent: '0' }, {}],
      [{ ...base, target: 'category', categoryId: cats.child, percent: '100.01' }, {}],
      [
        { ...base, branchId: await newBranch(buyer, 'inactive'), target: 'all', percent: '2' },
        { branchId: ['inactive'] },
      ],
      [
        {
          ...base,
          branchId: await newBranch(await newBuyer(region)),
          target: 'all',
          percent: '2',
        },
        { branchId: ['not_found'] },
      ],
    ];
    for (const [body, expected] of cases) {
      const res = await createDiscount(seller, body);
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(code(res)).toBe('VALIDATION_FAILED');
      expect(details(res)).toMatchObject(expected);
    }
    // %100 sınırda geçerli (0 < x ≤ 100).
    expect(
      (
        await createDiscount(seller, {
          ...base,
          target: 'category',
          categoryId: cats.child,
          percent: '100',
        })
      ).status,
    ).toBe(201);

    const stranger = await newBuyer(region);
    const noConnection = await createDiscount(seller, {
      buyerId: stranger.businessId,
      branchId: await newBranch(stranger),
      target: 'all',
      percent: '2',
    });
    expect(noConnection.status).toBe(404);
  });

  it('F3.8a-ENT plan hakkı yoksa (S3 = A) anahtar açılamaz, şube fiyatı ve indirim yazılamaz/değişmez; var olanlar çalışır ve silinebilir (S5 = A)', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, connectionId, plain, branch } = await scenario();
    expect((await enableBranchPricing(seller, connectionId)).status).toBe(200);
    expect((await setBranchPrice(seller, buyer, branch, plain, '15')).status).toBe(200);
    const created = await createDiscount(seller, {
      buyerId: buyer.businessId,
      branchId: branch,
      target: 'all',
      percent: '10',
    });
    const id = (created.body as DiscountJson).id;

    await denyBranchPricing(seller);
    const summary = await (
      await as(seller)
    ).get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`);
    expect(summary.body).toMatchObject({ entitled: false, branchPricingEnabled: true });

    // Var olanlar çalışır: 15 × 0.9 = 13.5.
    expect(await explain(seller, buyer, plain, branch)).toMatchObject({
      source: 'branch_price',
      finalUnitPrice: { amount: '13.5000' },
    });
    const denied = [
      await setBranchPrice(seller, buyer, branch, plain, '14'),
      await createDiscount(seller, {
        buyerId: buyer.businessId,
        branchId: branch,
        target: 'category',
        categoryId: cats.root,
        percent: '3',
      }),
      await (await as(seller)).patch(`/api/v1/branch-discounts/${id}`, { percent: '11' }),
    ];
    for (const res of denied) {
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(res.body).toMatchObject({
        code: 'ENTITLEMENT_LIMIT_REACHED',
        details: { key: 'feature.branch_pricing' },
      });
    }
    // Kapatmak serbest, yeniden açmak hak ister.
    expect((await enableBranchPricing(seller, connectionId, false)).status).toBe(200);
    const reopen = await enableBranchPricing(seller, connectionId);
    expect(reopen.status).toBe(403);
    expect(code(reopen)).toBe('ENTITLEMENT_LIMIT_REACHED');
    // Kaldırma hak istemez.
    expect((await (await as(seller)).del(`/api/v1/branch-discounts/${id}`)).status).toBe(200);
  });

  it('F3.8a-R31 şube özeti yalnız aktif bağlantıda, yalnız ad/bölge/durum; temsilci yalnız atandığı müşteri; perakendeci 403', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, connectionId, branch, otherBranch } = await scenario();
    const res = await (await as(seller)).get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as { branches: Record<string, unknown>[] };
    expect(body).toMatchObject({ branchPricingEnabled: false, entitled: true });
    expect(body.branches.map((row) => row.id).sort()).toEqual([branch, otherBranch].sort());
    for (const row of body.branches) {
      expect(Object.keys(row).sort()).toEqual(['id', 'name', 'regionId', 'status']);
    }

    const rep = await addMember(seller.businessId, 'seller_sales_rep');
    const repView = await (
      await as(seller, rep.userId)
    ).get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`);
    expect(repView.status).toBe(404);
    await (
      await as(seller)
    ).patch(`/api/v1/connections/${connectionId}/terms`, {
      salesRepMembershipId: rep.membershipId,
    });
    const assigned = await (
      await as(seller, rep.userId)
    ).get(`/api/v1/branch-discounts?buyerId=${buyer.businessId}`);
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
    // Temsilci yazamaz (`pricing.manage` yok).
    expect(
      (
        await (
          await as(seller, rep.userId)
        ).post('/api/v1/branch-discounts', {
          buyerId: buyer.businessId,
          branchId: branch,
          target: 'all',
          percent: '2',
        })
      ).status,
    ).toBe(403);
    expect(
      (await (await as(buyer)).get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`)).status,
    ).toBe(403);

    // Bağlantı biterse şubeler görünmez (404).
    await businessRows(
      seller.businessId,
      `update connections set status = 'cancelled', ended_at = now(), ended_by_side = 'seller',
              end_reason = 'other', ended_by_user_id = $2 where id = $1`,
      [connectionId, seller.admin.userId],
    );
    expect(
      (await (await as(seller)).get(`/api/v1/branch-pricing?buyerId=${buyer.businessId}`)).status,
    ).toBe(404);
  });

  it('F3.8a-R40 arşivlenen perakendecinin şube fiyatları ve şube indirimleri silinir; başka perakendecininki kalır', async () => {
    clock.set(BAKU_2359);
    const { seller, buyer, connectionId, plain, branch } = await scenario();
    const other = await newBuyer(region);
    const otherConnection = await activeConnection(seller, other, BAKU_2359);
    const otherBranch = await newBranch(other);
    for (const [who, connection, branchId] of [
      [buyer, connectionId, branch],
      [other, otherConnection, otherBranch],
    ] as const) {
      await enableBranchPricing(seller, connection);
      expect((await setBranchPrice(seller, who, branchId, plain, '15')).status).toBe(200);
      expect(
        (
          await createDiscount(seller, {
            buyerId: who.businessId,
            branchId,
            target: 'all',
            percent: '2',
          })
        ).status,
      ).toBe(201);
    }

    await platformRows(`update businesses set status = 'archived' where id = $1`, [
      buyer.businessId,
    ]);
    const prices = await platformRows<{ buyer_id: string }>(
      `select buyer_id from customer_prices where seller_id = $1`,
      [seller.businessId],
    );
    const discounts = await platformRows<{ buyer_id: string }>(
      `select buyer_id from branch_discounts where seller_id = $1`,
      [seller.businessId],
    );
    expect(prices.map((row) => row.buyer_id)).toEqual([other.businessId]);
    expect(discounts.map((row) => row.buyer_id)).toEqual([other.businessId]);
    // Arşivli perakendeciye yazım veritabanında da reddedilir (0040 bekçisi).
    await expect(
      businessRows(
        seller.businessId,
        `insert into branch_discounts (id, seller_id, buyer_id, branch_id, target, percent, valid_from)
         values ($1, $2, $3, $4, 'all', 2, now())`,
        [randomUUID(), seller.businessId, buyer.businessId, branch],
      ),
    ).rejects.toMatchObject({ code: '55000' });
  });
});
