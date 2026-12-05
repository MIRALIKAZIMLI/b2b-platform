// F4.1b (web): perakendecinin şube sepeti (US-040 AC1–AC4; S1 = B, S4 = A, S5 = A, S7 = A).
// İki toptancıdan ürün kartıyla "Səbətə at" → sepet toptancıya göre gruplu; en az tutar ve kredi
// limiti uyarıları; elle miktar ve "+ / −"; satır silme; boş sepet. Fiyat değişimi, kademe, yuvarlama
// ve satır durumları F4.1a entegrasyon ve F4.1b render testlerinde. SHOTS verilirse ekran görüntüsü.
import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  addMembership,
  addSubscription,
  createActiveConnection,
  createBranch,
  createSellerProfile,
  createUser,
  loginThroughUi,
  setCartTerms,
} from './fixtures';

test.describe.configure({ timeout: 240_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

/** Toptancı: varsayılan liste + fiyatlı, yayında bir ürün (web formuyla, E2E-05 ile aynı yol). */
async function sellerWithProduct(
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

test('F4.1b-AC1 F4.1b-AC2 F4.1b-AC3: ürün kartından sepete; toptancıya göre gruplu sepet, uyarılar, miktar ve silme', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const sellerA = await createUser('az');
  const sellerB = await createUser('az');
  const buyerAdmin = await createUser('az');
  const { businessId: aId } = await addMembership(
    sellerA.id,
    'seller_business_admin',
    `E2E Bakı Topdan ${id}`,
  );
  const { businessId: bId } = await addMembership(
    sellerB.id,
    'seller_business_admin',
    `E2E Gəncə Ərzaq ${id}`,
  );
  const { businessId: buyerId } = await addMembership(
    buyerAdmin.id,
    'buyer_business_admin',
    `E2E Market ${id}`,
  );
  for (const [seller, admin] of [
    [aId, sellerA.id],
    [bId, sellerB.id],
  ] as const) {
    await addSubscription(seller, 'pilot');
    await createSellerProfile(seller);
    await createActiveConnection(seller, buyerId, admin, buyerAdmin.id);
  }
  await addSubscription(buyerId, 'buyer_free');
  await createBranch(buyerId, 'Mərkəz');
  await setCartTerms(aId, buyerId, { minOrderAmount: '100' });
  await setCartTerms(bId, buyerId, { creditLimit: '20' });

  await sellerWithProduct(browser, sellerA.phone, `SMP-${id}`, `Şampun ${id}`, '10');
  await sellerWithProduct(browser, sellerB.phone, `KRM-${id}`, `Krem ${id}`, '12');

  // S7 = A: İşletme Admini sepeti kullanır. Ürün kartından ekleme; ikinci tık "+" ile.
  const page = await browser.newPage();
  await loginThroughUi(page, 'az', buyerAdmin.phone);
  await page.waitForURL('**/az/buyer');
  await page.goto('/az/buyer/products');
  const shampoo = page.getByTestId('browse-card').filter({ hasText: `Şampun ${id}` });
  const cream = page.getByTestId('browse-card').filter({ hasText: `Krem ${id}` });
  await shampoo.getByRole('button', { name: 'Səbətə at' }).click();
  await expect(shampoo.getByRole('textbox')).toHaveValue('1');
  await shampoo.getByRole('button', { name: 'Artır' }).click();
  await expect(shampoo.getByRole('textbox')).toHaveValue('2');
  await cream.getByRole('button', { name: 'Səbətə at' }).click();
  await expect(cream.getByRole('textbox')).toHaveValue('1');
  await expect(page.getByTestId('browse-cart-link')).toContainText('2');
  await shot(page, '1-urunler-sepete-ekle-az');

  // AC2: iki grup; A en az tutarın altında (20 < 100), B kredi limitinde (12 ≤ 20, uyarı yok).
  await page.getByTestId('browse-cart-link').click();
  await page.waitForURL(/\/az\/buyer\/cart\?branch=/);
  const groups = page.getByTestId('cart-group');
  await expect(groups).toHaveCount(2);
  const groupA = groups.filter({ hasText: `E2E Bakı Topdan ${id}` });
  const groupB = groups.filter({ hasText: `E2E Gəncə Ərzaq ${id}` });
  await expect(groupA.getByTestId('cart-below-minimum')).toBeVisible();
  await expect(groupA.getByTestId('cart-group-totals')).toContainText(/20[.,]00/);
  await expect(groupA).toContainText('Əlavə etdi:');
  await expect(groupB.getByTestId('cart-credit-limit')).toHaveCount(0);

  // S4 = A: B'de 2 × 12 = 24 > 20 → kredi limiti uyarısı.
  await groupB.getByRole('button', { name: 'Artır' }).click();
  await expect(groupB.getByRole('textbox')).toHaveValue('2');
  await expect(groupB.getByTestId('cart-credit-limit')).toBeVisible();
  await expect(page.getByTestId('cart-summary')).toContainText('2 qrupda');
  await shot(page, '2-sepet-uyarilar-az');

  // AC3: elle miktar (15 × 10 = 150 ≥ 100) → en az tutar uyarısı kalkar.
  await groupA.getByRole('textbox').fill('15');
  await groupA.getByRole('textbox').press('Enter');
  await expect(groupA.getByTestId('cart-group-totals')).toContainText(/150[.,]00/);
  await expect(groupA.getByTestId('cart-below-minimum')).toHaveCount(0);
  await shot(page, '3-sepet-elle-miktar-az');

  // Dar ekran.
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, '4-sepet-dar-ekran-az');
  await page.setViewportSize({ width: 1280, height: 800 });

  // Satır silme: grup kalmayınca kaybolur; sepet boşalınca boş durum.
  await groupB.getByRole('button', { name: `Səbətdən sil: Krem ${id}` }).click();
  await expect(groups).toHaveCount(1);
  await groupA.getByRole('button', { name: `Səbətdən sil: Şampun ${id}` }).click();
  await expect(page.getByText('Səbət boşdur')).toBeVisible();
  await shot(page, '5-bos-sepet-az');

  // Menü: "Səbət" hazır (cart.edit) ve sepet sayfasına gider.
  await page.goto('/az/buyer');
  await page.getByRole('link', { name: 'Səbət' }).first().click();
  await page.waitForURL('**/az/buyer/cart');
  await expect(page.getByText('Səbət boşdur')).toBeVisible();
  await page.close();
});
