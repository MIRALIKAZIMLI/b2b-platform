// E2E-09 (web, F2.15b, kısmi): toptancı admini müşteri bağlantısını gerekçe + ikinci onayla iptal
// eder (US-025 AC1) → perakendecinin "Topdançılarım" ekranında bağlantı "Ləğv edilib", iptal eden
// "Qarşı tərəf" (gerekçe görünmez, K2 = A), yeniden bağlan / iptal düğmesi yok (US-025 AC6).
// F4.5 ikinci test: perakendeci gönderilmiş siparişini gerekçeyle iptal eder; toptancı bağlantıyı
// iptal edince açık (onaylanmamış) sipariş "Ləğv edilib" olur, sepet boşalır, ürünler kaybolur.
import { expect, type Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  addBranchMember,
  addMembership,
  addSubscription,
  createActiveConnection,
  createBranch,
  createSellerProfile,
  createUser,
  loginThroughUi,
  randomVoen,
  sellerWithProduct,
  setBusinessVoen,
} from './fixtures';

test('E2E-09 (kısmi): toptancı bağlantıyı iptal eder → perakendecide ləğv edilib', async ({
  browser,
}) => {
  const sellerAdmin = await createUser();
  const buyerAdmin = await createUser();
  const suffix = sellerAdmin.phone.slice(-5);
  const sellerName = `E2E Topdan ${suffix}`;
  const buyerName = `E2E Market ${suffix}`;
  const { businessId: sellerId } = await addMembership(
    sellerAdmin.id,
    'seller_business_admin',
    sellerName,
  );
  const { businessId: buyerId } = await addMembership(
    buyerAdmin.id,
    'buyer_business_admin',
    buyerName,
  );
  await addSubscription(sellerId, 'pilot');
  await addSubscription(buyerId, 'buyer_free');
  await createActiveConnection(sellerId, buyerId, sellerAdmin.id, buyerAdmin.id);

  const sellerContext = await browser.newContext();
  const sellerPage = await sellerContext.newPage();
  await loginThroughUi(sellerPage, 'az', sellerAdmin.phone);
  await sellerPage.waitForURL('**/az/seller');
  await sellerPage.goto('/az/seller/customers');
  const row = sellerPage.getByRole('listitem').filter({ hasText: buyerName });
  await expect(row).toBeVisible();

  // US-025 AC1: gerekçe ve ikinci onay olmadan "Ləğv et" kapalı.
  await row.getByRole('button', { name: 'Əlaqəni ləğv et' }).click();
  const dialog = sellerPage.getByRole('alertdialog');
  await expect(
    dialog.getByRole('heading', { name: `${buyerName} ilə əlaqə ləğv edilsin?` }),
  ).toBeVisible();
  const submit = dialog.getByRole('button', { name: 'Ləğv et', exact: true });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Ödəniş problemi').check();
  await expect(submit).toBeDisabled();
  await dialog.locator('#cancel-note').fill('Ödənişlər gecikir');
  await dialog.getByRole('checkbox').check();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(sellerPage.getByText(buyerName)).toHaveCount(0);

  await sellerPage.getByRole('tab', { name: 'Ləğv edilib' }).click();
  const cancelledRow = sellerPage.getByRole('listitem').filter({ hasText: buyerName });
  await expect(cancelledRow.getByText('Siz ləğv etmisiniz')).toBeVisible();
  await expect(cancelledRow.getByRole('button')).toHaveCount(0);

  // US-025 AC6: perakendeci iptali görür; gerekçe ve "yeniden bağlan" yok.
  const buyerContext = await browser.newContext();
  const buyerPage = await buyerContext.newPage();
  await loginThroughUi(buyerPage, 'az', buyerAdmin.phone);
  await buyerPage.waitForURL('**/az/buyer');
  await buyerPage.goto('/az/buyer/suppliers');
  await expect(buyerPage.getByRole('heading', { name: 'Topdançılarım' })).toBeVisible();
  await expect(buyerPage.getByText('Hələ topdançı yoxdur')).toBeVisible();
  await buyerPage.getByRole('tab', { name: 'Ləğv edilib' }).click();
  const supplierRow = buyerPage.getByRole('listitem').filter({ hasText: sellerName });
  await expect(supplierRow.getByText('Qarşı tərəf ləğv edib')).toBeVisible();
  await expect(supplierRow.getByText('Ödəniş problemi')).toHaveCount(0);
  await expect(supplierRow.getByRole('button')).toHaveCount(0);
  await expect(buyerPage.getByRole('button', { name: /bağlan|sorğu/i })).toHaveCount(0);

  await sellerContext.close();
  await buyerContext.close();
});

/** Ürün kartından sepete atar. */
async function addToCart(page: Page, product: string): Promise<void> {
  await page.goto('/az/buyer/products');
  const card = page.getByTestId('browse-card').filter({ hasText: product });
  await card.getByRole('button', { name: 'Səbətə at' }).click();
  await expect(card.getByRole('textbox')).toHaveValue('1');
}

