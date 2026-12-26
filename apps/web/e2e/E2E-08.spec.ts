// E2E-08 (web, F5.7b + F5.8) — tahsilat girilir → bakiye sıfırlanır → ekstre PDF istenir.
// Toptancının açılış borcu (50) API ile girilir. Muhasebe (İşletme Admini) cari detayından 30 tahsilat
// girer (çift tıklama tek kayıt), bakiye 20 olur. Satış temsilcisi aynı müşteriye 20 girer: "muhasebe
// onayına gider", bakiye değişmez. Muhasebe "Tahsilatlar"da temsilcinin adıyla kaydı görür, onaylar;
// bakiye iki tarafta 0. Kargocu nakdi listesi (boş) açılır. F5.8: muhasebe ve perakendeci cari
// detayından "Ekstre (PDF)" ister → `POST /statements` 202 ve "Hazırlanır…"; "Bütün dövr" seçiliyken
// düğme pasif; temsilcide (documents.generate yok) düğme yok. E2E ortamında worker yok (Mimar E4):
// PDF içeriği statement.int testinde doğrulanır. SHOTS verilirse ekran görüntüsü.
import { expect, type Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  addBranchMember,
  addMembership,
  addSubscription,
  createActiveConnection,
  createSellerProfile,
  createUser,
  ledgerBalances,
  loginThroughUi,
  postOpeningDebit,
  setConnectionSalesRep,
  setUserName,
} from './fixtures';

