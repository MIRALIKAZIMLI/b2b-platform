// E2E-07 (web, F4.6b + F5.1b + F5.5 + F5.3b + F5.6b) — kısmi onay, kargocu atama, teslim onayı + cariye borç
// (F5.6b: iki tarafın cari ekranı, açılış bakiyesi),
// itiraz, denemeli yolda iptal ve dış kargo dalı.
// Perakendeci İşletme Admini iki sipariş gönderir (onaylayıcının kendi gönderimi doğrudan gider,
// F4.2a K1 = A). Toptancı listede görür; birincisini miktarı azaltıp gerekçeyle onaylar ve
// "Hazırlanır" der; ikincisini gerekçeyle reddeder. Perakendeci listede ikisini, detayda değişen
// satırı, gerekçeyi ve red gerekçesini görür. SHOTS verilirse ekran görüntüsü (F4.6b-ekran).
import { expect, type Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  addBranchMember,
  addMembership,
  addSubscription,
  createActiveConnection,
  createBranch,
  createSellerProfile,
  courierDeliver,
  courierDepart,
  courierFail,
  createUser,
  ledgerBalances,
  loginThroughUi,
  randomVoen,
  sellerWithProduct,
  setBusinessVoen,
  setUserName,
  setQuantityStock,
} from './fixtures';

