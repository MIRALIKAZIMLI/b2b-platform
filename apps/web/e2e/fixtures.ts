// Uçtan uca test yardımcıları (F1.13a): test kullanıcısı (migrator, platform bağlamı; users FORCE
// RLS) ve mock SMS kutusundan kod okuma (`/api/v1/dev/sms-outbox`, yalnız local/test).
// F2.1b: platform ekibi kullanıcısı + TOTP kurulumu, test bölgesi, SMS'teki aktivasyon bağlantısı.
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import pg from 'pg';

export const API_URL = process.env.API_URL ?? 'http://localhost:3000';

async function withMigrator<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_MIGRATOR_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export function randomPhone(): string {
  return `+99455${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;
}

/** Biçimce geçerli VÖEN (10 rakam, son hane 1 = tüzel kişi). */
export function randomVoen(): string {
  return `${randomInt(0, 1_000_000_000).toString().padStart(9, '0')}1`;
}

export async function createUser(
  preferred: string | null = null,
): Promise<{ id: string; phone: string }> {
  const id = randomUUID();
  const phone = randomPhone();
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into users (id, phone_e164, full_name, preferred_language, status)
       values ($1, $2, 'E2E', $3, 'active')`,
      [id, phone, preferred],
    );
    await client.query('commit');
  });
  return { id, phone };
}

export async function preferredLanguage(userId: string): Promise<string | null> {
  return await withMigrator(async (client) => {
    const result = await client.query<{ preferred_language: string | null }>(
      'select preferred_language from users where id = $1',
      [userId],
    );
    return result.rows[0]?.preferred_language ?? null;
  });
}

/**
 * Kullanıcıya üyelik (F1.13b): yeni işletme + onaylı yetenek + şablondan rol (izinler kopyalanır) +
 * aynı kodlu unvan. Seed'deki rol şablonları kullanılır (c4 §5). Platform bağlamında, migrator ile.
 */
export async function addMembership(
  userId: string,
  templateCode: string,
  businessName: string,
): Promise<{ businessId: string }> {
  const businessId = randomUUID();
  const roleId = randomUUID();
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    const region = await client.query<{ id: string }>(
      `insert into regions (country_code, parent_id, type, name)
       values ('AZ', null, 'city', '{"az": "E2E"}'::jsonb) returning id`,
    );
    const template = await client.query<{ id: string; capability: string; job_title_id: string }>(
      `select t.id, t.capability, j.id as job_title_id
         from role_templates t join job_titles j on j.role_template_id = t.id and j.code = t.code
        where t.code = $1`,
      [templateCode],
    );
    const row = template.rows[0];
    if (row === undefined) throw new Error(`rol şablonu yok: ${templateCode}`);
    await client.query(
      `insert into businesses (id, legal_name, country_code, region_id, timezone, created_via)
       values ($1, $2, 'AZ', $3, 'Asia/Baku', 'self_signup')`,
      [businessId, businessName, region.rows[0]?.id],
    );
    await client.query(
      `insert into business_capabilities (business_id, capability, status)
       values ($1, $2, 'approved')`,
      [businessId, row.capability],
    );
    await client.query(
      `insert into roles (id, business_id, name, capability, is_business_admin, source_template_id)
       select $1, $2, name, capability, is_business_admin, id from role_templates where id = $3`,
      [roleId, businessId, row.id],
    );
    await client.query(
      `insert into role_permissions (role_id, permission_code, scope)
       select $1, permission_code, default_scope from role_template_permissions
        where template_id = $2`,
      [roleId, row.id],
    );
    await client.query(
      `insert into memberships (id, user_id, business_id, role_id, job_title_id)
       values ($1, $2, $3, $4, $5)`,
      [randomUUID(), userId, businessId, roleId, row.job_title_id],
    );
    await client.query('commit');
  });
  return { businessId };
}

