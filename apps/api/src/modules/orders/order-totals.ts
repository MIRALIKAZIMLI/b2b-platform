// Sipariş tutarları (F4.3a, F4.4a; R46). Saf fonksiyonlar, yalnız `core/money`. Satır tutarı = son
// birim fiyat × miktar, 2 hane yarım yukarı. Fiyat listesi KDV dahilse satır tutarı brüttür, KDV
// ayrıştırılır; hariçse KDV satır tutarına eklenir. Toplamlar satırlardan; istemciden toplam
// alınmaz. Sepet (`cart-totals.ts`) aynı kuralı buradan kullanır. Kısmi onayda (US-043 AC2, SF-05)
// birim fiyat, kademe ve indirim yüzdesi değişmez (US-043 VARSAYIM, plan T1); yalnız miktar.
import {
  add,
  compare,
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

/** Onaylanan satır: sipariş satırının fiyat kopyası + onaylanan miktar. */
export interface ApprovedLineInput {
  readonly unitPrice: string;
  readonly baseUnitPrice: string;
  readonly qty: string;
  readonly vatIncluded: boolean;
  readonly vatRate: string;
}

export interface OrderTotals {
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
}

/**
 * Sipariş toplamları (F4.3a taslağıyla aynı kural): `subtotal` = Σ net, `vat_total` = Σ KDV,
 * `total` = Σ brüt, `discount_total` = Σ (taban satır tutarı − satır tutarı), 2 hane.
 */
export function orderTotals(lines: readonly ApprovedLineInput[]): OrderTotals {
  const amounts: LineAmounts[] = [];
  let discount = ZERO;
  for (const line of lines) {
    const current = lineAmounts({
      finalUnitPrice: line.unitPrice,
      qty: line.qty,
      vatIncluded: line.vatIncluded,
      vatRate: line.vatRate,
    });
    amounts.push(current);
    const baseLine = roundLineTotal(
      multiply(fromDecimalString(line.baseUnitPrice), fromDecimalString(line.qty)),
    );
    const diff = subtract(baseLine, current.lineTotal);
    if (compare(diff, ZERO) > 0) discount = add(discount, diff);
  }
  const totals = sumLines(amounts);
  return {
    subtotal: moneyText(totals.subtotal),
    discountTotal: toDecimalString(discount, 2),
    vatTotal: moneyText(totals.vatTotal),
    total: moneyText(totals.total),
  };
}