test.describe.configure({ timeout: 180_000 });

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS !== undefined && SHOTS !== '') {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

/** Cari detayındaki "Tahsilat gir" penceresi: tutar, nakit, bugün → özet → kaydet (çift tıklama). */
async function enterPayment(page: Page, amount: string, expectReview: boolean): Promise<void> {
  await page.getByTestId('ledger-open-payment').click();
  const dialog = page.getByTestId('payment-dialog');
  await expect(dialog.getByTestId('payment-needs-review')).toHaveCount(expectReview ? 1 : 0);
  await dialog.getByTestId('payment-next').click();
  // Boş form: tutar ve yöntem zorunlu (F5.7b-AC2).
  await expect(dialog.getByText('Məbləği yazın.')).toBeVisible();
  await expect(dialog.getByText('Ödəniş üsulunu seçin.')).toBeVisible();
  await dialog.locator('#payment-amount').fill(amount);
  await dialog.getByTestId('payment-method-cash').click();
  await dialog.getByTestId('payment-next').click();
  await expect(dialog.getByTestId('payment-review-amount')).toHaveText(
    new RegExp(`${amount}[.,]00`),
  );
  await dialog.getByTestId('payment-submit').dblclick();
  await expect(dialog).toHaveCount(0);
}

test('E2E-08 US-051-AC1 US-051-AC4 F5.7b-AC1 F5.7b-AC3 F5.7b-AC5 US-052-AC1: tahsilat → bakiye düşer; temsilci tahsilatı onayla → iki tarafta bakiye 0 → ekstre PDF istenir', async ({
  browser,
}) => {
  const id = randomUUID().replaceAll('-', '').slice(0, 6);
  const accountant = await createUser('az');
  const rep = await createUser('az');
  const buyer = await createUser('az');
  const sellerName = `E2E Gəncə Topdan ${id}`;
  const buyerName = `E2E Bazar ${id}`;
  const repName = `Nümayəndə Rəşad ${id}`;
  const { businessId: sellerId } = await addMembership(
    accountant.id,
    'seller_business_admin',
    sellerName,
  );
  const { businessId: buyerId } = await addMembership(buyer.id, 'buyer_business_admin', buyerName);
  await setUserName(rep.id, repName);
  await addBranchMember(rep.id, sellerId, 'seller_sales_rep', null);
  await addSubscription(sellerId, 'pilot');
  await addSubscription(buyerId, 'buyer_free');
  await createSellerProfile(sellerId);
  const connectionId = await createActiveConnection(sellerId, buyerId, accountant.id, buyer.id);
  await setConnectionSalesRep(sellerId, connectionId, rep.id);

  // Muhasebe: açılış borcu 50 (API), sonra ekrandan 30 tahsilat → bakiye 20.
  const sellerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(sellerPage, 'az', accountant.phone);
  await sellerPage.waitForURL('**/az/seller');
  await postOpeningDebit(sellerPage, sellerId, buyerId, '50.00');
  await sellerPage.goto(`/az/seller/ledger/${buyerId}`);
  await expect(sellerPage.getByTestId('ledger-detail-balance')).toHaveText(/50[.,]00/);
  await enterPayment(sellerPage, '30', false);
  await expect(sellerPage.getByTestId('ledger-detail-balance')).toHaveText(/20[.,]00/);
  await expect(sellerPage.locator('[data-testid="ledger-entry"][data-type="payment"]')).toHaveCount(
    1,
  );
  await shot(sellerPage, '1-tahsilat-kaydedildi');

  // Temsilci: aynı müşteriye 20 → "muhasebe onayına gider"; cari değişmez.
  const repPage = await (await browser.newContext()).newPage();
  await loginThroughUi(repPage, 'az', rep.phone);
  await repPage.waitForURL('**/az/seller');
  await repPage.goto(`/az/seller/ledger/${buyerId}`);
  await expect(repPage.getByTestId('ledger-detail-balance')).toHaveText(/20[.,]00/);
  await enterPayment(repPage, '20', true);
  await expect(repPage.getByTestId('ledger-detail-balance')).toHaveText(/20[.,]00/);
  // F5.8 (Mimar E6): temsilcide documents.generate yok → "Ekstre" düğmesi yok.
  await expect(repPage.getByTestId('ledger-statement')).toHaveCount(0);
  // Temsilcinin onay düğmesi yok (ledger.payment.review yok).
  await repPage.goto('/az/seller/payments');
  await repPage.getByTestId('payments-tab-pending_review').click();
  await expect(repPage.getByTestId('payments-row')).toHaveCount(1);
  await expect(repPage.getByTestId('payments-approve')).toHaveCount(0);

  // Muhasebe: onay bekleyen sekmesinde temsilcinin adı; onaylar → bakiye 0.
  await sellerPage.getByRole('link', { name: 'Ödənişlər' }).first().click();
  await sellerPage.waitForURL('**/az/seller/payments');
  const pending = sellerPage.getByTestId('payments-row');
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText(repName);
  await expect(pending).toContainText(buyerName);
  await shot(sellerPage, '2-onay-bekleyen');
  await pending.getByTestId('payments-approve').click();
  const review = sellerPage.getByTestId('payment-review-post');
  await review.getByTestId('payment-review-submit').dblclick();
  await expect(review).toHaveCount(0);
  await expect(sellerPage.getByTestId('payments-row')).toHaveCount(0);
  await sellerPage.getByTestId('payments-tab-posted').click();
  await expect(sellerPage.getByTestId('payments-row')).toHaveCount(2);

  const sellerBalance = await ledgerBalances(sellerPage, sellerId);
  expect(sellerBalance).toEqual([expect.objectContaining({ currency: 'AZN', balance: '0.00' })]);
  await sellerPage.goto(`/az/seller/ledger/${buyerId}`);
  await expect(sellerPage.getByTestId('ledger-detail-balance')).toHaveText(/0[.,]00/);
  await expect(sellerPage.locator('[data-testid="ledger-entry"][data-type="payment"]')).toHaveCount(
    2,
  );

  // Perakendeci "Borcum": aynı bakiye 0.
  const buyerPage = await (await browser.newContext()).newPage();
  await loginThroughUi(buyerPage, 'az', buyer.phone);
  await buyerPage.waitForURL('**/az/buyer');
  await buyerPage.goto('/az/buyer/ledger');
  await expect(buyerPage.getByTestId('ledger-summary-balance')).toHaveText(/0[.,]00/);
  const buyerBalance = await ledgerBalances(buyerPage, buyerId);
  expect(buyerBalance).toEqual([expect.objectContaining({ currency: 'AZN', balance: '0.00' })]);
  await shot(buyerPage, '3-borcum-sifir');

  // F5.8 (US-052 AC1): muhasebe ekstre ister (varsayılan son 90 gün) → 202, "Hazırlanır…".
  await sellerPage.goto(`/az/seller/ledger/${buyerId}`);
  const statementButton = sellerPage.getByTestId('ledger-statement');
  await expect(statementButton).toHaveText('Ekstre (PDF)');
  const [statementResponse] = await Promise.all([
    sellerPage.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/statements') && response.request().method() === 'POST',
    ),
    statementButton.click(),
  ]);
  expect(statementResponse.status()).toBe(202);
  expect(await statementResponse.json()).toMatchObject({ status: 'pending', downloadUrl: null });
  await expect(statementButton).toHaveText('Hazırlanır…');
  await shot(sellerPage, '4-ekstre-hazirlanir');
  // "Bütün dövr": aralık yok → düğme pasif + ipucu.
  await sellerPage.goto(`/az/seller/ledger/${buyerId}`);
  await sellerPage.getByTestId('ledger-range-all').click();
  await expect(sellerPage.getByTestId('ledger-statement')).toBeDisabled();
  await expect(sellerPage.getByText('Ekstre üçün tarix aralığı seçin.')).toBeVisible();

  // Perakendeci admini de kendi tarafından ekstre ister.
  await buyerPage.goto(`/az/buyer/ledger/${sellerId}`);
  const [buyerStatement] = await Promise.all([
    buyerPage.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/statements') && response.request().method() === 'POST',
    ),
    buyerPage.getByTestId('ledger-statement').click(),
  ]);
  expect(buyerStatement.status()).toBe(202);

  // Kargocu nakdi listesi (bu senaryoda kapıda tahsilat yok → boş durum).
  await sellerPage.goto('/az/seller/courier-cash');
  await expect(sellerPage.getByText('Kuryerlərdə nağd yoxdur')).toBeVisible();
});