/** İşletmeye etkin abonelik (F2.7b: `users.max` hak sınırı plandan; `pilot` / `buyer_free`). */
export async function addSubscription(businessId: string, planCode: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into subscriptions
         (id, business_id, plan_id, status, current_period_start, current_period_end)
       select $1, $2, id, 'active', current_date, current_date + 30 from plans where code = $3`,
      [randomUUID(), businessId, planCode],
    );
    await client.query('commit');
  });
}

/**
 * İşletmeye şablondan ek rol (F2.7b): izinler kopyalanır. `addMembership` işletmeyi doğrudan SQL ile
 * açtığı için uygulamanın açılışta yaptığı tüm şablon kopyası (F2.7c) burada yoktur.
 */
export async function addRoleFromTemplate(businessId: string, templateCode: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    const roleId = randomUUID();
    // F2.8: aynı şablonun ikinci kopyası açılamaz (roles_business_template_copy_uq); varsa atlanır.
    const created = await client.query(
      `insert into roles (id, business_id, name, capability, is_business_admin, source_template_id)
       select $1, $2, name, capability, is_business_admin, id from role_templates where code = $3
       on conflict (business_id, source_template_id)
         where source_template_id is not null and not is_custom do nothing`,
      [roleId, businessId, templateCode],
    );
    if ((created.rowCount ?? 0) > 0) {
      await client.query(
        `insert into role_permissions (role_id, permission_code, scope)
         select $1, p.permission_code, p.default_scope
           from role_template_permissions p join role_templates t on t.id = p.template_id
          where t.code = $2`,
        [roleId, templateCode],
      );
    }
    await client.query('commit');
  });
}

/**
 * F2.5b S1: işletmeye admin olmayan şube yöneticisi. `buyer_branch_admin` izinlerine ek olarak
 * `team.manage` ve `business.manage` taşıyan özel rol; üyelik adı verilen şubeye bağlanır.
 */
export async function addBranchManager(
  userId: string,
  businessId: string,
  branchName: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    const roleId = randomUUID();
    const template = await client.query<{ id: string; job_title_id: string }>(
      `select t.id, j.id as job_title_id
         from role_templates t join job_titles j on j.role_template_id = t.id and j.code = t.code
        where t.code = 'buyer_branch_admin'`,
    );
    const branch = await client.query<{ id: string }>(
      `select id from branches where business_id = $1 and name = $2`,
      [businessId, branchName],
    );
    const row = template.rows[0];
    const branchId = branch.rows[0]?.id;
    if (row === undefined || branchId === undefined) throw new Error('şablon veya şube yok');
    await client.query(
      `insert into roles (id, business_id, name, capability, is_business_admin, source_template_id, is_custom)
       values ($1, $2, '{"az": "E2E filial müdiri"}'::jsonb, 'buyer', false, $3, true)`,
      [roleId, businessId, row.id],
    );
    await client.query(
      `insert into role_permissions (role_id, permission_code, scope)
       select $1::uuid, permission_code, default_scope from role_template_permissions where template_id = $2
       union all select $1::uuid, 'team.manage', 'all'
       union all select $1::uuid, 'business.manage', 'all'`,
      [roleId, row.id],
    );
    await client.query(
      `insert into memberships (id, user_id, business_id, role_id, job_title_id, branch_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), userId, businessId, roleId, row.job_title_id, branchId],
    );
    await client.query('commit');
  });
}

/** Platform ekibi kullanıcısı (`platform_staff` S tablosu). TOTP girişte kurulur. */
export async function createPlatformStaff(role: string): Promise<{ id: string; phone: string }> {
  const user = await createUser();
  await withMigrator(async (client) => {
    await client.query('insert into platform_staff (user_id, role) values ($1, $2)', [
      user.id,
      role,
    ]);
  });
  return user;
}

/** Test bölgesi (şehir): adı benzersiz, formda seçilir. */
export async function createRegion(): Promise<{ id: string; name: string }> {
  const name = `E2E şəhər ${randomUUID().slice(0, 8)}`;
  const id = await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    const result = await client.query<{ id: string }>(
      `insert into regions (country_code, parent_id, type, name)
       values ('AZ', null, 'city', jsonb_build_object('az', $1::text)) returning id`,
      [name],
    );
    await client.query('commit');
    return result.rows[0]?.id ?? '';
  });
  return { id, name };
}

