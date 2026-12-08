// Sepet grubundan sipariş taslağı (F4.3a; US-042 AC2, R46). Saf fonksiyon: satır tutarı
// `cart-totals.ts` kuralıyla (son birim fiyat × miktar, 2 hane yarım yukarı); grup toplamları
// satırlardan; indirim toplamı = Σ (taban satır tutarı − satır tutarı). İstemciden tutar alınmaz.
import type { OrderPriceSource, ResolvedPriceView } from '@b2b/shared';
import {
  add,
  compare,
  fromDecimalString,
  multiply,
  roundLineTotal,
  subtract,
  toDecimalString,
  ZERO,
} from '../../core/money';
import type { OrderDraft, OrderDraftItem } from '../orders';
import { type LineAmounts, lineAmounts, moneyText, sumLines } from './cart-totals';

export interface DraftLineInput {
  readonly variantId: string;
  readonly packagingId: string;
  readonly name: Readonly<Record<string, string>>;
  readonly unitCode: string;
  readonly baseQty: string;
  readonly qty: string;
  /** Fiyatı olan (`finalUnitPrice`, `unitPrice` dolu, kaynak `none` değil) çözülmüş fiyat. */
  readonly price: ResolvedPriceView;
}

function pct(value: string | null): string {
  return fromDecimalString(value ?? '0').toFixed(2);
}

export function draftLine(input: DraftLineInput): { item: OrderDraftItem; amounts: LineAmounts } {
  const { price } = input;
  if (price.finalUnitPrice === null || price.unitPrice === null || price.source === 'none') {
    throw new Error('fiyatsız satır siparişe giremez');
  }
  const vatIncluded = price.vatIncluded ?? false;
  const vatRate = price.vatRate ?? '0';
  const amounts = lineAmounts({
    finalUnitPrice: price.finalUnitPrice.amount,
    qty: input.qty,
    vatIncluded,
    vatRate,
  });
  const item: OrderDraftItem = {
    variantId: input.variantId,
    packagingId: input.packagingId,
    nameSnapshot: input.name,
    unitCode: input.unitCode,
    baseQtyPerUnit: input.baseQty,
    qtyOrdered: input.qty,
    unitPrice: fromDecimalString(price.finalUnitPrice.amount).toFixed(4),
    baseUnitPrice: fromDecimalString(price.unitPrice.amount).toFixed(4),
    priceSource: price.source satisfies OrderPriceSource,
    tierDiscountPct: pct(price.tierDiscountPercent),
    branchDiscountPct: pct(price.branchDiscountPercent),
    lineTotal: moneyText(amounts.lineTotal),
    vatRate: fromDecimalString(vatRate).toFixed(2),
    vatIncluded,
  };
  return { item, amounts };
}

/** Grup taslağı; satırlar boş olamaz (boş grup gönderilmez). */
export function orderDraft(
  sellerId: string,
  currencyCode: string,
  lines: readonly DraftLineInput[],
): OrderDraft {
  if (lines.length === 0) throw new Error('boş sipariş taslağı');
  const items: OrderDraftItem[] = [];
  const amounts: LineAmounts[] = [];
  let discount = ZERO;
  for (const line of lines) {
    const drafted = draftLine(line);
    items.push(drafted.item);
    amounts.push(drafted.amounts);
    const baseLine = roundLineTotal(
      multiply(fromDecimalString(drafted.item.baseUnitPrice), fromDecimalString(line.qty)),
    );
    const diff = subtract(baseLine, drafted.amounts.lineTotal);
    if (compare(diff, ZERO) > 0) discount = add(discount, diff);
  }
  const totals = sumLines(amounts);
  const first = items[0];
  return {
    sellerId,
    currencyCode,
    // Satırlar kendi KDV bilgisini taşır; sipariş düzeyi ilk satırınki (grup aynı listeden, V4).
    vatIncluded: first?.vatIncluded ?? false,
    subtotal: moneyText(totals.subtotal),
    discountTotal: toDecimalString(discount, 2),
    vatTotal: moneyText(totals.vatTotal),
    total: moneyText(totals.total),
    items,
  };
}
