// Sipariş belgesinin içerik modeli (F4.7, US-044 AC1–AC3). Saf fonksiyonlar: siparişin veritabanı
// satırlarından PDF'e girecek her değer burada metne çevrilir; renderer yalnız yerleştirir. Model
// belgeyi tam belirler, bu yüzden SHA-256 özeti "aynı belge mi" sorusunun cevabıdır (plan T4):
// durum değişimi (preparing) özeti değiştirmez, lot / miktar / ünvan / VÖEN / metin değişimi değiştirir.
// Tutar: onaylı miktar × sipariş anındaki son birim fiyat (`order-totals.ts` `lineAmounts`);
// `order_items.line_total` sipariş anındaki miktarın tutarıdır (F4.6b N2), belgede kullanılmaz.
// Kişisel veri yok: teslim adresi var, iletişim adı ve telefonu yok (R53).
import { createHash } from 'node:crypto';
import type { DocumentLanguage } from '@b2b/shared';
import {
  compare,
  fromDecimalString,
  multiply,
  roundLineTotal,
  subtract,
  toDecimalString,
  ZERO,
} from '../../core/money';
import type { DocumentMessageKey } from '../i18n';
import { lineAmounts, moneyText } from '../orders';

/**
 * Yerleşim veya alan değişirse artar: eski özetli belge yeniden kullanılmaz. 2 = F5.8 iptal bandı
 * (`cancelled`, #119).
 */
export const ORDER_DOCUMENT_MODEL_VERSION = 2;

export interface OrderDocumentSourceOrder {
  readonly number: string;
  readonly currencyCode: string;
  readonly vatIncluded: boolean;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  readonly submittedAt: Date;
  readonly branchName: string;
  readonly addressLine: string;
}

export interface OrderDocumentSourceItem {
  readonly name: Readonly<Record<string, string>>;
  readonly unitCode: string;
  readonly unitAbbreviation: Readonly<Record<string, string>> | null;
  readonly qtyOrdered: string;
  readonly qtyApproved: string | null;
  readonly unitPrice: string;
  readonly baseUnitPrice: string;
  readonly vatRate: string;
  readonly vatIncluded: boolean;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

export interface OrderDocumentParties {
  readonly sellerLegalName: string;
  readonly sellerVoen: string | null;
  readonly sellerTimezone: string;
  readonly buyerLegalName: string;
  readonly buyerVoen: string | null;
}

export interface OrderDocumentLine {
  readonly no: number;
  readonly name: string;
  readonly unit: string;
  readonly qty: string;
  readonly unitPrice: string;
  /** Satır indirimi (taban satır tutarı − satır tutarı); yoksa boş. */
  readonly discount: string;
  readonly amount: string;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

export interface OrderDocumentModel {
  readonly version: number;
  readonly language: DocumentLanguage;
  readonly labels: Readonly<Record<DocumentMessageKey, string>>;
  readonly number: string;
  readonly date: string;
  /** F5.8 (#119, Mimar E3): onaylanıp sonra iptal edilen sipariş; PDF'te "iptal edildi" bandı. */
  readonly cancelled: boolean;
  readonly seller: { readonly legalName: string; readonly voen: string | null };
  readonly buyer: { readonly legalName: string; readonly voen: string | null };
  readonly branchName: string;
  readonly deliveryAddress: string;
  readonly currencyCode: string;
  readonly vatIncluded: boolean;
  readonly lines: readonly OrderDocumentLine[];
  readonly totals: {
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly vatTotal: string;
    readonly total: string;
  };
}

/** Ad veya birim kısaltması: istenen dil, yoksa `az`, yoksa ilk değer. */
export function localized(
  values: Readonly<Record<string, string>> | null,
  language: string,
  fallback: string,
): string {
  if (values === null) return fallback;
  return values[language] ?? values.az ?? Object.values(values)[0] ?? fallback;
}

/** `10.000` → `10`, `2.500` → `2.5` (miktar gösterimi). */
export function quantityText(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

/** Birim fiyat: en az 2, en çok 4 hane (`12.5000` → `12.50`, `1.2345` aynı). */
export function unitPriceText(value: string): string {
  const [whole = '0', fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '').padEnd(2, '0');
  return `${whole}.${trimmed}`;
}

/** Tarih (gün.ay.yıl) toptancının saat diliminde. */
export function documentDate(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')}`;
}

/** `2027-03-01` → `01.03.2027`. */
export function isoDateText(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day ?? ''}.${month ?? ''}.${year ?? ''}`;
}

export function buildOrderDocumentModel(input: {
  readonly language: DocumentLanguage;
  readonly labels: Readonly<Record<DocumentMessageKey, string>>;
  readonly order: OrderDocumentSourceOrder;
  readonly items: readonly OrderDocumentSourceItem[];
  readonly parties: OrderDocumentParties;
  readonly cancelled?: boolean;
}): OrderDocumentModel {
  const { language, order, parties } = input;
  const lines: OrderDocumentLine[] = [];
  for (const item of input.items) {
    const qty = item.qtyApproved ?? item.qtyOrdered;
    // Kısmi onayda 0'a indirilen satır belgeye girmez (teslim edilmeyecek).
    if (compare(fromDecimalString(qty), ZERO) <= 0) continue;
    const amounts = lineAmounts({
      finalUnitPrice: item.unitPrice,
      qty,
      vatIncluded: item.vatIncluded,
      vatRate: item.vatRate,
    });
    const baseLine = roundLineTotal(
      multiply(fromDecimalString(item.baseUnitPrice), fromDecimalString(qty)),
    );
    const discount = subtract(baseLine, amounts.lineTotal);
    lines.push({
      no: lines.length + 1,
      name: localized(item.name, language, '—'),
      unit: localized(item.unitAbbreviation, language, item.unitCode),
      qty: quantityText(qty),
      unitPrice: unitPriceText(item.unitPrice),
      discount: compare(discount, ZERO) > 0 ? toDecimalString(discount, 2) : '',
      amount: moneyText(amounts.lineTotal),
      lotNo: item.lotNo,
      expiryDate: item.expiryDate === null ? null : isoDateText(item.expiryDate),
    });
  }
  return {
    version: ORDER_DOCUMENT_MODEL_VERSION,
    language,
    labels: input.labels,
    number: order.number,
    date: documentDate(order.submittedAt, parties.sellerTimezone),
    cancelled: input.cancelled === true,
    seller: { legalName: parties.sellerLegalName, voen: parties.sellerVoen },
    buyer: { legalName: parties.buyerLegalName, voen: parties.buyerVoen },
    branchName: order.branchName,
    deliveryAddress: order.addressLine,
    currencyCode: order.currencyCode,
    vatIncluded: order.vatIncluded,
    lines,
    totals: {
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      vatTotal: order.vatTotal,
      total: order.total,
    },
  };
}

/** Modelin SHA-256 özeti (küçük harf onaltılık). Alan sırası `buildOrderDocumentModel`'de sabit. */
export function orderDocumentHash(model: OrderDocumentModel): string {
  return createHash('sha256').update(JSON.stringify(model)).digest('hex');
}