async function smsBodies(request: APIRequestContext, phone: string): Promise<string[]> {
  const response = await request.get(`${API_URL}/api/v1/dev/sms-outbox`, { params: { phone } });
  expect(response.ok()).toBe(true);
  const json = (await response.json()) as { items: { body: string }[] };
  return json.items.map((item) => item.body);
}

async function latestCode(request: APIRequestContext, phone: string): Promise<string> {
  const [latest] = await smsBodies(request, phone);
  return /\b(\d{6})\b/.exec(latest ?? '')?.[1] ?? '';
}

/** Son aktivasyon SMS'indeki bağlantının yolu (`/<dil>/activate?token=…`; web köküne göre). */
export async function latestActivationPath(
  request: APIRequestContext,
  phone: string,
): Promise<string> {
  const body = (await smsBodies(request, phone)).find((text) => text.includes('/activate?token='));
  const link = /(https?:\/\/\S+\/activate\?token=[^\s]+)/.exec(body ?? '')?.[1];
  expect(link, 'aktivasyon SMS bağlantısı').toBeDefined();
  const url = new URL(link ?? '');
  return `${url.pathname}${url.search}`;
}

/** RFC 6238 TOTP (SHA-1, 6 hane, 30 sn); `offsetSteps` sonraki adımın kodu için. */
export function totpCode(base32Secret: string, offsetSteps = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of base32Secret.replace(/=+$/, '').toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offsetSteps));
  const hmac = createHmac('sha1', bytes).update(counter).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const value = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, '0');
}

/** Ekrandaki telefon → SMS kodu adımları (giriş formu hangi sayfada olursa). */
export async function completeOtpLogin(page: Page, phone: string): Promise<void> {
  await page.locator('input[name="phone"]').fill(phone);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  const code = await latestCode(page.request, phone);
  await page.locator('input[name="code"]').fill(code);
  await page.locator('button[type="submit"]').click();
}

/** Giriş ekranında telefon → SMS kodu; oturum açılınca dönen adres beklenir. */
export async function loginThroughUi(page: Page, locale: string, phone: string): Promise<void> {
  await page.goto(`/${locale}/login`);
  await completeOtpLogin(page, phone);
}

/**
 * Platform ekibi girişi (US-002): SMS kodu → TOTP kurulumu (ekrandaki anahtarla) → kurtarma
 * kodları → TOTP. Kurulum onayı bir adımı kullandığı için girişte sonraki adımın kodu girilir
 * (sunucu ±1 adım kabul eder, aynı adımı ikinci kez kabul etmez).
 */
export async function loginPlatformThroughUi(
  page: Page,
  locale: string,
  phone: string,
): Promise<void> {
  await loginThroughUi(page, locale, phone);
  const uri = await page.locator('form code').first().textContent();
  const secret = new URL(uri ?? '').searchParams.get('secret') ?? '';
  await page.locator('input[name="code"]').fill(totpCode(secret));
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('form li code').first()).toBeVisible();
  await page.locator('button[type="submit"]').click();
  await page.locator('input[name="code"]').fill(totpCode(secret, 1));
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(`**/${locale}/admin`);
}

