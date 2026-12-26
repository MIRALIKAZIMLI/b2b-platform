import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { lineAmounts, moneyText, orderTotals, sumLines } from '../order-totals';

describe('F4.4a-AC2 onay toplamları (order-totals)', () => {
  const line = (qty: string) => ({
    unitPrice: '1.0049',
    baseUnitPrice: '1.0050',
    qty,
    vatIncluded: true,
    vatRate: '18',
  });

  it('F4.4a-AC2 M2 adet azalınca indirim yuvarlamayla 1 kuruş artabilir; tutarlar artmaz', () => {
    const before = orderTotals([line('2')]);
    const after = orderTotals([line('1')]);
    expect(before.discountTotal).toBe('0.00');
    expect(after.discountTotal).toBe('0.01');
    expect(new Decimal(after.total).lessThan(before.total)).toBe(true);
    expect(new Decimal(after.subtotal).lessThan(before.subtotal)).toBe(true);
    expect(new Decimal(after.vatTotal).lessThanOrEqualTo(before.vatTotal)).toBe(true);
  });
});

describe('F5.4-E5 tek kaynak toplam (@b2b/shared orderTotals)', () => {
  it('F5.4-E5 sepet satır kuralı (lineAmounts + sumLines) ile aynı toplamlar; indirim eksi olmaz', () => {
    const cases = [
      {
        unitPrice: '10.0050',
        baseUnitPrice: '12.0000',
        vatRate: '18',
        vatIncluded: true,
        qty: '3',
      },
      { unitPrice: '0.3333', baseUnitPrice: '0.3333', vatRate: '18', vatIncluded: false, qty: '7' },
      { unitPrice: '99.9950', baseUnitPrice: '100', vatRate: '0', vatIncluded: true, qty: '1.5' },
      { unitPrice: '5', baseUnitPrice: '4', vatRate: '10', vatIncluded: false, qty: '2' },
      { unitPrice: '1.1150', baseUnitPrice: '1.2', vatRate: '18', vatIncluded: true, qty: '0' },
    ];
    const totals = orderTotals(cases);
    const sums = sumLines(
      cases.map((line) =>
        lineAmounts({
          finalUnitPrice: line.unitPrice,
          qty: line.qty,
          vatIncluded: line.vatIncluded,
          vatRate: line.vatRate,
        }),
      ),
    );
    expect(totals.subtotal).toBe(moneyText(sums.subtotal));
    expect(totals.vatTotal).toBe(moneyText(sums.vatTotal));
    expect(totals.total).toBe(moneyText(sums.total));
    expect(new Decimal(totals.discountTotal).greaterThanOrEqualTo(0)).toBe(true);
    expect(orderTotals([])).toEqual({
      subtotal: '0.00',
      discountTotal: '0.00',
      vatTotal: '0.00',
      total: '0.00',
    });
  });
});
