// Sipariş tutarları (F4.3a, F4.4a; R46). Saf fonksiyonlar, yalnız `core/money`. Satır tutarı = son
// birim fiyat × miktar, 2 hane yarım yukarı. Fiyat listesi KDV dahilse satır tutarı brüttür, KDV
// ayrıştırılır; hariçse KDV satır tutarına eklenir. Toplamlar satırlardan; istemciden toplam
// alınmaz. Sepet (`cart-totals.ts`) aynı kuralı buradan kullanır. Kısmi onayda (US-043 AC2, SF-05)
// birim fiyat, kademe ve indirim yüzdesi değişmez (US-043 VARSAYIM, plan T1); yalnız miktar.
import {
  add,
  fromDecimalString,
  type Money,
  multiply,
  netFromGross,
  roundLineTotal,
  subtract,
  toDecimalString,
  vatFromNet,
  ZERO,
} from '../../core/money';
import { orderTotals, type OrderTotalsLineInput, type OrderTotalsResult } from '@b2b/shared';

export interface LineAmounts {
  /** Fiyat listesinin gösterdiği satır tutarı (KDV dahil listede brüt, hariç listede net). */
  readonly lineTotal: Money;
  readonly net: Money;
  readonly vat: Money;
  readonly gross: Money;
}

export interface LinePriceInput {
  readonly finalUnitPrice: string;
  readonly qty: string;
  readonly vatIncluded: boolean;
  readonly vatRate: string;
}

export function lineAmounts(input: LinePriceInput): LineAmounts {
  const lineTotal = roundLineTotal(
    multiply(fromDecimalString(input.finalUnitPrice), fromDecimalString(input.qty)),
  );
  const rate = fromDecimalString(input.vatRate);
  if (input.vatIncluded) {
    const net = netFromGross(lineTotal, rate);
    return { lineTotal, net, vat: subtract(lineTotal, net), gross: lineTotal };
  }
  const vat = vatFromNet(lineTotal, rate);
  return { lineTotal, net: lineTotal, vat, gross: add(lineTotal, vat) };
}

export interface GroupTotals {
  readonly subtotal: Money;
  readonly vatTotal: Money;
  readonly total: Money;
}

export function sumLines(lines: readonly LineAmounts[]): GroupTotals {
  let subtotal = ZERO;
  let vatTotal = ZERO;
  let total = ZERO;
  for (const line of lines) {
    subtotal = add(subtotal, line.net);
    vatTotal = add(vatTotal, line.vat);
    total = add(total, line.gross);
  }
  return { subtotal, vatTotal, total };
}

export function moneyText(value: Money): string {
  return toDecimalString(value, 2);
}

/**
 * Sipariş toplamları (F4.3a taslağıyla aynı kural; F5.4 Mimar E5): tek kaynak `@b2b/shared`
 * `orderTotals` (web itiraz önizlemesi de onu kullanır; DB eşi `order_totals_from_items`).
 */
export type ApprovedLineInput = OrderTotalsLineInput;
export type OrderTotals = OrderTotalsResult;
export { orderTotals };