/** Temsilciye (`assigned` kapsam) bölge atar (F2.13b E2E-04): dizin ve istek bu bölgeyle sınırlı. */
export async function assignMembershipRegion(
  userId: string,
  businessId: string,
  regionId: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into membership_regions (membership_id, region_id)
       select id, $3 from memberships where user_id = $1 and business_id = $2`,
      [userId, businessId, regionId],
    );
    await client.query('commit');
  });
}

/**
 * F2.15b: aktif bağlantı kurulumu (E2E-09). Bekçiler gereği istek satıcı bağlamında `pending`
 * eklenir, alıcı bağlamında `accepted` olur, bağlantıyı alıcı bağlamı ekler.
 */
export async function createActiveConnection(
  sellerId: string,
  buyerId: string,
  sentByUserId: string,
  respondedByUserId: string,
  /** F3.8b: liste `id desc` sıralı; küçük kimlik kaydı son sayfaya iter. */
  connectionId: string = randomUUID(),
): Promise<string> {
  const requestId = randomUUID();
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    await client.query(
      `insert into connection_requests
         (id, seller_id, buyer_id, sent_by_user_id, status, expires_at, seller_local_date)
       values ($1, $2, $3, $4, 'pending', now() + interval '14 days', current_date)`,
      [requestId, sellerId, buyerId, sentByUserId],
    );
    await client.query("select set_config('app.business_id', $1, true)", [buyerId]);
    await client.query(
      `update connection_requests
          set status = 'accepted', responded_at = now(), responded_by_user_id = $2
        where id = $1`,
      [requestId, respondedByUserId],
    );
    await client.query(
      `insert into connections (id, seller_id, buyer_id, request_id, status, started_at)
       select $1, seller_id, buyer_id, id, 'active', responded_at
         from connection_requests where id = $2`,
      [connectionId, requestId],
    );
    await client.query('commit');
  });
  return connectionId;
}

/** F2.18b: işletmeye VÖEN yazar (0016 tetikleyicisi hukuki tipi türetir; doğrulama boş kalır). */
export async function setBusinessVoen(businessId: string, voen: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query('update businesses set voen = $2 where id = $1', [businessId, voen]);
    await client.query('commit');
  });
}

/** F2.18b: işletme durumunu doğrudan yazar (ör. `dormant`; F2.17 gelene kadar başka yolu yok). */
export async function setBusinessStatus(businessId: string, status: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query('update businesses set status = $2 where id = $1', [businessId, status]);
    await client.query('commit');
  });
}

/**
 * Toptancının bekleyen marka talebi (F3.2b): `POST /catalog/brands` ile aynı satır (`requested`,
 * talep eden işletme ve kullanıcı); platform bağlamında, migrator ile.
 */
export async function createBrandRequest(
  businessId: string,
  userId: string,
  name: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into brands (id, name, status, requested_by_business_id, requested_by_user_id)
       values ($1, $2, 'requested', $3, $4)`,
      [randomUUID(), name, businessId, userId],
    );
    await client.query('commit');
  });
}

/** F3.3b: toptancının bekleyen marka talebini onaylar (admin ekranı F3.2b'de ayrıca denenir). */
export async function approveBrandRequest(name: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `update brands set status = 'active', decided_at = now()
        where name = $1 and status = 'requested'`,
      [name],
    );
    await client.query('commit');
  });
}

/**
 * F3.11b: varyanta "koli" satış birimi ekler (web formunda ambalaj adımı uzun; stok ekranı testi için
 * kestirme). Satıcı bağlamında (`app.business_id`) yazılır, RLS kiracı politikası geçerli.
 */
export async function addCasePackaging(
  sellerId: string,
  variantSku: string,
  baseQty: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    const result = await client.query(
      `insert into product_packaging (id, variant_id, seller_id, level, unit_code, base_qty, is_sales_unit)
       select $1, v.id, v.seller_id, 'case', 'XCT', $2, true
         from product_variants v where v.seller_id = $3 and v.sku = $4`,
      [randomUUID(), baseQty, sellerId, variantSku],
    );
    await client.query('commit');
    expect(result.rowCount).toBe(1);
  });
}

/**
 * F3.12b: bağlantıya fiyat listesi atar (müşteri koşulları ekranının kestirmesi; atama akışı F3.6b'de
 * denenir). Liste adıyla, satıcı bağlamında yazılır.
 */
export async function assignConnectionPriceList(
  sellerId: string,
  buyerId: string,
  listName: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    const result = await client.query(
      `update connections c set price_list_id = l.id
         from price_lists l
        where c.seller_id = $1 and c.buyer_id = $2 and c.status = 'active'
          and l.seller_id = c.seller_id and l.name = $3`,
      [sellerId, buyerId, listName],
    );
    await client.query('commit');
    expect(result.rowCount).toBe(1);
  });
}

