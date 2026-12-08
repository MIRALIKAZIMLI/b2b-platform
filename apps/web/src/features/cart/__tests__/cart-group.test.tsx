// F4.1b sepet ekranı render testleri (US-040 AC1–AC4; S1 = B, S2 = A, S4 = A, S5 = A). Sunucu tarafı
// render ile metin ve durum öznitelikleri denetlenir; sayfa akışı E2E-06'da (F4.2b).
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BrowseProduct } from '../../browse/api';
import { AddToCart } from '../add-to-cart';
import { type CartGroup, type CartLine, cartLineCount, cartQtyByPackaging } from '../api';
import { CartGroupCard, type CartLineActions } from '../cart-group';
import { CartSummary } from '../cart-summary';

const messages = {
  cart: {
    added_by: 'Əlavə etdi: {name}',
    price_changed: 'Qiymət dəyişib',
    tier_applied: 'Pilləli endirim',
    stock_warning: 'Stokda {qty} {unit} var.',
    rounded: '{requested} {unit} → {qty} {unit}',
    remove: 'Sil: {name}',
    line_count: '{count} məhsul',
    connection_inactive: 'Əlaqə aktiv deyil',
    below_minimum: 'Minimum {amount}',
    credit_limit_warning: 'Kredit limiti {amount}',
    subtotal: 'Ara cəm',
    vat: 'ƏDV',
    total: 'Ödəniləcək',
    status: {
      unavailable: 'Artıq alına bilməz',
      no_price: 'Qiymət yoxdur',
      blocked_by_stock: 'Stokda yoxdur',
    },
    qty: { decrease: 'Azalt', increase: 'Artır', label: 'Miqdar ({unit})' },
    add: {
      button: 'Səbətə at',
      adding: 'Əlavə edilir…',
      in_cart: 'Səbətdə',
      no_price: 'Qiymət yoxdur, əlavə edilməz',
      out_of_stock: 'Stokda yoxdur, əlavə edilməz',
    },
    summary: {
      title: 'Xülasə',
      counts: '{sellers} topdançı · {lines} məhsul',
      warnings: '{count} qrupda xəbərdarlıq',
      note: 'Qiymətlər yenilənir',
    },
  },
  errors: { CART_ITEM_LIMIT: 'Səbət limiti dolub', INTERNAL_ERROR: 'Xəta' },
};

const AZN = (amount: string) => ({ amount, currency: 'AZN' });

function line(overrides: Partial<CartLine> = {}): CartLine {
  return {
    packagingId: '0195f3b2-0000-7000-8000-0000000000a1',
    productId: '0195f3b2-0000-7000-8000-0000000000b1',
    variantId: '0195f3b2-0000-7000-8000-0000000000c1',
    name: 'Şampun 400 ml',
    sku: 'SMP-400',
    salesUnit: 'PCE',
    minOrderQty: '1',
    orderMultiple: '1',
    qty: '12',
    status: 'ok',
    price: {
      unitPrice: AZN('20.0000'),
      source: 'customer_price',
      tierDiscountPercent: null,
      branchDiscountPercent: null,
      finalUnitPrice: AZN('20.0000'),
      vatIncluded: true,
      vatRate: '18',
    },
    lineTotal: AZN('240.00'),
    priceChanged: false,
    previousUnitPrice: null,
    tierApplied: false,
    stockWarning: null,
    qtyRounded: false,
    requestedQty: null,
    addedBy: { userId: '0195f3b2-0000-7000-8000-0000000000d1', name: 'Aysel' },
    ...overrides,
  };
}

function group(overrides: Partial<CartGroup> = {}): CartGroup {
  return {
    sellerId: '0195f3b2-0000-7000-8000-0000000000e1',
    sellerName: 'Bakı Topdan',
    connectionActive: true,
    currency: 'AZN',
    subtotal: AZN('203.39'),
    vatTotal: AZN('36.61'),
    total: AZN('240.00'),
    minOrderAmount: null,
    belowMinimum: false,
    creditLimit: null,
    creditLimitWarning: false,
    items: [line()],
    ...overrides,
  };
}

