import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { orderTotals } from '../order-totals';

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