/** F3.12b: perakendeciye aktif şube (ürün ekranı şube ister; şube ekranı branches.spec'te). */
export async function createBranch(businessId: string, name: string): Promise<string> {
  const id = randomUUID();
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [businessId]);
    await client.query(
      `insert into branches (id, business_id, name, address_line) values ($1, $2, $3, 'Ünvan')`,
      [id, businessId, name],
    );
    await client.query('commit');
  });
  return id;
}

/**
 * F3.12b: satıcı profili (gerçek akışta toptancı açılırken yazılır; `addMembership` yazmaz). Varsayılan
 * fiyat listesi `seller_profiles.default_price_list_id`'de tutulur; profil yoksa liste fiyatı çözülmez.
 */
export async function createSellerProfile(sellerId: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    await client.query(
      'insert into seller_profiles (business_id) values ($1) on conflict do nothing',
      [sellerId],
    );
    await client.query('commit');
  });
}

/** F3.8b: işletmeye plan hakkı istisnası (ör. `feature.branch_pricing` = false; platform bağlamı). */
export async function addEntitlementOverride(
  businessId: string,
  key: string,
  value: unknown,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into entitlement_overrides (business_id, key, value, reason)
       values ($1, $2, $3::jsonb, 'e2e')`,
      [businessId, key, JSON.stringify(value)],
    );
    await client.query('commit');
  });
}

/**
 * F4.1b: sepet uyarıları için toptancının en az sipariş tutarı (`seller_profiles`) ve bağlantının
 * kredi limiti (`connections`); `null` verilen alan değişmez. Profil `createSellerProfile` ile açık olmalı.
 */
export async function setCartTerms(
  sellerId: string,
  buyerId: string,
  terms: { minOrderAmount?: string; creditLimit?: string },
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    if (terms.minOrderAmount !== undefined) {
      await client.query(
        'update seller_profiles set min_order_amount = $2 where business_id = $1',
        [sellerId, terms.minOrderAmount],
      );
    }
    if (terms.creditLimit !== undefined) {
      await client.query(
        `update connections set credit_limit = $3
          where seller_id = $1 and buyer_id = $2 and status = 'active'`,
        [sellerId, buyerId, terms.creditLimit],
      );
    }
    await client.query('commit');
  });
}

/**
 * F4.1b: toptancı varsayılan liste + fiyatlı, yayında bir ürün (web formuyla, E2E-05 ile aynı yol).
 * F4.2b'de cart.spec'ten buraya taşındı (E2E-06 da kullanır).
 */
export async function sellerWithProduct(
  browser: Browser,
  phone: string,
  sku: string,
  name: string,
  price: string,
): Promise<void> {
  const page = await browser.newPage();
  await loginThroughUi(page, 'az', phone);
  await page.waitForURL('**/az/seller');
  await page.goto('/az/seller/prices');
  await page.getByRole('button', { name: 'Yeni siyahı' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#price-list-name').fill('Əsas');
  await dialog.locator('#price-list-vat-rate').fill('18');
  await dialog.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByText('«Əsas» yadda saxlanıldı.')).toBeVisible();

  await page.goto('/az/seller/products/new');
  const form = page.getByTestId('product-form');
  await form.locator('input[name="sku"]').fill(sku);
  await form.locator('input[name="name.az"]').fill(name);
  await form.locator('#product-category').selectOption({ index: 1 });
  await form.locator('input[name="variants.0.sku"]').fill(`${sku}-1`);
  await page.getByRole('button', { name: 'Qaralama kimi saxla' }).click();
  await page.waitForURL(/\/az\/seller\/products\/[0-9a-f-]{36}\?created=1$/);
  const priceRow = page.getByTestId('price-row').first();
  await priceRow.getByRole('textbox').fill(price);
  await page.getByTestId('price-save').click();
  await expect(priceRow.getByTestId('price-current')).toContainText(price);
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect(page.getByText('Satışda').first()).toBeVisible();
  await page.close();
}

/**
 * F4.2b: işletmeye şablondan (ör. `buyer_purchaser`) şubeye bağlı üye. Şablonun kopya rolü yoksa
 * açılır (izinler varsayılan kapsamıyla); üyelik adı verilen şubeye bağlanır. F4.6b: `branchId`
 * `null` = şubesiz üye (ör. toptancıya ikinci `seller_business_admin`).
 */
export async function addBranchMember(
  userId: string,
  businessId: string,
  templateCode: string,
  branchId: string | null,
): Promise<void> {
  await addRoleFromTemplate(businessId, templateCode);
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    const role = await client.query<{ role_id: string; job_title_id: string }>(
      `select r.id as role_id, j.id as job_title_id
         from roles r
         join role_templates t on t.id = r.source_template_id
         join job_titles j on j.role_template_id = t.id and j.code = t.code
        where r.business_id = $1 and t.code = $2 and not r.is_custom`,
      [businessId, templateCode],
    );
    const row = role.rows[0];
    if (row === undefined) throw new Error(`rol yok: ${templateCode}`);
    await client.query(
      `insert into memberships (id, user_id, business_id, role_id, job_title_id, branch_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), userId, businessId, row.role_id, row.job_title_id, branchId],
    );
    await client.query('commit');
  });
}

