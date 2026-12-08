// F4.2b (US-041 AC1–AC4, US-042 AC3–AC4, US-006 AC4; V6): gönderim paneli kararları, hata
// yönlendirmesi ve sonuç görünümü. Web ve mobil aynı fonksiyonları kullanır.
import { describe, expect, it } from 'vitest';
import {
  cartEditable,
  cartHeldGroupCount,
  cartResultView,
  cartReturnNoteValid,
  cartSubmitFix,
  cartSubmitMode,
  cartSubmitPermissions,
} from '../cart-submit';

const employee = cartSubmitPermissions([{ code: 'cart.edit' }, { code: 'cart.submit' }]);
const approver = cartSubmitPermissions([
  { code: 'cart.edit' },
  { code: 'cart.submit' },
  { code: 'cart.approve' },
]);
const staff = cartSubmitPermissions([{ code: 'cart.edit' }]);

describe('F4.2b cartSubmitMode', () => {
  it('F4.2b-AC1 onay gereken şubede çalışan onaya gönderir', () => {
    expect(cartSubmitMode({ status: 'open', approvalRequired: true }, employee)).toBe(
      'request_approval',
    );
  });

  it('F4.2b-AC4 onay gerekmiyorsa doğrudan gönderir', () => {
    expect(cartSubmitMode({ status: 'open', approvalRequired: false }, employee)).toBe('send');
  });

  it('F4.2b-AC4 K1 = A: onaylayıcının kendi gönderimi doğrudan', () => {
    expect(cartSubmitMode({ status: 'open', approvalRequired: true }, approver)).toBe('send');
  });

  it('F4.2b-AC2 onay bekleyen sepette onaylayıcı onaylar, çalışan bekler', () => {
    const pending = { status: 'pending_approval', approvalRequired: true } as const;
    expect(cartSubmitMode(pending, approver)).toBe('approve');
    expect(cartSubmitMode(pending, employee)).toBe('waiting');
    expect(cartSubmitMode(pending, staff)).toBe('waiting');
  });

  it('F4.2b-AC1 cart.submit yoksa gönderim paneli yok', () => {
    expect(cartSubmitMode({ status: 'open', approvalRequired: false }, staff)).toBe('none');
  });

  it('F4.2b-AC1 onay bekleyen sepet yalnız onaylayıcıya düzenlenebilir (K2)', () => {
    expect(cartEditable({ status: 'open' }, employee)).toBe(true);
    expect(cartEditable({ status: 'pending_approval' }, employee)).toBe(false);
    expect(cartEditable({ status: 'pending_approval' }, approver)).toBe(true);
  });
});

describe('F4.2b-AC6 cartSubmitFix', () => {
  it('VÖEN yoksa profil, adres yoksa şubeler; diğerleri yok', () => {
    expect(cartSubmitFix('VOEN_REQUIRED')).toBe('business_profile');
    expect(cartSubmitFix('BRANCH_ADDRESS_REQUIRED')).toBe('branches');
    expect(cartSubmitFix('CART_EMPTY')).toBeNull();
  });
});

describe('F4.2b-AC3 cartReturnNoteValid', () => {
  it('boş ve 500 karakteri aşan not geçersiz', () => {
    expect(cartReturnNoteValid('   ')).toBe(false);
    expect(cartReturnNoteValid('Miqdarı azaldın')).toBe(true);
    expect(cartReturnNoteValid('a'.repeat(500))).toBe(true);
    expect(cartReturnNoteValid('a'.repeat(501))).toBe(false);
  });
});

describe('F4.2b-AC5 cartResultView', () => {
  const before = {
    groups: [
      {
        sellerId: 's1',
        sellerName: 'Bakı Topdan',
        items: [
          { packagingId: 'p1', name: 'Şampun' },
          { packagingId: 'p2', name: 'Sabun' },
        ],
      },
      { sellerId: 's2', sellerName: 'Gəncə Ərzaq', items: [{ packagingId: 'p3', name: 'Krem' }] },
    ],
  };

  it('kimlikleri sepetteki adlara çevirir', () => {
    const view = cartResultView(
      {
        orders: [
          {
            id: 'o1',
            number: '2026-000001',
            sellerId: 's1',
            total: { amount: '20.00', currency: 'AZN' },
          },
        ],
        skippedGroups: [{ sellerId: 's2', reason: 'BELOW_MIN_ORDER_AMOUNT' }],
        skippedItems: [{ sellerId: 's1', packagingId: 'p2', status: 'no_price' }],
        priceChangedPackagingIds: ['p1'],
      },
      before,
    );
    expect(view).toEqual({
      orders: [
        {
          id: 'o1',
          number: '2026-000001',
          sellerName: 'Bakı Topdan',
          total: { amount: '20.00', currency: 'AZN' },
        },
      ],
      skippedGroups: [{ sellerName: 'Gəncə Ərzaq', reason: 'BELOW_MIN_ORDER_AMOUNT' }],
      skippedItems: [{ name: 'Sabun', sellerName: 'Bakı Topdan', status: 'no_price' }],
      priceChanged: ['Şampun'],
    });
  });

  it('hiç sipariş yoksa liste boş, bilinmeyen kimlik —', () => {
    const view = cartResultView(
      {
        orders: [],
        skippedGroups: [{ sellerId: 'x', reason: 'CONNECTION_NOT_ACTIVE' }],
        skippedItems: [],
        priceChangedPackagingIds: [],
      },
      before,
    );
    expect(view.orders).toEqual([]);
    expect(view.skippedGroups).toEqual([{ sellerName: '—', reason: 'CONNECTION_NOT_ACTIVE' }]);
  });

  it('sipariş olmayacak grup sayısı', () => {
    expect(
      cartHeldGroupCount([
        { connectionActive: true, belowMinimum: false },
        { connectionActive: true, belowMinimum: true },
        { connectionActive: false, belowMinimum: false },
      ]),
    ).toBe(2);
  });
});
