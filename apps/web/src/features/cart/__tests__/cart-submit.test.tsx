// F4.2b sepet gönderimi ve şube onayı render testleri (US-041 AC1–AC4, US-042 AC3–AC4, US-006 AC4;
// V6). Sayfa akışı E2E-06'da.
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../admin-sellers/api';
import type { Cart } from '../api';
import { PendingBanner, ResultCard, ReturnedBanner, SubmitPanel } from '../cart-submit';

const messages = {
  cart: {
    pending_approval: 'Səbət təsdiq gözləyir',
    status: {
      unavailable: 'Artıq alına bilməz',
      no_price: 'Qiymət yoxdur',
      blocked_by_stock: 'Stokda yoxdur',
    },
    submit: {
      send: 'Sifarişi göndər',
      request_approval: 'Təsdiqə göndər',
      sending: 'Göndərilir…',
      hint_send: 'Ayrıca sifariş',
      hint_approval: 'Filial admini təsdiqləyir',
      held: 'Göndərilməyəcək: {count}',
      fix: { business_profile: 'VÖEN-i daxil edin', branches: 'Ünvanı daxil edin' },
    },
    approval: {
      waiting: '{name} {at} göndərib (gözləyin)',
      review: '{name} {at} göndərib (yoxlayın)',
      hint: 'Təsdiqləyin',
      approve: 'Təsdiqlə və göndər',
      return: 'Geri göndər',
    },
    returned: { title: 'Geri qaytarılıb' },
    result: {
      title: 'Sifarişlər göndərildi',
      none_title: 'Sifariş yaranmadı',
      none_body: 'Məhsullar səbətdə qalıb',
      order: 'Sifariş № {number}',
      skipped_groups: 'Göndərilməyən qruplar',
      skipped_items: 'Səbətdə qalan məhsullar',
      price_changed: 'Qiyməti dəyişən',
      close: 'Bağla',
    },
  },
  errors: {
    VOEN_REQUIRED: 'VÖEN lazımdır',
    BRANCH_ADDRESS_REQUIRED: 'Ünvan lazımdır',
    CART_EMPTY: 'Səbət boşdur',
    BELOW_MIN_ORDER_AMOUNT: 'Minimumdan az',
    INTERNAL_ERROR: 'Xəta',
  },
};

function wrap(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="az" messages={messages} timeZone="Asia/Baku">
      {node}
    </NextIntlClientProvider>,
  );
}

function cart(overrides: Partial<Cart> = {}): Cart {
  return {
    branchId: '0195f3b2-0000-7000-8000-0000000000f1',
    status: 'open',
    approvalRequired: false,
    submittedBy: null,
    submittedAt: null,
    returnNote: null,
    groups: [],
    ...overrides,
  };
}

const noop = () => undefined;
const panel = (
  value: Cart,
  mode: Parameters<typeof SubmitPanel>[0]['mode'],
  error: unknown = null,
) =>
  wrap(
    <SubmitPanel
      cart={value}
      mode={mode}
      busy={false}
      error={error}
      onSubmit={noop}
      onApprove={noop}
      onReturn={noop}
    />,
  );