/** F4.2b: kullanıcının adı (onay şeridinde gönderen adı görünür). */
export async function setUserName(userId: string, fullName: string): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query('update users set full_name = $2 where id = $1', [userId, fullName]);
    await client.query('commit');
  });
}

/**
 * F4.6b: toptancıyı miktarlı stok moduna alır; varsayılan depo açar ve varyanta `qty` giriş hareketi
 * yazar (stok yalnız `stock_movements` ile değişir; tetikleyici `stock` satırını günceller).
 */
export async function setQuantityStock(
  sellerId: string,
  variantSku: string,
  qty: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    const warehouseId = randomUUID();
    await client.query(
      `insert into warehouses (id, business_id, name, is_default) values ($1, $2, 'Əsas anbar', true)`,
      [warehouseId, sellerId],
    );
    await client.query(
      `update seller_profiles set stock_mode = 'quantity', default_warehouse_id = $2
        where business_id = $1`,
      [sellerId, warehouseId],
    );
    const variant = await client.query<{ id: string }>(
      'select id from product_variants where seller_id = $1 and sku = $2',
      [sellerId, variantSku],
    );
    const variantId = variant.rows[0]?.id;
    if (variantId === undefined) throw new Error(`varyant yok: ${variantSku}`);
    await client.query(
      `insert into stock_movements
         (id, seller_id, warehouse_id, variant_id, type, on_hand_delta, created_at)
       values ($1, $2, $3, $4, 'receipt', $5, now())`,
      [randomUUID(), sellerId, warehouseId, variantId, qty],
    );
    await client.query('commit');
  });
}

/**
 * F5.1b: kargocunun "Yola çıktım"ı API ile (mobil ekran F5.1c'de). Kargocu oturumu SMS koduyla
 * verilen sayfada (giriş yapılmış) açık; açık teslimat `GET /deliveries/mine` ile bulunur, `POST /deliveries/{id}/depart` çağrılır.
 */
export async function courierDepart(page: Page, sellerBusinessId: string): Promise<void> {
  {
    const refreshed = await page.request.post('/api/v1/auth/refresh', {
      headers: { 'X-Client': 'web', 'X-Requested-With': 'fetch' },
      data: {},
    });
    const { accessToken } = (await refreshed.json()) as { accessToken: string };
    const headers = { Authorization: `Bearer ${accessToken}`, 'X-Business-Id': sellerBusinessId };
    const mine = await page.request.get('/api/v1/deliveries/mine', { headers });
    const list = (await mine.json()) as { items: { id: string }[] };
    const delivery = list.items[0];
    if (delivery === undefined) throw new Error('kargocunun açık teslimatı yok');
    const departed = await page.request.post(`/api/v1/deliveries/${delivery.id}/depart`, {
      headers,
      data: {},
    });
    if (!departed.ok()) throw new Error(`depart ${String(departed.status())}`);
  }
}

