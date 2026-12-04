// Sepet tutarları (F4.1a; US-040 AC2; S4 = A, S5 = A; V4). Saf fonksiyonlar, yalnız `core/money`.
// Satır tutarı = son birim fiyat × miktar, 2 hane yarım yukarı (R46 ile aynı kural). Fiyat listesi
// KDV dahilse satır tutarı brüttür, KDV ayrıştırılır; hariçse KDV satır tutarına eklenir. Grup
// toplamları satırlardan toplanır; istemciden toplam alınmaz.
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

/** S5 = A: KDV dahil grup toplamı en az sipariş tutarından küçükse uyarı (eşitlik geçer). */
export function isBelowMinimum(total: Money, minOrderAmount: string | null): boolean {
  if (minOrderAmount === null) return false;
  return compare(total, fromDecimalString(minOrderAmount)) < 0;
}

/**
 * S4 = A: grup toplamı kredi limitini aşarsa uyarı (eşitlik uyarmaz; yalnız uyarı, gönderimi
 * engellemez). F4.3a açık siparişleri, F5.6 cari bakiyeyi ekler (`committed`).
 */
export function exceedsCreditLimit(
  total: Money,
  creditLimit: string | null,
  committed: Money = ZERO,
): boolean {
  if (creditLimit === null) return false;
  return compare(add(total, committed), fromDecimalString(creditLimit)) > 0;
}

export function moneyText(value: Money): string {
  return toDecimalString(value, 2);
}
