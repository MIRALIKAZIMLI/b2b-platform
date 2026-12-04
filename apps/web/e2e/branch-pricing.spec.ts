// F3.8b (web): şube fiyatı ve şube indirimi (US-036 AC1–AC2; S1–S5 = A). Müşterinin "Filiallar"
// sayfasında anahtar, şube seçici, indirim ekle / değiştir / sil; ürün kartında şube seçilip şube
// fiyatı yazılır ve açıklama şube indirimini ayrı gösterir. Fiyat hesabının kendisi F3.8a entegrasyon
// testlerinde. SHOTS verilirse ekran görüntüsü (yalnız yerel).
import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  addEntitlementOverride,
  addMembership,
  addSubscription,
  createActiveConnection,
  createBranch,
  createUser,
  loginThroughUi,
} from './fixtures';

test.describe.configure({ timeout: 180_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

async function sellerWithBranchedCustomer(entitled: boolean, extraCustomers = 0) {
  const id = randomUUID().replaceAll('-', '').slice(0, 8);
  const sellerAdmin = await createUser('az');
  const buyerAdmin = await createUser('az');
  const buyerName = `E2E Filiallı ${id}`;
  const { businessId: sellerId } = await addMembership(
    sellerAdmin.id,
    'seller_business_admin',
    `E2E Filial Topdan ${id}`,
  );
  const { businessId: buyerId } = await addMembership(
    buyerAdmin.id,
    'buyer_business_admin',
    buyerName,
  );
  await addSubscription(sellerId, 'pilot');
  if (!entitled) await addEntitlementOverride(sellerId, 'feature.branch_pricing', false);
  await addSubscription(buyerId, 'buyer_free');
  await createBranch(buyerId, `Mərkəz ${id}`);
  await createBranch(buyerId, `Gəncə ${id}`);
  // Liste `id desc` sıralı: hedef bağlantının kimliği en küçük, ek müşteriler önce görünür.
  await createActiveConnection(
    sellerId,
    buyerId,
    sellerAdmin.id,
    buyerAdmin.id,
    extraCustomers > 0 ? `00000000-0000-4000-8000-${id}0000` : undefined,
  );
  for (let index = 0; index < extraCustomers; index += 1) {
    const otherAdmin = await createUser('az');
    const { businessId: otherId } = await addMembership(
      otherAdmin.id,
      'buyer_business_admin',
      `E2E Digər ${id} ${String(index)}`,
    );
    await addSubscription(otherId, 'buyer_free');
    await createActiveConnection(sellerId, otherId, sellerAdmin.id, otherAdmin.id);
  }
  return { id, sellerAdmin, buyerId, buyerName };
}

test('F3.8b-AC1 F3.8b-AC2 filial səhifəsində açar və endirim; məhsul kartında filial qiyməti', async ({
  page,
}) => {
  const { id, sellerAdmin, buyerId, buyerName } = await sellerWithBranchedCustomer(true);
  await loginThroughUi(page, 'az', sellerAdmin.phone);
  await page.waitForURL('**/az/seller');

  // Standart liste ve ürün (liste fiyatı 10).
  await page.goto('/az/seller/prices');
  await page.getByRole('button', { name: 'Yeni siyahı' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#price-list-name').fill('Əsas');
  await dialog.locator('#price-list-vat-rate').fill('18');
  await dialog.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByText('«Əsas» yadda saxlanıldı.')).toBeVisible();

  await page.goto('/az/seller/products/new');
  const form = page.getByTestId('product-form');
  await form.locator('input[name="sku"]').fill(`BRP-${id}`);
  await form.locator('input[name="name.az"]').fill(`Un ${id}`);
  await form.locator('#product-category').selectOption({ index: 1 });
  await form.locator('input[name="variants.0.sku"]').fill(`BRP-${id}-1`);
  await page.getByRole('button', { name: 'Qaralama kimi saxla' }).click();
  await page.waitForURL(/\/az\/seller\/products\/[0-9a-f-]{36}\?created=1$/);
  const productUrl = page.url();
  const priceRow = page.getByTestId('price-row').first();
  await priceRow.getByRole('textbox').fill('10');
  await page.getByTestId('price-save').click();
  await expect(priceRow.getByTestId('price-current')).toHaveText('İndi: 10.00 AZN');

  // Müşteriler listesinden "Filiallar"; anahtar kapalı, iki şube.
  await page.goto('/az/seller/customers');
  const customer = page.getByRole('listitem').filter({ hasText: buyerName });
  await customer.getByTestId('customer-branches-link').click();
  await page.waitForURL(`**/az/seller/customers/${buyerId}/branches`);
  await expect(page.getByText(buyerName)).toBeVisible();
  const toggle = page.getByTestId('branch-pricing-switch');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('branch-pill')).toHaveCount(2);
  await expect(page.getByTestId('branch-discounts-empty')).toBeVisible();
  await expect(page.getByTestId('branch-prices-disabled')).toBeVisible();
  await shot(page, '1-filial-sehifesi');

  // P5: anahtar açılır.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('branch-prices-disabled')).toBeHidden();

  // AC2: "Mərkəz" şubesine tüm ürünlere %5; ikinci kez aynı hedef → uyarı.
  await page
    .getByTestId('branch-pill')
    .filter({ hasText: `Mərkəz ${id}` })
    .click();
  await page.getByTestId('branch-discount-add').click();
  await page.locator('#branch-discount-percent').fill('5');
  await shot(page, '2-endirim-formu');
  await page.getByTestId('branch-discount-create').click();
  const discount = page.getByTestId('branch-discount-row').first();
  await expect(discount.getByTestId('branch-discount-percent')).toHaveText('−5%');
  await expect(discount).toContainText('Bütün məhsullar');
  await expect(discount).toContainText('Aktiv');

  await page.getByTestId('branch-discount-add').click();
  await page.locator('#branch-discount-percent').fill('3');
  await page.getByTestId('branch-discount-create').click();
  await expect(page.getByText('Bu filialda eyni hədəf üçün endirim artıq var')).toBeVisible();
  await page.getByTestId('branch-discount-form').getByRole('button', { name: 'Ləğv et' }).click();

  // Yüzde değiştirilir (7,5 → 7.5).
  await discount.getByRole('button', { name: 'Dəyiş' }).click();
  await discount.locator('input[inputmode="decimal"]').fill('7,5');
  await discount.getByTestId('branch-discount-save').click();
  await expect(discount.getByTestId('branch-discount-percent')).toHaveText('−7.5%');
  await shot(page, '3-endirim-listesi');

  // Ürün kartı: müşteri + şube seçilir; açıklamada şube indirimi ayrı; şube fiyatı yazılır.
  await page.goto(productUrl.replace('?created=1', ''));
  await page.locator('#price-explain-buyer').selectOption({ label: buyerName });
  const explain = priceRow.getByTestId('price-explain');
  await expect(explain).toHaveAttribute('data-source', 'default_list');
  await expect(priceRow.getByTestId('price-explain-branch-discount')).toBeHidden();
  await page.locator('#price-explain-branch').selectOption({ label: `Mərkəz ${id}` });
  await expect(priceRow.getByTestId('price-explain-branch-discount')).toContainText('−7.5%');
  await expect(explain).toContainText('9.25 AZN');
  const inline = priceRow.getByTestId('customer-price-inline');
  await inline.getByRole('textbox').fill('8');
  await inline.getByRole('button', { name: 'Filiala saxla' }).click();
  await expect(inline.getByText('Filial qiyməti saxlanıldı')).toBeVisible();
  await expect(explain).toHaveAttribute('data-source', 'branch_price');
  await expect(explain).toContainText('7.40 AZN');
  await priceRow.scrollIntoViewIfNeeded();
  await shot(page, '4-mehsul-karti-filial');

  // Şubesiz bakış etkilenmez.
  await page.locator('#price-explain-branch').selectOption({ label: 'Filialsız (ümumi)' });
  await expect(explain).toHaveAttribute('data-source', 'default_list');

  // Şube sayfası: şube fiyatı listede; anahtar kapanınca not (P4); indirim silinir.
  await page.goto(`/az/seller/customers/${buyerId}/branches`);
  await page
    .getByTestId('branch-pill')
    .filter({ hasText: `Mərkəz ${id}` })
    .click();
  await expect(page.getByTestId('customer-price-row').first()).toContainText(`BRP-${id}-1`);
  await page.getByTestId('branch-pricing-switch').click();
  await expect(page.getByTestId('branch-pricing-switch')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('branch-prices-disabled')).toBeVisible();
  await expect(page.getByTestId('customer-price-row')).toHaveCount(1);

  const row = page.getByTestId('branch-discount-row').first();
  await row.getByRole('button', { name: 'Sil' }).click();
  await row.getByTestId('branch-discount-remove-confirm').click();
  await expect(page.getByTestId('branch-discounts-empty')).toBeVisible();

  // Dar ekran.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId('branch-pill')).toHaveCount(2);
  await shot(page, '5-dar-ekran');
});

test('F3.8b-S5 planda hak yoksa şerit; açar ve ekleme kapalı', async ({ page }) => {
  const { sellerAdmin, buyerId } = await sellerWithBranchedCustomer(false);
  await loginThroughUi(page, 'az', sellerAdmin.phone);
  await page.waitForURL('**/az/seller');
  await page.goto(`/az/seller/customers/${buyerId}/branches`);
  await expect(page.getByTestId('branch-pricing-not-entitled')).toBeVisible();
  await expect(page.getByTestId('branch-pricing-switch')).toBeDisabled();
  await expect(page.getByTestId('branch-discount-add')).toHaveCount(0);
  await shot(page, '6-hak-yok');
});

test('F3.8b-M1 21. müşteride de bağlantı bulunur, anahtar çalışır (Müfettiş #103)', async ({
  page,
}) => {
  const { sellerAdmin, buyerId, buyerName } = await sellerWithBranchedCustomer(true, 20);
  await loginThroughUi(page, 'az', sellerAdmin.phone);
  await page.waitForURL('**/az/seller');
  await page.goto(`/az/seller/customers/${buyerId}/branches`);
  await expect(page.getByText(buyerName)).toBeVisible();
  const toggle = page.getByTestId('branch-pricing-switch');
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
});
