// F4.1a-AC2 birim: satır ve grup tutarları (V4), en az tutar (S5 = A) ve kredi limiti (S4 = A)
// eşikleri tam eşitlikte.
import { describe, expect, it } from 'vitest';
import { fromDecimalString } from '../../../core/money';
import {
  exceedsCreditLimit,
  isBelowMinimum,
  lineAmounts,
  moneyText,
  sumLines,
} from '../cart-totals';

const text = (amounts: ReturnType<typeof lineAmounts>) => ({
  lineTotal: moneyText(amounts.lineTotal),
  net: moneyText(amounts.net),
  vat: moneyText(amounts.vat),
  gross: moneyText(amounts.gross),
});

describe('F4.1a-AC2 sepet tutarları', () => {
  it('KDV dahil liste: brüt satır tutarından KDV ayrıştırılır', () => {
    expect(
      text(lineAmounts({ finalUnitPrice: '10.0000', qty: '2', vatIncluded: true, vatRate: '18' })),
    ).toEqual({ lineTotal: '20.00', net: '16.95', vat: '3.05', gross: '20.00' });
  });

  it('KDV hariç liste: KDV satır tutarına eklenir; satır 2 hane yarım yukarı', () => {
    expect(
      text(lineAmounts({ finalUnitPrice: '1.2345', qty: '3', vatIncluded: false, vatRate: '18' })),
    ).toEqual({ lineTotal: '3.70', net: '3.70', vat: '0.67', gross: '4.37' });
  });

  it('KDV oranı 0 ve ondalık miktar', () => {
    expect(
      text(lineAmounts({ finalUnitPrice: '4.0000', qty: '2.5', vatIncluded: false, vatRate: '0' })),
    ).toEqual({ lineTotal: '10.00', net: '10.00', vat: '0.00', gross: '10.00' });
  });

  it('grup toplamı satırlardan', () => {
    const totals = sumLines([
      lineAmounts({ finalUnitPrice: '10', qty: '2', vatIncluded: true, vatRate: '18' }),
      lineAmounts({ finalUnitPrice: '12.5', qty: '2', vatIncluded: false, vatRate: '18' }),
    ]);
    expect({
      subtotal: moneyText(totals.subtotal),
      vatTotal: moneyText(totals.vatTotal),
      total: moneyText(totals.total),
    }).toEqual({ subtotal: '41.95', vatTotal: '7.55', total: '49.50' });
  });

  it('en az tutar: eşitlik geçer, bir kuruş eksik uyarır, tanımsızsa uyarı yok', () => {
    expect(isBelowMinimum(fromDecimalString('100.00'), '100.00')).toBe(false);
    expect(isBelowMinimum(fromDecimalString('99.99'), '100.00')).toBe(true);
    expect(isBelowMinimum(fromDecimalString('0'), null)).toBe(false);
  });

  it('kredi limiti: eşitlik uyarmaz, aşınca uyarır; açık siparişler eklenebilir', () => {
    expect(exceedsCreditLimit(fromDecimalString('500.00'), '500.00')).toBe(false);
    expect(exceedsCreditLimit(fromDecimalString('500.01'), '500.00')).toBe(true);
    expect(exceedsCreditLimit(fromDecimalString('400'), '500', fromDecimalString('100.01'))).toBe(
      true,
    );
    expect(exceedsCreditLimit(fromDecimalString('1000000'), null)).toBe(false);
  });
});
