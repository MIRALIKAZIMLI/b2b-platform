// E2E-05 (kısmi; F3.12b, US-032 AC1, AC2, AC4; S1 = A, S2 = A; V7): toptancı ürün ve fiyat girer →
// perakendeci ürünleri kendi fiyatıyla görür. E2E'de worker olmadığından Excel içe aktarmanın
// uygulanması burada yok (F3.5a/F3.5c entegrasyon testleri, imports.spec); ürün ve fiyatlar web
// formuyla girilir. Arama indeksi (Meilisearch) E2E'de yok: arama kutusu 503 uyarısını gösterir.
// SHOTS verilirse ekran görüntüsü kaydedilir (yalnız yerel).
import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  addMembership,
  addSubscription,
  assignConnectionPriceList,
  createActiveConnection,
  createBranch,
  createSellerProfile,
  createUser,
  loginThroughUi,
} from './fixtures';

test.describe.configure({ timeout: 240_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

async function newList(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Yeni siyahı' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#price-list-name').fill(name);
  await dialog.locator('#price-list-vat-rate').fill('18');
  await dialog.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByText(`«${name}» yadda saxlanıldı.`)).toBeVisible();
}

/**
 * Ürün açılır; `vipOnly` ise görünürlük "yalnız VIP siyahısı". Fiyat varsayılan listeye, `vipPrice`
 * verilirse VIP listesine de yazılır; sonra yayınlanır.
 */
async function newProduct(
  page: Page,
  sku: string,
  name: string,
  price: string,
  options: { vipOnly?: boolean; vipPrice?: string } = {},
): Promise<void> {
  const vipOnly = options.vipOnly === true;
  await page.goto('/az/seller/products/new');
  const form = page.getByTestId('product-form');
  await form.locator('input[name="sku"]').fill(sku);
  await form.locator('input[name="name.az"]').fill(name);
  await form.locator('#product-category').selectOption({ index: 1 });
  await form.locator('input[name="variants.0.sku"]').fill(`${sku}-1`);
  if (vipOnly) {
    await form.getByRole('radio', { name: /Yalnız seçilənlər/ }).check();
    const lists = form.getByTestId('visibility-price-lists');
    await expect(lists).toContainText('Əsas');
    await lists.getByRole('checkbox', { name: 'VIP' }).check();
  }
  await page.getByRole('button', { name: 'Qaralama kimi saxla' }).click();
  await page.waitForURL(/\/az\/seller\/products\/[0-9a-f-]{36}\?created=1$/);
  if (vipOnly) {
    // Kayıttan sonra kural formda korunur (PATCH görünürlüğü bütün yazar).
    await expect(
      form.getByTestId('visibility-price-lists').getByRole('checkbox', { name: 'VIP' }),
    ).toBeChecked();
    await form.scrollIntoViewIfNeeded();
    await shot(page, '1-toptanci-fiyat-listesi-kurali-az');
  }
  const priceRow = page.getByTestId('price-row').first();
  await priceRow.getByRole('textbox').fill(price);
  await page.getByTestId('price-save').click();
  await expect(priceRow.getByTestId('price-current')).toContainText(price);
  if (options.vipPrice !== undefined) {
    await page.locator('#price-card-list').selectOption({ label: 'VIP' });
    await priceRow.getByRole('textbox').fill(options.vipPrice);
    await page.getByTestId('price-save').click();
    await expect(priceRow.getByTestId('price-current')).toContainText(options.vipPrice);
  }
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect(page.getByText('Satışda').first()).toBeVisible();
}