describe('F4.2b SubmitPanel', () => {
  it('F4.2b-AC4 doğrudan gönderimde "Sifarişi göndər"', () => {
    const html = panel(cart(), 'send');
    expect(html).toContain('Sifarişi göndər');
    expect(html).not.toContain('Təsdiqə göndər');
  });

  it('F4.2b-AC1 onay gereken şubede "Təsdiqə göndər" ve açıklama', () => {
    const html = panel(cart({ approvalRequired: true }), 'request_approval');
    expect(html).toContain('Təsdiqə göndər');
    expect(html).toContain('Filial admini təsdiqləyir');
  });

  it('F4.2b-AC2 onaylayıcıya iki düğme; çalışana panel yok', () => {
    const pending = cart({ status: 'pending_approval', approvalRequired: true });
    const html = panel(pending, 'approve');
    expect(html).toContain('Təsdiqlə və göndər');
    expect(html).toContain('Geri göndər');
    expect(panel(pending, 'waiting')).toBe('');
    expect(panel(cart(), 'none')).toBe('');
  });

  it('F4.2b-AC6 VÖEN ve adres hatası düzeltme ekranına bağlanır', () => {
    const voen = panel(cart(), 'send', new ApiError({ code: 'VOEN_REQUIRED' }, 422));
    expect(voen).toContain('VÖEN lazımdır');
    expect(voen).toContain('href="/az/buyer/profile"');
    const address = panel(cart(), 'send', new ApiError({ code: 'BRANCH_ADDRESS_REQUIRED' }, 422));
    expect(address).toContain('href="/az/buyer/branches"');
    const other = panel(cart(), 'send', new ApiError({ code: 'CART_EMPTY' }, 422));
    expect(other).toContain('Səbət boşdur');
    expect(other).not.toContain('href=');
  });
});

describe('F4.2b şeritler', () => {
  const pending = cart({
    status: 'pending_approval',
    submittedBy: { userId: 'u1', name: 'Aysel' },
    submittedAt: '2026-12-08T10:00:00Z',
  });

  it('F4.2b-AC1 onay bekleyen sepette gönderen ve zaman', () => {
    const html = wrap(
      <PendingBanner cart={pending} approver={false} formatAt={() => '08.12 14:00'} />,
    );
    expect(html).toContain('Aysel 08.12 14:00 göndərib (gözləyin)');
    const approverHtml = wrap(<PendingBanner cart={pending} approver formatAt={() => 'x'} />);
    expect(approverHtml).toContain('(yoxlayın)');
  });

  it('F4.2b-AC3 geri gönderilen sepette not görünür', () => {
    const html = wrap(<ReturnedBanner note="Şampunu azaldın" />);
    expect(html).toContain('Geri qaytarılıb');
    expect(html).toContain('Şampunu azaldın');
  });
});

describe('F4.2b-AC5 ResultCard', () => {
  it('siparişler, gönderilemeyen gruplar, sepette kalan ve fiyatı değişen satırlar', () => {
    const html = wrap(
      <ResultCard
        onClose={noop}
        result={{
          orders: [
            {
              id: 'o1',
              number: '2026-000001',
              sellerName: 'Bakı Topdan',
              total: { amount: '150.00', currency: 'AZN' },
            },
            {
              id: 'o2',
              number: '2026-000007',
              sellerName: 'Gəncə Ərzaq',
              total: { amount: '24.00', currency: 'AZN' },
            },
          ],
          skippedGroups: [{ sellerName: 'Sumqayıt', reason: 'BELOW_MIN_ORDER_AMOUNT' }],
          skippedItems: [{ name: 'Sabun', sellerName: 'Bakı Topdan', status: 'no_price' }],
          priceChanged: ['Şampun'],
        }}
      />,
    );
    expect(html).toContain('Sifarişlər göndərildi');
    expect(html.match(/data-testid="cart-result-order"/g)).toHaveLength(2);
    expect(html).toContain('Sifariş № 2026-000001');
    expect(html).toContain('Sumqayıt');
    expect(html).toContain('Minimumdan az');
    expect(html).toContain('Sabun');
    expect(html).toContain('Qiymət yoxdur');
    expect(html).toContain('Şampun');
  });

  it('hiç sipariş yoksa "Sifariş yaranmadı"', () => {
    const html = wrap(
      <ResultCard
        onClose={noop}
        result={{
          orders: [],
          skippedGroups: [{ sellerName: 'Sumqayıt', reason: 'BELOW_MIN_ORDER_AMOUNT' }],
          skippedItems: [],
          priceChanged: [],
        }}
      />,
    );
    expect(html).toContain('Sifariş yaranmadı');
    expect(html).not.toContain('Sifarişlər göndərildi');
  });
});