/** Sepete atar, gönderir; oluşan siparişin numarası. */
async function orderFromCart(page: Page, product: string): Promise<string> {
  await addToCart(page, product);
  await page.goto('/az/buyer/cart');
  await page.getByRole('button', { name: 'Sifarişi göndər' }).click();
  const order = page.getByTestId('cart-result-order');
  await expect(order).toHaveCount(1);
  const text = (await order.getByRole('link').textContent()) ?? '';
  const number = /\d{4}-\d{6}/.exec(text)?.[0];
  if (number === undefined) throw new Error(`sipariş numarası yok: ${text}`);
  return number;
}

test.describe('F4.5', () => {
  test.describe.configure({ timeout: 300_000 });

  test('E2E-09 F4.5-AC1 US-025-AC2 US-025-AC3: perakendeci iptali; bağlantı iptali açık siparişi kapatır, sepeti boşaltır', async ({
    browser,
  }) => {
    const id = randomUUID().replaceAll('-', '').slice(0, 6);
    const seller = await createUser('az');
    // Ürünü açan admin az önce giriş yaptı (aynı numaraya SMS bekleme süresi); bağlantıyı ikinci
    // admin iptal eder.
    const manager = await createUser('az');
    const buyer = await createUser('az');
    const buyerName = `E2E Market ${id}`;
    const { businessId: sellerId } = await addMembership(
      seller.id,
      'seller_business_admin',
      `E2E Topdan ${id}`,
    );
    const { businessId: buyerId } = await addMembership(
      buyer.id,
      'buyer_business_admin',
      buyerName,
    );
    await addBranchMember(manager.id, sellerId, 'seller_business_admin', null);
    await addSubscription(sellerId, 'pilot');
    await createSellerProfile(sellerId);
    await createActiveConnection(sellerId, buyerId, seller.id, buyer.id);
    await addSubscription(buyerId, 'buyer_free');
    await setBusinessVoen(buyerId, randomVoen());
    await createBranch(buyerId, 'Mərkəz');
    const product = `Un ${id}`;
    await sellerWithProduct(browser, seller.phone, `UN-${id}`, product, '3');

    const buyerPage = await (await browser.newContext()).newPage();
    await loginThroughUi(buyerPage, 'az', buyer.phone);
    await buyerPage.waitForURL('**/az/buyer');
    const first = await orderFromCart(buyerPage, product);
    const second = await orderFromCart(buyerPage, product);
    await addToCart(buyerPage, product);

    // F4.5-AC1: perakendeci onaylanmamış siparişi gerekçeyle iptal eder; gerekçe geçmişte görünür.
    await buyerPage.goto('/az/buyer/orders');
    await buyerPage.getByTestId('orders-row').filter({ hasText: first }).click();
    await buyerPage.waitForURL(/\/az\/buyer\/orders\/[0-9a-f-]{36}$/);
    await buyerPage.getByRole('button', { name: 'Ləğv et', exact: true }).click();
    const dialog = buyerPage.getByRole('alertdialog');
    const confirm = dialog.getByRole('button', { name: 'Sifarişi ləğv et' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Ləğv səbəbi').fill('Səhvən göndərildi');
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Ləğv edilib/);
    await expect(buyerPage.getByTestId('order-history')).toContainText('Səhvən göndərildi');
    await expect(buyerPage.getByRole('button', { name: 'Ləğv et', exact: true })).toHaveCount(0);

    // Toptancı bağlantıyı iptal eder (US-025 AC1 yolu).
    const sellerPage = await (await browser.newContext()).newPage();
    await loginThroughUi(sellerPage, 'az', manager.phone);
    await sellerPage.waitForURL('**/az/seller');
    await sellerPage.goto('/az/seller/customers');
    const row = sellerPage.getByRole('listitem').filter({ hasText: buyerName });
    await row.getByRole('button', { name: 'Əlaqəni ləğv et' }).click();
    const cancelDialog = sellerPage.getByRole('alertdialog');
    await cancelDialog.getByLabel('Ödəniş problemi').check();
    await cancelDialog.locator('#cancel-note').fill('Ödənişlər gecikir');
    await cancelDialog.getByRole('checkbox').check();
    await cancelDialog.getByRole('button', { name: 'Ləğv et', exact: true }).click();
    await expect(cancelDialog).toHaveCount(0);

    // US-025-AC3: açık sipariş sistemce kapanır. US-025-AC2: sepet boşalır; ürünler görünmez.
    await buyerPage.goto('/az/buyer/orders');
    await buyerPage.getByTestId('orders-row').filter({ hasText: second }).click();
    await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Ləğv edilib/);
    await buyerPage.goto('/az/buyer/cart');
    await expect(buyerPage.getByText('Səbət boşdur')).toBeVisible();
    await buyerPage.goto('/az/buyer/products');
    await expect(buyerPage.getByText('Hələ bağlı topdançınız yoxdur')).toBeVisible();
  });
});