test('E2E-05 (kısmi) F3.12b-AC1 F3.12b-AC2 F3.12b-AC4: perakendeci ürünleri kendi fiyatıyla görür; fiyat listesi kuralı', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const sellerAdmin = await createUser('az');
  const vipAdmin = await createUser('az');
  const plainAdmin = await createUser('az');
  const { businessId: sellerId } = await addMembership(
    sellerAdmin.id,
    'seller_business_admin',
    `E2E Topdan ${id}`,
  );
  const { businessId: vipId } = await addMembership(
    vipAdmin.id,
    'buyer_business_admin',
    `E2E VIP Market ${id}`,
  );
  const { businessId: plainId } = await addMembership(
    plainAdmin.id,
    'buyer_business_admin',
    `E2E Market ${id}`,
  );
  await addSubscription(sellerId, 'pilot');
  await createSellerProfile(sellerId);
  await addSubscription(vipId, 'buyer_free');
  await addSubscription(plainId, 'buyer_free');
  await createActiveConnection(sellerId, vipId, sellerAdmin.id, vipAdmin.id);
  await createActiveConnection(sellerId, plainId, sellerAdmin.id, plainAdmin.id);

  // Toptancı: iki liste (ilki varsayılan), iki ürün; ikincisi yalnız VIP listesine görünür.
  const seller = await browser.newPage();
  await loginThroughUi(seller, 'az', sellerAdmin.phone);
  await seller.waitForURL('**/az/seller');
  await seller.goto('/az/seller/prices');
  await newList(seller, 'Əsas');
  await newList(seller, 'VIP');
  await newProduct(seller, `SMP-${id}`, `Şampun ${id}`, '10', { vipPrice: '8.5' });
  await newProduct(seller, `KRM-${id}`, `Krem ${id}`, '12', { vipOnly: true });
  await seller.close();
  await assignConnectionPriceList(sellerId, vipId, 'VIP');

  // Perakendeci şubesi: ürün ekranı şube ister.
  await createBranch(vipId, 'Mərkəz');
  await createBranch(plainId, 'Mərkəz');

  // Sıradan perakendeci: varsayılan liste fiyatı (10), VIP ürünü görünmez (AC4).
  const plain = await browser.newPage();
  await loginThroughUi(plain, 'az', plainAdmin.phone);
  await plain.waitForURL('**/az/buyer');
  await plain.getByRole('link', { name: 'Məhsullar' }).first().click();
  await plain.waitForURL('**/az/buyer/products');
  const plainCards = plain.getByTestId('browse-card');
  await expect(plainCards).toHaveCount(1);
  await expect(plainCards.first()).toContainText(`Şampun ${id}`);
  await expect(plainCards.first()).toContainText(`E2E Topdan ${id}`);
  await expect(plainCards.first().getByTestId('browse-price')).toContainText(/10[.,]00/);
  await shot(plain, '2-perakendeci-liste-az');

  // AC2: fiyat aralığı süzgeci (fiyat hesaplandıktan sonra); hatalı aralık alan hatası verir.
  await plain.locator('#browse-price-min').fill('11');
  await expect(plain.getByText('Məhsul tapılmadı')).toBeVisible();
  await plain.locator('#browse-price-max').fill('5');
  await expect(plain.getByText('"Ən çox" "Ən az"-dan kiçik ola bilməz.')).toBeVisible();
  await shot(plain, '3-suzgec-bos-sonuc-az');
  await plain.getByRole('button', { name: 'Axtarışı və süzgəcləri təmizlə' }).click();
  await expect(plainCards).toHaveCount(1);

  // Arama indeksi E2E'de yok: uyarı görünür, süzgeçler çalışmaya devam eder.
  await plain.locator('#browse-search').fill('şampun');
  await expect(plain.getByText(/Axtarış müvəqqəti işləmir/)).toBeVisible();
  await plain.locator('#browse-search').fill('');
  await expect(plainCards).toHaveCount(1);
  await plain.close();

  // VIP perakendeci: atanmış liste (VIP) etkin liste (S2 = A) → Krem görünür (AC4); Şampun VIP
  // fiyatıyla (8,50), VIP'te fiyatı olmayan Krem varsayılan liste fiyatıyla (12,00). En yeni önce.
  const vip = await browser.newPage();
  await loginThroughUi(vip, 'az', vipAdmin.phone);
  await vip.waitForURL('**/az/buyer');
  await vip.goto('/az/buyer/products');
  const vipCards = vip.getByTestId('browse-card');
  await expect(vipCards).toHaveCount(2);
  await expect(vipCards.first()).toContainText(`Krem ${id}`);
  await expect(vipCards.first().getByTestId('browse-price')).toContainText(/12[.,]00/);
  await expect(vipCards.nth(1).getByTestId('browse-price')).toContainText(/8[.,]50/);
  await shot(vip, '4-vip-perakendeci-az');

  // Toptancı süzgeci ve dar ekran.
  await vip.setViewportSize({ width: 390, height: 844 });
  await vip.getByRole('button', { name: 'Süzgəclər' }).click();
  await vip.getByRole('checkbox', { name: `E2E Topdan ${id}` }).check();
  await expect(vip.getByRole('button', { name: 'Süzgəclər (1)' })).toBeVisible();
  await expect(vipCards).toHaveCount(2);
  await shot(vip, '5-dar-ekran-suzgec-az');
  await vip.close();
});