/** Verilen sayfanın (giriş yapılmış) oturumuyla API başlıkları (kargocu / perakendeci API çağrıları). */
async function apiHeaders(page: Page, businessId: string): Promise<Record<string, string>> {
  const refreshed = await page.request.post('/api/v1/auth/refresh', {
    headers: { 'X-Client': 'web', 'X-Requested-With': 'fetch' },
    data: {},
  });
  const { accessToken } = (await refreshed.json()) as { accessToken: string };
  return { Authorization: `Bearer ${accessToken}`, 'X-Business-Id': businessId };
}

/** Kargocunun açık (yoldaki) ilk teslimatının kimliği. */
async function courierOpenDeliveryId(page: Page, headers: Record<string, string>): Promise<string> {
  const mine = await page.request.get('/api/v1/deliveries/mine', { headers });
  const list = (await mine.json()) as { items: { id: string }[] };
  const delivery = list.items[0];
  if (delivery === undefined) throw new Error('kargocunun açık teslimatı yok');
  return delivery.id;
}

/**
 * F5.3b E2E-07: kargocunun "Teslim ettim"i API ile (mobil ekran F5.2b). Gövde boş: teslim anı sunucu
 * zamanı, konum ve fotoğraf yok (konum uyuşmazlığı toptancıda görünür).
 */
export async function courierDeliver(page: Page, sellerBusinessId: string): Promise<void> {
  const headers = await apiHeaders(page, sellerBusinessId);
  const id = await courierOpenDeliveryId(page, headers);
  const delivered = await page.request.post(`/api/v1/deliveries/${id}/delivered`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: {},
  });
  if (!delivered.ok()) throw new Error(`delivered ${String(delivered.status())}`);
}

/** F5.3b-AC4: kargocunun "Teslim edilemedi" kaydı (deneme) API ile; sipariş `shipped` kalır. */
export async function courierFail(page: Page, sellerBusinessId: string): Promise<void> {
  const headers = await apiHeaders(page, sellerBusinessId);
  const id = await courierOpenDeliveryId(page, headers);
  const failed = await page.request.post(`/api/v1/deliveries/${id}/failed`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { reason: 'closed' },
  });
  if (!failed.ok()) throw new Error(`failed ${String(failed.status())}`);
}

/** E2E-07: işletmenin cari bakiyeleri (`GET /ledger/balances`); verilen sayfa o işletmenin üyesi. */
export async function ledgerBalances(
  page: Page,
  businessId: string,
): Promise<{ currency: string; balance: string }[]> {
  const headers = await apiHeaders(page, businessId);
  const response = await page.request.get('/api/v1/ledger/balances', { headers });
  if (!response.ok()) throw new Error(`balances ${String(response.status())}`);
  const body = (await response.json()) as { items: { currency: string; balance: string }[] };
  return body.items;
}

/** F5.7b E2E-08: çiftin bağlantısına satış temsilcisi atar (temsilci kapsamı son bağlantıdan). */
export async function setConnectionSalesRep(
  sellerId: string,
  connectionId: string,
  repUserId: string,
): Promise<void> {
  await withMigrator(async (client) => {
    await client.query('begin');
    await client.query("select set_config('app.business_id', $1, true)", [sellerId]);
    await client.query(
      `update connections
          set sales_rep_membership_id = (select id from memberships
                                          where user_id = $2 and business_id = $3)
        where id = $1`,
      [connectionId, repUserId, sellerId],
    );
    await client.query('commit');
  });
}

/** F5.7b E2E-08: açılış bakiyesi (borç) API ile; verilen sayfa toptancının yetkili üyesi. */
export async function postOpeningDebit(
  page: Page,
  sellerId: string,
  buyerId: string,
  amount: string,
): Promise<void> {
  const headers = await apiHeaders(page, sellerId);
  const response = await page.request.post('/api/v1/ledger/opening-balances', {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { buyerId, currency: 'AZN', side: 'debit', amount, note: 'E2E açılış', dueDate: null },
  });
  if (!response.ok()) throw new Error(`opening ${String(response.status())}`);
}