const actions: CartLineActions = {
  editable: true,
  pendingPackagingId: null,
  lineError: null,
  onChange: () => undefined,
};

function wrap(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="az" messages={messages} timeZone="Asia/Baku">
      {node}
    </NextIntlClientProvider>,
  );
}

const renderGroup = (value: CartGroup, overrides: Partial<CartLineActions> = {}) =>
  wrap(
    <CartGroupCard group={value} unitText={() => 'ədəd'} actions={{ ...actions, ...overrides }} />,
  );

describe('F4.1b sepet grubu', () => {
  it('F4.1b-AC1 satırda ekleyen kişi, miktar seçici ve silme düğmesi görünür', () => {
    const html = renderGroup(group());
    expect(html).toContain('Bakı Topdan');
    expect(html).toContain('Əlavə etdi: Aysel');
    expect(html).toContain('data-testid="cart-qty"');
    expect(html).toContain('value="12"');
    expect(html).toContain('aria-label="Sil: Şampun 400 ml"');
  });

  it('F4.1b-AC2 grup ara toplamı, KDV ve ödenecek tutar; uyarı yoksa uyarı kutusu yok', () => {
    const html = renderGroup(group());
    expect(html).toContain('Ara cəm');
    expect(html).toMatch(/203[.,]39/);
    expect(html).toMatch(/36[.,]61/);
    expect(html).toMatch(/240[.,]00/);
    expect(html).not.toContain('cart-below-minimum');
    expect(html).not.toContain('cart-credit-limit');
    expect(html).not.toContain('cart-connection-inactive');
  });

  it('F4.1b-AC2 en az tutar (S5 = A) ve kredi limiti (S4 = A) uyarıları tutarla görünür', () => {
    const html = renderGroup(
      group({
        minOrderAmount: AZN('500.00'),
        belowMinimum: true,
        creditLimit: AZN('100.00'),
        creditLimitWarning: true,
      }),
    );
    expect(html).toContain('data-testid="cart-below-minimum"');
    expect(html).toMatch(/Minimum 500[.,]00/);
    expect(html).toContain('data-testid="cart-credit-limit"');
    expect(html).toMatch(/Kredit limiti 100[.,]00/);
  });

  it('F4.1b-AC2 bağlantısı bitmiş toptancı grubu işaretlenir', () => {
    expect(renderGroup(group({ connectionActive: false }))).toContain(
      'data-testid="cart-connection-inactive"',
    );
  });

  it('F4.1b-AC3 yuvarlanan miktar istenen ve yazılan miktarla gösterilir', () => {
    const html = renderGroup(
      group({ items: [line({ qty: '12', qtyRounded: true, requestedQty: '10' })] }),
    );
    expect(html).toContain('data-testid="cart-rounded"');
    expect(html).toContain('10 ədəd → 12 ədəd');
  });

  it('F4.1b-AC4 değişen fiyat rozetli, eski fiyat üstü çizili; kademe rozeti', () => {
    const html = renderGroup(
      group({
        items: [line({ priceChanged: true, previousUnitPrice: AZN('18.0000'), tierApplied: true })],
      }),
    );
    expect(html).toContain('Qiymət dəyişib');
    expect(html).toMatch(/line-through[^>]*>18[.,]00/);
    expect(html).toContain('Pilləli endirim');
  });

  it('F4.1b-AC5 alınamaz / fiyatsız / stoksuz satır: durum rozeti, "+" kapalı, silme açık', () => {
    for (const [status, text] of [
      ['unavailable', 'Artıq alına bilməz'],
      ['no_price', 'Qiymət yoxdur'],
      ['blocked_by_stock', 'Stokda yoxdur'],
    ] as const) {
      const html = renderGroup(group({ items: [line({ status, lineTotal: null })] }));
      expect(html).toContain(`data-status="${status}"`);
      expect(html).toContain(text);
      expect(html).toMatch(/disabled="" aria-label="Artır"/);
      expect(html).toContain('aria-label="Sil: Şampun 400 ml"');
    }
  });

  it('F4.1b-AC6 S2 = A stoktan fazla miktar satırda stok uyarısıyla', () => {
    const html = renderGroup(group({ items: [line({ stockWarning: { availableQty: '5' } })] }));
    expect(html).toContain('data-testid="cart-stock-warning"');
    expect(html).toContain('Stokda 5 ədəd var.');
  });

  it('F4.1b-AC7 onay bekleyen sepet salt okunur; satır hatası yalnız o satırda', () => {
    const readOnly = renderGroup(group(), { editable: false });
    expect(readOnly).not.toContain('data-testid="cart-qty"');
    expect(readOnly).not.toContain('Sil: ');
    const failed = renderGroup(group(), {
      lineError: {
        packagingId: '0195f3b2-0000-7000-8000-0000000000a1',
        error: { code: 'CART_ITEM_LIMIT' },
      },
    });
    expect(failed).toContain('Səbət limiti dolub');
  });

  it('F4.1b-AC2 özet toptancı başına toplam ve uyarılı grup sayısı', () => {
    const cart = {
      branchId: '0195f3b2-0000-7000-8000-0000000000f1',
      status: 'open' as const,
      approvalRequired: false,
      submittedBy: null,
      submittedAt: null,
      returnNote: null,
      groups: [group(), group({ sellerId: 'x', sellerName: 'Gəncə Ərzaq', belowMinimum: true })],
    };
    const html = wrap(<CartSummary cart={cart} lineCount={cartLineCount(cart)} />);
    expect(html).toContain('2 topdançı · 2 məhsul');
    expect(html).toContain('Gəncə Ərzaq');
    expect(html).toContain('1 qrupda xəbərdarlıq');
    expect(cartQtyByPackaging(cart).get('0195f3b2-0000-7000-8000-0000000000a1')).toBe('12');
  });
});