test.describe.configure({ timeout: 300_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

/** Ürün kartından sepete atar, sepette miktarı yazar ve gönderir; oluşan siparişin numarası. */
async function orderFromCart(page: Page, product: string, qty: string): Promise<string> {
  await page.goto('/az/buyer/products');
  const card = page.getByTestId('browse-card').filter({ hasText: product });
  await card.getByRole('button', { name: 'Səbətə at' }).click();
  await expect(card.getByRole('textbox')).toHaveValue('1');
  await page.goto('/az/buyer/cart');
  const group = page.getByTestId('cart-group');
  if (qty !== '1') {
    await group.getByRole('textbox').fill(qty);
    await group.getByRole('textbox').press('Enter');
    await expect(group.getByRole('textbox')).toHaveValue(qty);
  }
  await page.getByRole('button', { name: 'Sifarişi göndər' }).click();
  const order = page.getByTestId('cart-result-order');
  await expect(order).toHaveCount(1);
  const text = (await order.getByRole('link').textContent()) ?? '';
  const number = /\d{4}-\d{6}/.exec(text)?.[0];
  if (number === undefined) throw new Error(`sipariş numarası yok: ${text}`);
  return number;
}

test('E2E-07 F5.6b-AC5 US-050-AC2 US-050-AC3 F5.1b-AC1 F5.1b-AC2 F5.1b-AC3 F5.1b-AC5 F5.1b-AC6 F4.6b-AC1 F4.6b-AC2 F4.6b-AC3 F4.6b-AC4 F4.6b-AC5 F4.6b-AC6: stok yetmezliği, kısmi onay, hazırlık, red; iki taraf liste ve detay', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const seller = await createUser('az');
  // Ürünü açan admin az önce giriş yaptı (aynı numaraya SMS bekleme süresi); siparişleri işletmenin
  // ikinci admini yönetir.
  const manager = await createUser('az');
  const buyer = await createUser('az');
  const sellerName = `E2E Sumqayıt Topdan ${id}`;
  const buyerName = `E2E Market ${id}`;
  const { businessId: sellerId } = await addMembership(
    seller.id,
    'seller_business_admin',
    sellerName,
  );
  const { businessId: buyerId } = await addMembership(buyer.id, 'buyer_business_admin', buyerName);
  await addBranchMember(manager.id, sellerId, 'seller_business_admin', null);
  // F5.1b: Kargocu rolüyle ekip üyesi (`delivery.update_own`; atama ve liste izni yok).
  const courier = await createUser('az');
  const courierName = `Kuryer Əli ${id}`;
  await setUserName(courier.id, courierName);
  await addBranchMember(courier.id, sellerId, 'seller_courier', null);
  await addSubscription(sellerId, 'pilot');
  await createSellerProfile(sellerId);
  await createActiveConnection(sellerId, buyerId, seller.id, buyer.id);
  await addSubscription(buyerId, 'buyer_free');
  await setBusinessVoen(buyerId, randomVoen());
  await createBranch(buyerId, 'Mərkəz');
  const product = `Düyü ${id}`;
  await sellerWithProduct(browser, seller.phone, `DY-${id}`, product, '4');
  // Miktarlı stok: varsayılan depoda 3 ədəd (5 ədədlik tam onay stok yetmezliğine düşer).
  await setQuantityStock(sellerId, `DY-${id}-1`, '3');

  // İki sipariş: birincisi 5 ədəd, ikincisi 1 ədəd.
  const buyerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(buyerPage, 'az', buyer.phone);
  await buyerPage.waitForURL('**/az/buyer');
  const first = await orderFromCart(buyerPage, product, '5');
  const second = await orderFromCart(buyerPage, product, '1');

  // AC1: toptancı "Yeni" sekmesinde iki siparişi görür (en yeni üstte).
  const sellerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(sellerPage, 'az', manager.phone);
  await sellerPage.waitForURL('**/az/seller');
  await sellerPage.getByRole('link', { name: 'Sifarişlər' }).first().click();
  await sellerPage.waitForURL('**/az/seller/orders');
  const rows = sellerPage.getByTestId('orders-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(second);
  await expect(rows.first()).toContainText(buyerName);
  await expect(rows.first()).toContainText('Təsdiq gözləyir');
  await sellerPage.getByLabel('Müştəri').selectOption({ label: buyerName });
  await expect(rows).toHaveCount(2);
  await shot(sellerPage, '1-toptanci-yeni-siparisler-az');

  // AC2: birinci sipariş: 5 → 3, gerekçeyle onay.
  await rows.filter({ hasText: first }).click();
  await sellerPage.waitForURL(/\/az\/seller\/orders\/[0-9a-f-]{36}$/);
  await expect(sellerPage.getByRole('heading', { level: 1 })).toContainText(first);

  // AC6 (Müfettiş #115 M1): tam onay onay penceresinden geçer; stok yetmezse düzenleme kendiliğinden
  // açılır ve satılabilir miktar satırda görünür.
  await sellerPage.getByRole('button', { name: 'Təsdiqlə', exact: true }).click();
  const approveDialog = sellerPage.getByTestId('order-approve-dialog');
  await expect(approveDialog).toContainText('geri alınmır');
  await approveDialog.getByRole('button', { name: 'Bəli, təsdiqlə' }).click();
  await expect(approveDialog).toHaveCount(0);
  const editor = sellerPage.getByTestId('order-item-editor');
  await expect(editor).toContainText('Stokda yalnız 3');
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Təsdiq gözləyir/);
  await shot(sellerPage, '2a-toptanci-stok-yetmedi-az');

  await editor.getByLabel(/Təsdiqlənən miqdar/).fill('6');
  await expect(sellerPage.getByText('Miqdarı artırmaq olmaz.')).toBeVisible();
  await expect(sellerPage.getByRole('button', { name: 'Dəyişikliklərlə təsdiqlə' })).toBeDisabled();
  await editor.getByLabel(/Təsdiqlənən miqdar/).fill('3');
  await editor.getByLabel('Dəyişiklik səbəbi').fill('Stokda azdır');
  await editor.getByLabel('Partiya nömrəsi').fill('L-2026-12');
  await shot(sellerPage, '2-toptanci-degisiklikle-onay-az');
  await sellerPage.getByRole('button', { name: 'Dəyişikliklərlə təsdiqlə' }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Təsdiqlənib/);
  await expect(sellerPage.getByTestId('order-changed')).toBeVisible();
  await expect(sellerPage.getByTestId('order-item')).toHaveAttribute('data-state', 'reduced');
  await expect(sellerPage.getByTestId('order-total')).toContainText(/12[.,]00/);

  // AC4: "Hazırlanır".
  await sellerPage.getByRole('button', { name: 'Hazırlanır' }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Hazırlanır/);
  // F4.5: hazırlanan siparişte onay / hazırlık düğmesi yok; "Ləğv et" ve F4.7 "Sənəd (PDF)" kalır.
  const actions = sellerPage.getByTestId('order-actions');
  await expect(actions.getByRole('button')).toHaveCount(3);
  await expect(actions.getByTestId('order-assign-courier')).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Ləğv et', exact: true })).toBeVisible();
  await expect(actions.getByTestId('order-document')).toBeVisible();
  await expect(sellerPage.getByTestId('order-history')).toContainText('Topdançı');
  await shot(sellerPage, '3-toptanci-hazirlaniyor-az');

  // AC3: ikinci sipariş gerekçeyle reddedilir (gerekçesiz düğme kapalı).
  await sellerPage.goto('/az/seller/orders');
  await sellerPage.getByTestId('orders-row').filter({ hasText: second }).click();
  await expect(sellerPage.getByRole('heading', { level: 1 })).toContainText(second);
  await sellerPage.getByRole('button', { name: 'Rədd et' }).click();
  const dialog = sellerPage.getByRole('alertdialog');
  const confirm = dialog.getByRole('button', { name: 'Rədd et' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('Bu həftə çatdırılma yoxdur');
  await shot(sellerPage, '4-toptanci-red-penceresi-az');
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-rejected')).toContainText(
    'Bu həftə çatdırılma yoxdur',
  );

  // "Bağlanıb" sekmesi reddedileni, "İcrada" hazırlananı gösterir.
  await sellerPage.goto('/az/seller/orders?tab=closed');
  await expect(sellerPage.getByTestId('orders-row')).toHaveCount(1);
  await expect(sellerPage.getByTestId('orders-row')).toContainText(second);
  await sellerPage.getByTestId('orders-tab-in_progress').click();
  await expect(sellerPage.getByTestId('orders-row')).toHaveCount(1);
  await expect(sellerPage.getByTestId('orders-row')).toContainText(first);

  // AC5: perakendeci liste ve detay.
  await buyerPage.goto('/az/buyer/orders');
  const buyerRows = buyerPage.getByTestId('orders-row');
  await expect(buyerRows).toHaveCount(2);
  await expect(buyerRows.filter({ hasText: first })).toContainText('Hazırlanır');
  await expect(buyerRows.filter({ hasText: second })).toContainText('Rədd edilib');
  await shot(buyerPage, '5-perakendeci-siparisler-az');
  await buyerRows.filter({ hasText: first }).click();
  await expect(buyerPage.getByTestId('order-changed')).toBeVisible();
  await expect(buyerPage.getByTestId('order-item-reason')).toContainText('Stokda azdır');
  await expect(buyerPage.getByTestId('order-item-qty')).toContainText('3');
  // Hazırlanan siparişte perakendecinin iptal düğmesi yok; yalnız F4.8 "Yenidən sifariş et" ve
  // F4.7 "Sənəd (PDF)".
  await expect(buyerPage.getByTestId('order-actions').getByRole('button')).toHaveCount(2);
  await expect(buyerPage.getByTestId('order-reorder')).toBeVisible();
  await expect(buyerPage.getByTestId('order-document')).toBeVisible();
  await shot(buyerPage, '6-perakendeci-degisen-siparis-az');
  await buyerPage.goto('/az/buyer/orders');
  await buyerPage.getByTestId('orders-row').filter({ hasText: second }).click();
  await expect(buyerPage.getByTestId('order-rejected')).toContainText('Bu həftə çatdırılma yoxdur');

  // F5.1b-AC1: toptancı kargocu atar; sipariş `ready_to_ship`, teslimat kartı iki tarafta görünür.
  await sellerPage.goto('/az/seller/orders?tab=in_progress');
  await sellerPage.getByTestId('orders-row').filter({ hasText: first }).click();
  await expect(sellerPage.getByTestId('order-courier')).toHaveCount(0);
  await sellerPage.getByTestId('order-assign-courier').click();
  const assignDialog = sellerPage.getByTestId('assign-courier-dialog');
  await expect(assignDialog.getByRole('button', { name: 'Təyin et' })).toBeDisabled();
  await assignDialog.getByLabel('Kuryer').selectOption({ label: courierName });
  await shot(sellerPage, '8-toptanci-kargocu-ata-az');
  await assignDialog.getByRole('button', { name: 'Təyin et' }).click();
  await expect(assignDialog).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Göndərişə hazırdır/);
  await expect(sellerPage.getByTestId('order-courier-name')).toHaveText(courierName);
  await expect(sellerPage.getByTestId('delivery-status')).toHaveText(/Təyin edilib/);
  await shot(sellerPage, '9-toptanci-kargocu-atandi-az');
  // F5.1b-AC2: `ready_to_ship` + `assigned` iken kargocu değiştirilebilir (düğme "Kuryeri dəyiş").
  await expect(sellerPage.getByTestId('order-assign-courier')).toHaveText('Kuryeri dəyiş');

  // F5.1b-AC6: perakendeci kargocu adı ve durumu görür, atama düğmesi yok.
  await buyerPage.goto('/az/buyer/orders');
  await buyerPage.getByTestId('orders-row').filter({ hasText: first }).click();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Göndərişə hazırdır/);
  await expect(buyerPage.getByTestId('order-courier-name')).toHaveText(courierName);
  await expect(buyerPage.getByTestId('order-assign-courier')).toHaveCount(0);
  await shot(buyerPage, '10-perakendeci-kargocu-az');

  // F5.1b-AC5: teslimat listesi süzgeçleri; menüde "Çatdırılma".
  await sellerPage.getByRole('link', { name: 'Çatdırılma' }).first().click();
  await sellerPage.waitForURL('**/az/seller/deliveries');
  const deliveryRows = sellerPage.getByTestId('deliveries-row');
  await expect(deliveryRows).toHaveCount(1);
  await expect(deliveryRows.first()).toContainText(first);
  await expect(deliveryRows.first()).toContainText(courierName);
  await sellerPage.getByLabel('Vəziyyət').selectOption('in_transit');
  await expect(deliveryRows).toHaveCount(0);
  await shot(sellerPage, '11-toptanci-teslimat-listesi-bos-az');
  await sellerPage.getByLabel('Vəziyyət').selectOption('assigned');
  await sellerPage.getByLabel('Kuryer').selectOption({ label: courierName });
  await expect(deliveryRows).toHaveCount(1);
  await shot(sellerPage, '12-toptanci-teslimat-listesi-az');

  // Kargocunun "Yola çıktım"ı API ile (mobil ekran F5.1c) → `shipped` iki tarafta; kargocu
  // atanmışken değiştirme düğmesi kalkar (AC2).
  // Aynı numaraya ikinci SMS bekleme süresine takılmamak için kargocu tek kez giriş yapar.
  const courierPage = await (await browser.newContext()).newPage();
  await loginThroughUi(courierPage, 'az', courier.phone);
  await courierPage.waitForURL('**/az/seller');
  await courierDepart(courierPage, sellerId);
  await sellerPage.goto('/az/seller/orders?tab=in_progress');
  await sellerPage.getByTestId('orders-row').filter({ hasText: first }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Yoldadır/);
  await expect(sellerPage.getByTestId('delivery-status')).toHaveText(/Yoldadır/);
  await expect(sellerPage.getByTestId('order-assign-courier')).toHaveCount(0);
  await buyerPage.reload();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Yoldadır/);
  await expect(buyerPage.getByTestId('order-courier-name')).toHaveText(courierName);
  await shot(buyerPage, '13-perakendeci-yolda-az');

  // F5.1b-AC3: kargocu (delivery.view yok) menüde "Çatdırılma" görmez, adres açılırsa no_access.
  await courierPage.goto('/az/seller');
  await expect(courierPage.getByRole('link', { name: 'Çatdırılma' })).toHaveCount(0);
  await courierPage.goto('/az/seller/deliveries');
  await expect(courierPage.getByTestId('deliveries-no-access')).toBeVisible();
  // F5.3b: kargocu "teslim ettim" (API; mobil ekran F5.2b) → sipariş onay bekliyor.
  await courierDeliver(courierPage, sellerId);
  await courierPage.context().close();

  // US-048-AC5: perakendeci kalan süreyi ve otomatik onay bilgisini görür; konum uyuşmazlığı yok (V7).
  await buyerPage.goto('/az/buyer/orders');
  await buyerPage.getByTestId('orders-row').filter({ hasText: first }).click();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Qəbul təsdiqi gözləyir/);
  await expect(buyerPage.getByTestId('order-confirm-left')).toContainText('saat');
  await expect(buyerPage.getByTestId('order-confirm-auto-note')).toBeVisible();
  await expect(buyerPage.getByTestId('order-proof')).toBeVisible();
  await expect(buyerPage.getByTestId('order-proof-mismatch')).toHaveCount(0);
  await shot(buyerPage, '17-perakendeci-teslim-onayi-az');

  // F5.3b-AC1 / AC3: toptancıda onay düğmesi yok; konum uyuşmazlığı (konum gönderilmedi) görünür.
  await sellerPage.goto('/az/seller/orders?tab=in_progress');
  await sellerPage.getByTestId('orders-row').filter({ hasText: first }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Qəbul təsdiqi gözləyir/);
  await expect(sellerPage.getByTestId('order-confirm-card')).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-proof-mismatch')).toBeVisible();
  await shot(sellerPage, '18-toptanci-teslim-kaniti-az');

  // US-048-AC1: perakendeci "Qəbul etdim" (onay penceresiyle) → "Çatdırılıb".
  await buyerPage.getByTestId('order-confirm').click();
  const confirmDialog = buyerPage.getByTestId('order-confirm-dialog');
  await expect(confirmDialog).toContainText('geri qaytarılmır');
  await confirmDialog.getByRole('button', { name: 'Bəli, qəbul etdim' }).click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Çatdırılıb/);
  await expect(buyerPage.getByTestId('order-confirm-card')).toHaveCount(0);
  await shot(buyerPage, '19-perakendeci-teslim-edildi-az');

  // US-050-AC1: cari bakiyede borç (sipariş toplamı 12,00) iki tarafta.
  const sellerBalance = await ledgerBalances(sellerPage, sellerId);
  expect(sellerBalance).toHaveLength(1);
  expect(sellerBalance[0]?.balance).toMatch(/^12(\.00)?$/);
  const buyerBalance = await ledgerBalances(buyerPage, buyerId);
  expect(buyerBalance[0]?.balance).toMatch(/^12(\.00)?$/);

  // F5.6b-AC5 / US-050-AC3: aynı borç iki tarafın ekranında. Toptancı menüde "Cari hesab".
  await sellerPage.getByRole('link', { name: 'Cari hesab' }).first().click();
  await sellerPage.waitForURL('**/az/seller/ledger');
  const sellerCard = sellerPage.getByTestId('ledger-balance-card').filter({ hasText: buyerName });
  await expect(sellerCard).toContainText('Alacağımız');
  await expect(sellerCard.getByTestId('ledger-balance-amount')).toHaveText(/12[.,]00/);
  await shot(sellerPage, '24-toptanci-cari-liste-az');
  await buyerPage.goto('/az/buyer');
  await buyerPage.getByRole('link', { name: 'Borcum' }).first().click();
  await buyerPage.waitForURL('**/az/buyer/ledger');
  await expect(buyerPage.getByTestId('ledger-summary-balance')).toHaveText(/12[.,]00/);
  const buyerCard = buyerPage.getByTestId('ledger-balance-card').filter({ hasText: sellerName });
  await expect(buyerCard.getByTestId('ledger-balance-amount')).toHaveText(/12[.,]00/);
  await shot(buyerPage, '25-perakendeci-borcum-az');

  // US-050-AC2: hareketler; sipariş satırı sipariş detayına bağlı, yürüyen bakiye 12,00. Perakendecide düğme yok.
  await buyerCard.click();
  await expect(buyerPage.getByTestId('ledger-carry')).toBeVisible();
  const buyerEntry = buyerPage.getByTestId('ledger-entry');
  await expect(buyerEntry).toHaveCount(1);
  await expect(buyerEntry).toHaveAttribute('data-type', 'order_delivered');
  await expect(buyerEntry.getByTestId('ledger-entry-balance')).toHaveText(/12[.,]00/);
  await expect(buyerPage.getByTestId('ledger-open-opening')).toHaveCount(0);
  await expect(buyerPage.getByTestId('ledger-open-adjustment')).toHaveCount(0);

  // F5.6b-AC3: toptancı açılış bakiyesi girer (çift tıklama tek kayıt); bakiye 17,00 olur.
  await sellerCard.click();
  await sellerPage.waitForURL(/\/az\/seller\/ledger\/[0-9a-f-]{36}$/);
  await expect(sellerPage.getByTestId('ledger-entry')).toHaveCount(1);
  await sellerPage.getByTestId('ledger-open-opening').click();
  const opening = sellerPage.getByTestId('ledger-opening-dialog');
  await opening.getByTestId('ledger-entry-next').click();
  await expect(opening.getByText('Məbləği yazın.')).toBeVisible();
  await expect(opening.getByText('Səbəbi yazın.')).toBeVisible();
  await opening.getByTestId('ledger-side-debit').click();
  await opening.getByLabel('Məbləğ').fill('5,00');
  await opening.getByLabel('Səbəb').fill('Platformadan əvvəlki borc');
  await shot(sellerPage, '26-toptanci-acilis-bakiyesi-az');
  await opening.getByTestId('ledger-entry-next').click();
  await expect(opening.getByTestId('ledger-entry-review-amount')).toHaveText(/5[.,]00/);
  await opening.getByTestId('ledger-entry-submit').dblclick();
  await expect(opening).toHaveCount(0);
  await expect(sellerPage.getByTestId('ledger-detail-balance')).toHaveText(/17[.,]00/);
  await expect(
    sellerPage.locator('[data-testid="ledger-entry"][data-type="opening_balance"]'),
  ).toHaveCount(1);
  await expect(sellerPage.getByTestId('ledger-entry')).toHaveCount(2);
  await shot(sellerPage, '27-toptanci-cari-hareketler-az');

  // İkinci açılış 409 → anlaşılır bilgi ve "Düzəliş əlavə et" yolu.
  await sellerPage.getByTestId('ledger-open-opening').click();
  const again = sellerPage.getByTestId('ledger-opening-dialog');
  await again.getByTestId('ledger-side-credit').click();
  await again.getByLabel('Məbləğ').fill('1');
  await again.getByLabel('Səbəb').fill('Təkrar');
  await again.getByTestId('ledger-entry-next').click();
  await again.getByTestId('ledger-entry-submit').click();
  await expect(again.getByTestId('ledger-opening-exists')).toBeVisible();
  await again.getByRole('button', { name: 'Düzəliş əlavə et' }).click();
  await expect(sellerPage.getByTestId('ledger-adjustment-dialog')).toBeVisible();
  await sellerPage.keyboard.press('Escape');
  await expect(sellerPage.getByTestId('ledger-detail-balance')).toHaveText(/17[.,]00/);

  await buyerPage.setViewportSize({ width: 390, height: 844 });
  await buyerPage.goto('/az/buyer/orders');
  await expect(buyerPage.getByTestId('orders-row')).toHaveCount(2);
  await shot(buyerPage, '7-dar-ekran-az');

  await buyerPage.context().close();
  await sellerPage.context().close();
});

