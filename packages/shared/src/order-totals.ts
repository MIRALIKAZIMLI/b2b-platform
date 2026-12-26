// Sipariş toplamları (F4.3a, F4.4a; R46; F5.4 Mimar E5): tek kaynak. API (onay ve itiraz çözümü) ve web
// (itiraz kabul önizlemesi) aynı fonksiyonu kullanır; veritabanındaki `order_totals_from_items` (0060)
// aynı kuralın SQL eşidir (eşlik testi API'de). Yalnız `decimal.js`; `number` yok (R65).
// Satır = son birim fiyat × miktar, 2 hane yarım yukarı. KDV dahil listede satır brüttür, net =
// brüt × 100 / (100 + oran); hariçte KDV = net × oran / 100 (2 hane). `discount_total` = Σ (taban satır −
// satır) (eksi olmaz).
import Decimal from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const HUNDRED = new D(100);

/** Sipariş satırının fiyat kopyası + toplamda kullanılacak miktar (metin, openapi `Decimal`). */
export interface OrderTotalsLineInput {
  readonly unitPrice: string;
  readonly baseUnitPrice: string;
  readonly qty: string;
  readonly vatIncluded: boolean;
  readonly vatRate: string;
}

export interface OrderTotalsResult {
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
}

function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function text2(value: Decimal): string {
  const rounded = round2(value);
  return (rounded.isZero() ? rounded.abs() : rounded).toFixed(2);
}

export function orderTotals(lines: readonly OrderTotalsLineInput[]): OrderTotalsResult {
  let subtotal = new D(0);
  let vatTotal = new D(0);
  let total = new D(0);
  let discount = new D(0);
  for (const line of lines) {
    const qty = new D(line.qty);
    const lineTotal = round2(new D(line.unitPrice).times(qty));
    const rate = new D(line.vatRate);
    let net: Decimal;
    let vat: Decimal;
    if (line.vatIncluded) {
      net = round2(lineTotal.times(HUNDRED).dividedBy(HUNDRED.plus(rate)));
      vat = lineTotal.minus(net);
    } else {
      net = lineTotal;
      vat = round2(lineTotal.times(rate).dividedBy(HUNDRED));
    }
    subtotal = subtotal.plus(net);
    vatTotal = vatTotal.plus(vat);
    total = total.plus(net.plus(vat));
    const diff = round2(new D(line.baseUnitPrice).times(qty)).minus(lineTotal);
    if (diff.greaterThan(0)) discount = discount.plus(diff);
  }
  return {
    subtotal: text2(subtotal),
    discountTotal: text2(discount),
    vatTotal: text2(vatTotal),
    total: text2(total),
  };
}