function product(overrides: Partial<BrowseProduct> = {}): BrowseProduct {
  return {
    productId: '0195f3b2-0000-7000-8000-000000000001',
    variantId: '0195f3b2-0000-7000-8000-000000000002',
    packagingId: '0195f3b2-0000-7000-8000-000000000003',
    sellerId: '0195f3b2-0000-7000-8000-000000000004',
    sellerName: 'Bakı Topdan',
    name: 'Şampun 400 ml',
    sku: 'SMP-400',
    attributes: {},
    brand: null,
    imageUrl: null,
    salesUnit: 'PCE',
    baseQtyPerUnit: '1',
    minOrderQty: '6',
    orderMultiple: '6',
    price: line().price,
    stock: { state: 'in_stock', lowQty: null },
    isFavorite: false,
    ...overrides,
  };
}

const renderAdd = (item: BrowseProduct, qtyInCart: string | null, error: unknown = null) =>
  wrap(
    <AddToCart
      item={item}
      unitLabel="ədəd"
      qtyInCart={qtyInCart}
      pending={false}
      error={error}
      onChange={() => undefined}
    />,
  );

describe('F4.1b ürün kartında "Səbətə at"', () => {
  it('F4.1b-AC1 sepette yoksa düğme, sepetteyse miktar seçici', () => {
    const add = renderAdd(product(), null);
    expect(add).toContain('Səbətə at');
    expect(add).not.toContain('data-testid="cart-qty"');
    const inCart = renderAdd(product(), '12');
    expect(inCart).toContain('Səbətdə');
    expect(inCart).toContain('value="12"');
  });

  it('F4.1b-AC5 S1 = B fiyatı olmayan ve stokta olmayan ürün eklenemez (düğme kapalı, neden yazılı)', () => {
    const noPrice = renderAdd(
      product({ price: { ...line().price, unitPrice: null, finalUnitPrice: null } }),
      null,
    );
    expect(noPrice).toMatch(/disabled=""[^>]*>.*Səbətə at/s);
    expect(noPrice).toContain('Qiymət yoxdur, əlavə edilməz');
    const out = renderAdd(product({ stock: { state: 'out_of_stock', lowQty: null } }), null);
    expect(out).toContain('Stokda yoxdur, əlavə edilməz');
  });

  it('F4.1b-AC7 sunucu hatası kartta çeviriyle', () => {
    expect(renderAdd(product(), null, { code: 'CART_ITEM_LIMIT' })).toContain('Səbət limiti dolub');
  });
});