test('E2E-07 F5.5-AC7 dış kargo: firma + takip no ile gönderim, iki tarafta firma ve takip no, toptancı Teslim edildi', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const seller = await createUser('az');
  const manager = await createUser('az');
  const buyer = await createUser('az');
  const { businessId: sellerId } = await addMembership(
    seller.id,
    'seller_business_admin',
    `E2E Kargo Topdan ${id}`,
  );
  const { businessId: buyerId } = await addMembership(
    buyer.id,
    'buyer_business_admin',
    `E2E Kargo Market ${id}`,
  );
  await addBranchMember(manager.id, sellerId, 'seller_business_admin', null);
  await addSubscription(sellerId, 'pilot');
  await createSellerProfile(sellerId);
  await createActiveConnection(sellerId, buyerId, seller.id, buyer.id);
  await addSubscription(buyerId, 'buyer_free');
  await setBusinessVoen(buyerId, randomVoen());
  await createBranch(buyerId, 'Mərkəz');
  const product = `Un ${id}`;
  await sellerWithProduct(browser, seller.phone, `UN-${id}`, product, '4');

  const buyerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(buyerPage, 'az', buyer.phone);
  await buyerPage.waitForURL('**/az/buyer');
  const number = await orderFromCart(buyerPage, product, '2');

  const sellerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(sellerPage, 'az', manager.phone);
  await sellerPage.waitForURL('**/az/seller');
  await sellerPage.goto('/az/seller/orders');
  await sellerPage.getByTestId('orders-row').filter({ hasText: number }).click();
  await expect(sellerPage.getByRole('heading', { level: 1 })).toContainText(number);
  await sellerPage.getByRole('button', { name: 'Təsdiqlə', exact: true }).click();
  await sellerPage
    .getByTestId('order-approve-dialog')
    .getByRole('button', { name: 'Bəli, təsdiqlə' })
    .click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Təsdiqlənib/);
  await sellerPage.getByRole('button', { name: 'Hazırlanır' }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Hazırlanır/);

  // US-049-AC1: atama penceresinde "Kargo şirkəti"; firma ve takip no dolmadan düğme kapalı.
  await sellerPage.getByTestId('order-assign-courier').click();
  const dialog = sellerPage.getByTestId('assign-courier-dialog');
  await dialog.getByRole('radio', { name: 'Kargo şirkəti' }).click();
  const submit = dialog.getByRole('button', { name: 'Kargoya ver' });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Şirkətin adı').fill('AzərPoçt');
  await dialog.getByLabel('İzləmə nömrəsi').fill(`AZ${id}`);
  await shot(sellerPage, '14-toptanci-dis-kargo-az');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Yoldadır/);
  await expect(sellerPage.getByTestId('order-carrier-name')).toHaveText('AzərPoçt');
  await expect(sellerPage.getByTestId('order-tracking-no')).toHaveText(`AZ${id}`);
  await expect(sellerPage.getByTestId('order-assign-courier')).toHaveCount(0);

  // K1 = A: perakendeci firma ve takip noyu görür; "Teslim edildi" düğmesi yok.
  await buyerPage.goto('/az/buyer/orders');
  await buyerPage.getByTestId('orders-row').filter({ hasText: number }).click();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Yoldadır/);
  await expect(buyerPage.getByTestId('order-carrier-name')).toHaveText('AzərPoçt');
  await expect(buyerPage.getByTestId('order-tracking-no')).toHaveText(`AZ${id}`);
  await expect(buyerPage.getByTestId('order-carrier-delivered')).toHaveCount(0);
  await shot(buyerPage, '15-perakendeci-dis-kargo-az');

  // Teslimat listesinde sağlayıcı rozeti ve firma.
  await sellerPage.goto('/az/seller/deliveries');
  await expect(sellerPage.getByTestId('deliveries-carrier')).toContainText('AzərPoçt');

  // US-049-AC2: toptancı "Təhvil verildi" (onay penceresiyle) → onay bekliyor.
  await sellerPage.goto('/az/seller/orders?tab=in_progress');
  await sellerPage.getByTestId('orders-row').filter({ hasText: number }).click();
  await sellerPage.getByTestId('order-carrier-delivered').click();
  const confirm = sellerPage.getByTestId('order-carrier-delivered-dialog');
  await confirm.getByRole('button', { name: 'Bəli, təhvil verildi' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Qəbul təsdiqi gözləyir/);
  await expect(sellerPage.getByTestId('order-carrier-delivered')).toHaveCount(0);
  await buyerPage.reload();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Qəbul təsdiqi gözləyir/);
  await shot(buyerPage, '16-perakendeci-onay-bekliyor-az');

  await buyerPage.context().close();
  await sellerPage.context().close();
});

