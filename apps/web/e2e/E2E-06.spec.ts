// E2E-06 (web, F4.2b): iki toptancıdan tek sepet → şube onayı → iki sipariş (US-041 AC1–AC3,
// US-042 AC1). Satın alma sorumlusu (`buyer_purchaser`, şube kapsamlı, onay yetkisi yok) sepeti
// onaya gönderir; İşletme Admini miktarı düzeltip onaylar → her toptancıya bir sipariş. İkinci turda
// admin notla geri gönderir, çalışan notu görür ve yeniden gönderebilir. SHOTS verilirse ekran
// görüntüsü (F4.2b-ekran).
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
  setUserName,
} from './fixtures';

test.describe.configure({ timeout: 300_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

test('E2E-06 F4.2b-AC1 F4.2b-AC2 F4.2b-AC3: tek sepet → şube onayı → iki sipariş; notla geri gönderme', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const sellerA = await createUser('az');
  const sellerB = await createUser('az');
  const buyerAdmin = await createUser('az');
  const purchaser = await createUser('az');
  await setUserName(purchaser.id, `Aysel ${id}`);
  const sellerAName = `E2E Bakı Topdan ${id}`;
  const sellerBName = `E2E Gəncə Ərzaq ${id}`;
  const { businessId: aId } = await addMembership(sellerA.id, 'seller_business_admin', sellerAName);
  const { businessId: bId } = await addMembership(sellerB.id, 'seller_business_admin', sellerBName);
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
  await setBusinessVoen(buyerId, randomVoen());
  // Şube onay kuralı varsayılan `every_order`.
  const branchId = await createBranch(buyerId, 'Mərkəz');
  await addBranchMember(purchaser.id, buyerId, 'buyer_purchaser', branchId);

  await sellerWithProduct(browser, sellerA.phone, `SMP-${id}`, `Şampun ${id}`, '10');
  await sellerWithProduct(browser, sellerB.phone, `KRM-${id}`, `Krem ${id}`, '12');

  // AC1: çalışan iki toptancıdan ekler ve "Təsdiqə göndər" der.
  const worker = await (await browser.newContext()).newPage();
  await loginThroughUi(worker, 'az', purchaser.phone);
  await worker.waitForURL('**/az/buyer');
  await worker.goto('/az/buyer/products');
  for (const name of [`Şampun ${id}`, `Krem ${id}`]) {
    const card = worker.getByTestId('browse-card').filter({ hasText: name });
    await card.getByRole('button', { name: 'Səbətə at' }).click();
    await expect(card.getByRole('textbox')).toHaveValue('1');
  }
  await worker.goto(`/az/buyer/cart?branch=${branchId}`);
  await expect(worker.getByTestId('cart-group')).toHaveCount(2);
  const panel = worker.getByTestId('cart-submit-panel');
  await expect(panel).toContainText('filial admini təsdiqləyir');
  await shot(worker, '1-calisan-onaya-gonder-az');
  await panel.getByRole('button', { name: 'Təsdiqə göndər' }).click();
  const pending = worker.getByTestId('cart-pending-approval');
  await expect(pending).toContainText(`Aysel ${id} səbəti`);
  await expect(worker.getByTestId('cart-submit-panel')).toHaveCount(0);
  await shot(worker, '2-calisan-onay-bekliyor-az');

  // AC2: İşletme Admini miktarı düzeltir ve onaylar → iki sipariş.
  const admin = await (await browser.newContext()).newPage();
  await loginThroughUi(admin, 'az', buyerAdmin.phone);
  await admin.waitForURL('**/az/buyer');
  await admin.goto(`/az/buyer/cart?branch=${branchId}`);
  await expect(admin.getByTestId('cart-pending-approval')).toContainText(
    'Miqdarları düzəldib təsdiqləyə',
  );
  const groupA = admin.getByTestId('cart-group').filter({ hasText: sellerAName });
  await groupA.getByRole('textbox').fill('3');
  await groupA.getByRole('textbox').press('Enter');
  await expect(groupA.getByTestId('cart-group-totals')).toContainText(/30[.,]00/);
  await shot(admin, '3-admin-onay-paneli-az');
  await admin.getByRole('button', { name: 'Təsdiqlə və göndər' }).click();
  const result = admin.getByTestId('cart-result');
  await expect(result).toContainText('Sifarişlər göndərildi');
  await expect(result.getByTestId('cart-result-order')).toHaveCount(2);
  await expect(result).toContainText(sellerAName);
  await expect(result).toContainText(sellerBName);
  await expect(admin.getByText('Səbət boşdur')).toBeVisible();
  await shot(admin, '4-admin-iki-siparis-az');

  // AC3: ikinci tur; admin notla geri gönderir, çalışan notu görür.
  await worker.goto('/az/buyer/products');
  const shampoo = worker.getByTestId('browse-card').filter({ hasText: `Şampun ${id}` });
  await shampoo.getByRole('button', { name: 'Səbətə at' }).click();
  await expect(shampoo.getByRole('textbox')).toHaveValue('1');
  await worker.goto(`/az/buyer/cart?branch=${branchId}`);
  await worker.getByRole('button', { name: 'Təsdiqə göndər' }).click();
  await expect(worker.getByTestId('cart-pending-approval')).toBeVisible();

  await admin.reload();
  await admin.getByRole('button', { name: 'Geri göndər' }).click();
  const dialog = admin.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Geri göndər' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('Şampundan 6 ədəd sifariş edin');
  await shot(admin, '5-geri-gonder-penceresi-az');
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(admin.getByTestId('cart-returned')).toContainText('Şampundan 6 ədəd');

  await worker.reload();
  await expect(worker.getByTestId('cart-returned')).toContainText('Şampundan 6 ədəd sifariş edin');
  await expect(worker.getByTestId('cart-pending-approval')).toHaveCount(0);
  await expect(worker.getByRole('button', { name: 'Təsdiqə göndər' })).toBeEnabled();
  await shot(worker, '6-calisan-geri-gonderildi-az');

  await worker.setViewportSize({ width: 390, height: 844 });
  await shot(worker, '7-dar-ekran-az');

  await worker.context().close();
  await admin.context().close();
});
