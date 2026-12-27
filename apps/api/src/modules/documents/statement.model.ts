// Ekstre içerik modeli (F5.8, US-052 AC1; V15, Mimar C1/C2). Saf fonksiyonlar: cari kaynağı
// (`LedgerService.statementSourceTx`; devir + yürüyen bakiye `/ledger/entries` ile aynı hesap) PDF'e
// girecek metne çevrilir; renderer yalnız yerleştirir. Para birimi başına ayrı bölüm: dönem başı
// devir, hareketler, dönem toplamı, dönem sonu bakiye. Tarihler satıcının gününde (iki taraf aynı
// belgeyi görür). Model belgeyi tam belirler; SHA-256 özeti "aynı ekstre mi" sorusunun cevabıdır.
// Üretim saati modelde yok (C2): aynı içerik yeniden istenince aynı belge döner.
// Kişisel veri yok: iki tarafın ünvanı ve VÖEN'i var; adres, iletişim, telefon yok (R70).
import { createHash } from 'node:crypto';
import type { DocumentLanguage, LedgerEntryType } from '@b2b/shared';
import { add, compare, fromDecimalString, toDecimalString, ZERO } from '../../core/money';
import type { StatementMessageKey } from '../i18n';
import { documentDate, isoDateText } from './order-document.model';

/** Yerleşim veya alan değişirse artar: eski özetli ekstre yeniden kullanılmaz. */
export const STATEMENT_MODEL_VERSION = 1;

export interface StatementSourceEntry {
  readonly currency: string;
  readonly type: LedgerEntryType;
  readonly debit: string;
  readonly credit: string;
  /** Siparişin numarası (borç kaydı); sipariş yoksa ya da okunamazsa `null`. */
  readonly orderNumber: string | null;
  readonly note: string | null;
  /** ISO UTC. */
  readonly postedAt: string;
  readonly runningBalance: string;
}

export interface StatementParties {
  readonly sellerLegalName: string;
  readonly sellerVoen: string | null;
  readonly sellerTimezone: string;
  readonly buyerLegalName: string;
  readonly buyerVoen: string | null;
}

export interface StatementLine {
  readonly date: string;
  readonly description: string;
  /** Sıfırsa boş. */
  readonly debit: string;
  readonly credit: string;
  readonly balance: string;
}

export interface StatementSection {
  readonly currency: string;
  readonly opening: string;
  readonly lines: readonly StatementLine[];
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly closing: string;
}

export interface StatementModel {
  readonly version: number;
  readonly language: DocumentLanguage;
  readonly labels: Readonly<Record<StatementMessageKey, string>>;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly seller: { readonly legalName: string; readonly voen: string | null };
  readonly buyer: { readonly legalName: string; readonly voen: string | null };
  readonly sections: readonly StatementSection[];
}

const money = (value: string): string => toDecimalString(fromDecimalString(value), 2);
const shown = (value: string): string =>
  compare(fromDecimalString(value), ZERO) === 0 ? '' : money(value);

function description(
  entry: StatementSourceEntry,
  labels: Readonly<Record<StatementMessageKey, string>>,
): string {
  const parts: string[] = [labels[`documents.statement.type.${entry.type}`]];
  if (entry.orderNumber !== null) {
    parts.push(`${labels['documents.statement.order']} ${entry.orderNumber}`);
  }
  // Mimar E2 = A: gerekçe ekranda olduğu gibi PDF'te de görünür.
  if (entry.note !== null && entry.note.trim() !== '') parts.push(entry.note.trim());
  return parts.join(' · ');
}

export function buildStatementModel(input: {
  readonly language: DocumentLanguage;
  readonly labels: Readonly<Record<StatementMessageKey, string>>;
  /** Satıcının günü, `YYYY-MM-DD`, dahil. */
  readonly from: string;
  readonly to: string;
  readonly parties: StatementParties;
  readonly carry: readonly { readonly currency: string; readonly amount: string }[];
  readonly entries: readonly StatementSourceEntry[];
}): StatementModel {
  const { parties, labels } = input;
  const currencies = [
    ...new Set([
      ...input.carry.map((row) => row.currency),
      ...input.entries.map((row) => row.currency),
    ]),
  ].sort();
  const sections = currencies.map((currency): StatementSection => {
    const opening = input.carry.find((row) => row.currency === currency)?.amount ?? '0';
    const entries = input.entries.filter((row) => row.currency === currency);
    let debit = ZERO;
    let credit = ZERO;
    const lines = entries.map((entry): StatementLine => {
      debit = add(debit, fromDecimalString(entry.debit));
      credit = add(credit, fromDecimalString(entry.credit));
      return {
        date: documentDate(new Date(entry.postedAt), parties.sellerTimezone),
        description: description(entry, labels),
        debit: shown(entry.debit),
        credit: shown(entry.credit),
        balance: money(entry.runningBalance),
      };
    });
    const last = entries[entries.length - 1];
    return {
      currency,
      opening: money(opening),
      lines,
      totalDebit: toDecimalString(debit, 2),
      totalCredit: toDecimalString(credit, 2),
      closing: money(last === undefined ? opening : last.runningBalance),
    };
  });
  return {
    version: STATEMENT_MODEL_VERSION,
    language: input.language,
    labels,
    periodFrom: isoDateText(input.from),
    periodTo: isoDateText(input.to),
    seller: { legalName: parties.sellerLegalName, voen: parties.sellerVoen },
    buyer: { legalName: parties.buyerLegalName, voen: parties.buyerVoen },
    sections,
  };
}

/** Modelin SHA-256 özeti (küçük harf onaltılık). Alan sırası `buildStatementModel`'de sabit. */
export function statementHash(model: StatementModel): string {
  return createHash('sha256').update(JSON.stringify(model)).digest('hex');
}