test('E2E-07 US-048-AC2 F5.3b-AC4 US-048-AC4 F5.4-AC8: denemeli yolda toptancı iptal düğmesi, perakendeci itirazı, toptancı kabulü', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const seller = await createUser('az');
  const manager = await createUser('az');
  const buyer = await createUser('az');
  const courier = await createUser('az');
  const courierName = `Kuryer Vüsal ${id}`;
  await setUserName(courier.id, courierName);
  const { businessId: sellerId } = await addMembership(
    seller.id,
    'seller_business_admin',
    `E2E İtiraz Topdan ${id}`,
  );
  const { businessId: buyerId } = await addMembership(
    buyer.id,
    'buyer_business_admin',
    `E2E İtiraz Market ${id}`,
  );
  await addBranchMember(manager.id, sellerId, 'seller_business_admin', null);
  await addBranchMember(courier.id, sellerId, 'seller_courier', null);
  await addSubscription(sellerId, 'pilot');
  await createSellerProfile(sellerId);
  await createActiveConnection(sellerId, buyerId, seller.id, buyer.id);
  await addSubscription(buyerId, 'buyer_free');
  await setBusinessVoen(buyerId, randomVoen());
  await createBranch(buyerId, 'Mərkəz');
  const product = `Şəkər ${id}`;
  await sellerWithProduct(browser, seller.phone, `SK-${id}`, product, '4');

  const buyerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(buyerPage, 'az', buyer.phone);
  await buyerPage.waitForURL('**/az/buyer');
  const number = await orderFromCart(buyerPage, product, '2');

  // Toptancı: onay → hazırlık → kargocu ata.
  const sellerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(sellerPage, 'az', manager.phone);
  await sellerPage.waitForURL('**/az/seller');
  await sellerPage.goto('/az/seller/orders');
  await sellerPage.getByTestId('orders-row').filter({ hasText: number }).click();
  await sellerPage.getByRole('button', { name: 'Təsdiqlə', exact: true }).click();
  await sellerPage
    .getByTestId('order-approve-dialog')
    .getByRole('button', { name: 'Bəli, təsdiqlə' })
    .click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Təsdiqlənib/);
  await sellerPage.getByRole('button', { name: 'Hazırlanır' }).click();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Hazırlanır/);
  await sellerPage.getByTestId('order-assign-courier').click();
  const assignDialog = sellerPage.getByTestId('assign-courier-dialog');
  await assignDialog.getByLabel('Kuryer').selectOption({ label: courierName });
  await assignDialog.getByRole('button', { name: 'Təyin et' }).click();
  await expect(assignDialog).toHaveCount(0);

  // Kargocu yola çıkar (API); denemesiz yolda toptancıda iptal düğmesi yok.
  const courierPage = await (await browser.newContext()).newPage();
  await loginThroughUi(courierPage, 'az', courier.phone);
  await courierPage.waitForURL('**/az/seller');
  await courierDepart(courierPage, sellerId);
  await sellerPage.reload();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Yoldadır/);
  await expect(sellerPage.getByRole('button', { name: 'Ləğv et', exact: true })).toHaveCount(0);

  // F5.3b-AC4: bir "teslim edilemedi" kaydından sonra iptal düğmesi görünür (gerekçe penceresi açılır).
  await courierFail(courierPage, sellerId);
  await sellerPage.reload();
  await expect(sellerPage.getByRole('button', { name: 'Ləğv et', exact: true })).toBeVisible();
  await shot(sellerPage, '20-toptanci-denemeli-iptal-az');

  // Kargocu yine de teslim eder → perakendeci itiraz eder.
  await courierDeliver(courierPage, sellerId);
  await courierPage.context().close();
  await buyerPage.goto('/az/buyer/orders');
  await buyerPage.getByTestId('orders-row').filter({ hasText: number }).click();
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Qəbul təsdiqi gözləyir/);
  await buyerPage.getByTestId('order-dispute').click();
  const dialog = buyerPage.getByTestId('order-dispute-dialog');
  // Tür ve açıklama olmadan gönderilmez.
  await dialog.getByTestId('order-dispute-submit').click();
  await expect(dialog.getByText('Problemi seçin.')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Zədəli məhsul' }).check();
  await dialog.getByLabel('İzah').fill('Qutular əzilib, 3 ədəd zədəlidir');
  await shot(buyerPage, '21-perakendeci-itiraz-penceresi-az');
  await dialog.getByTestId('order-dispute-submit').click();
  await expect(dialog).toHaveCount(0);
  await expect(buyerPage.getByTestId('order-status').first()).toHaveText(/Etiraz edilib/);
  await expect(buyerPage.getByTestId('order-dispute-card')).toContainText('Zədəli məhsul');
  await expect(buyerPage.getByTestId('order-confirm-card')).toHaveCount(0);

  // Toptancı itirazı iki tarafla aynı içerikte görür.
  await sellerPage.reload();
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Etiraz edilib/);
  await expect(sellerPage.getByTestId('order-dispute-text')).toHaveText(
    'Qutular əzilib, 3 ədəd zədəlidir',
  );
  await expect(sellerPage.getByTestId('order-dispute-type')).toHaveText('Zədəli məhsul');
  await shot(sellerPage, '22-toptanci-itiraz-karti-az');

  // Cari: itirazda borç yazılmaz (çözüm F5.4).
  const open = await ledgerBalances(sellerPage, sellerId);
  expect(open.filter((row) => Number(row.balance) !== 0)).toHaveLength(0);

  // F5.4-AC8: toptancı kabul eder — 2 → 1 teslim; önizleme yeni toplamı gösterir; not zorunlu.
  const oldTotal = (await sellerPage.getByTestId('order-total').first().textContent()) ?? '';
  await sellerPage.getByTestId('order-dispute-resolve').click();
  const resolve = sellerPage.getByTestId('order-resolve-dialog');
  await resolve.getByTestId('order-resolve-next').click();
  await expect(resolve.getByText('Qərarı seçin.', { exact: true })).toBeVisible();
  await resolve.getByTestId('order-resolve-accept').check();
  await resolve.getByTestId('order-resolve-qty').fill('1');
  const preview = resolve.getByTestId('order-resolve-preview');
  await expect(preview).toContainText(oldTotal.trim());
  await resolve.getByTestId('order-resolve-next').click();
  await expect(resolve.getByText('Qeyd yazın.', { exact: true })).toBeVisible();
  await resolve.getByTestId('order-resolve-note').fill('1 ədəd zədəli çıxıldı');
  await shot(sellerPage, '23-toptanci-itiraz-cozumu-az');
  await resolve.getByTestId('order-resolve-next').click();
  const debt = (await resolve.getByTestId('order-resolve-review-debt').textContent()) ?? '';
  await resolve.getByTestId('order-resolve-submit').click();
  await expect(resolve).toHaveCount(0);
  await expect(sellerPage.getByTestId('order-status').first()).toHaveText(/Çatdırılıb/);
  await expect(sellerPage.getByTestId('order-total').first()).toHaveText(debt.trim());
  await expect(sellerPage.getByTestId('order-dispute-status')).toHaveText('Qəbul edilib');

  // Perakendeci: karar, not ve "teslim edilen" miktar; cariye tek borç (yarı tutar).
  await buyerPage.reload();
  await expect(buyerPage.getByTestId('order-dispute-status')).toHaveText('Qəbul edilib');
  await expect(buyerPage.getByTestId('order-dispute-resolution')).toContainText(
    '1 ədəd zədəli çıxıldı',
  );
  await expect(buyerPage.getByTestId('order-item-delivered')).toContainText('1');
  await shot(buyerPage, '24-perakendeci-itiraz-sonucu-az');
  const after = (await ledgerBalances(sellerPage, sellerId)).filter(
    (row) => Number(row.balance) !== 0,
  );
  expect(after).toHaveLength(1);

  await buyerPage.context().close();
  await sellerPage.context().close();
});
