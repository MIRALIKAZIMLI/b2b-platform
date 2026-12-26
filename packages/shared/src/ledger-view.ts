// Cari ekranı kuralları (F5.6b web; F5.6c mobil "Borcum" aynısını kullanır). Saf fonksiyonlar:
// görünürlük (izin), bakiye dili ve işareti, para birimi başına toplam, açılış/düzeltme formu
// doğrulaması, varsayılan tarih aralığı. Tutarlar openapi `Decimal` metnidir; yalnız `decimal.js`,
// `number` yok (R65). Çeviri anahtarı adları `ledger.*` (ui-messages).
import { TZDate } from '@date-fns/tz';
import { format as formatDateFns, subDays } from 'date-fns';
import Decimal from 'decimal.js';
import {
  LEDGER_AMOUNT_PATTERN,
  LEDGER_NOTE_MAX,
  type LedgerAdjustmentInput,
  type LedgerBalanceView,
  type LedgerOpeningBalanceInput,
  type LedgerSide,
} from './ledger';

type PermissionList = readonly { readonly code: string }[];

/** F5.6b-AC2: menü öğesi ve sayfa (`ledger.view`, iki taraf). */
export function canViewLedger(permissions: PermissionList): boolean {
  return permissions.some((permission) => permission.code === 'ledger.view');
}

/** F5.6b-AC2: açılış bakiyesi ve düzeltme düğmeleri (`ledger.adjust`, yalnız toptancı). */
export function canAdjustLedger(permissions: PermissionList, side: 'seller' | 'buyer'): boolean {
  return side === 'seller' && permissions.some((permission) => permission.code === 'ledger.adjust');
}

// ---------------------------------------------------------------- tutar

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type LedgerSign = 'positive' | 'negative' | 'zero';

/** Decimal metninin işareti (ör. `-0.00` sıfırdır). */
export function ledgerSign(amount: string): LedgerSign {
  const value = new D(amount);
  if (value.isZero()) return 'zero';
  return value.isNegative() ? 'negative' : 'positive';
}

/** Mutlak değer, 2 hane (gösterimde işaret yerine etiket kullanılır). */
export function ledgerAbs(amount: string): string {
  return new D(amount).abs().toFixed(2);
}

/** Satırda borç/alacak hücresi: sıfırsa boş (tabloda tek tutar görünsün). */
export function ledgerCell(amount: string): string | null {
  return new D(amount).isZero() ? null : new D(amount).toFixed(2);
}

/**
 * Bakiye dili (kart "Emin olunmayan noktalar" önerisi): `balance = Σborç − Σalacak`, artı =
 * perakendeci borçlu. Toptancı: artı "Alacağımız", eksi "Avans" (perakendecinin fazlası); perakendeci:
 * artı "Borcum", eksi "Avansım". Sıfır iki tarafta "Hesap kapalı". Anahtar `ledger.balance_label.<..>`.
 */
export type LedgerBalanceLabel =
  'receivable' | 'advance_received' | 'debt' | 'advance_paid' | 'settled';

export function ledgerBalanceLabel(side: 'seller' | 'buyer', balance: string): LedgerBalanceLabel {
  const sign = ledgerSign(balance);
  if (sign === 'zero') return 'settled';
  if (side === 'seller') return sign === 'positive' ? 'receivable' : 'advance_received';
  return sign === 'positive' ? 'debt' : 'advance_paid';
}

/** Perakendeci özeti (US-050 AC3): para birimi başına toplam bakiye, gecikmiş, 7 gün. */
export interface LedgerCurrencyTotal {
  readonly currency: string;
  readonly balance: string;
  readonly overdue: string;
  readonly dueNext7Days: string;
}

export function ledgerTotalsByCurrency(rows: readonly LedgerBalanceView[]): LedgerCurrencyTotal[] {
  const sums = new Map<string, { balance: Decimal; overdue: Decimal; due: Decimal }>();
  for (const row of rows) {
    const sum = sums.get(row.currency) ?? { balance: new D(0), overdue: new D(0), due: new D(0) };
    sums.set(row.currency, {
      balance: sum.balance.plus(row.balance),
      overdue: sum.overdue.plus(row.overdue),
      due: sum.due.plus(row.dueNext7Days),
    });
  }
  return [...sums.entries()]
    .sort(([a], [b]) => (a === 'AZN' ? -1 : b === 'AZN' ? 1 : a.localeCompare(b)))
    .map(([currency, sum]) => ({
      currency,
      balance: sum.balance.toFixed(2),
      overdue: sum.overdue.toFixed(2),
      dueNext7Days: sum.due.toFixed(2),
    }));
}

/** Liste kartı: karşı taraf başına bir kart, içinde para birimi satırları (gelen sırayla). */
export interface LedgerCounterpartyGroup {
  readonly counterpartyId: string;
  readonly counterpartyName: string;
  readonly connectionStatus: 'active' | 'cancelled';
  readonly lines: readonly LedgerBalanceView[];
}

export function groupLedgerBalances(rows: readonly LedgerBalanceView[]): LedgerCounterpartyGroup[] {
  const groups = new Map<string, { head: LedgerBalanceView; lines: LedgerBalanceView[] }>();
  for (const row of rows) {
    const group = groups.get(row.counterpartyId);
    if (group === undefined) groups.set(row.counterpartyId, { head: row, lines: [row] });
    else group.lines.push(row);
  }
  return [...groups.values()].map(({ head, lines }) => ({
    counterpartyId: head.counterpartyId,
    counterpartyName: head.counterpartyName,
    connectionStatus: head.connectionStatus,
    lines,
  }));
}

/** İstemci araması (yalnız gelen sayfalar üzerinde): ad, harf büyüklüğü ve Azerbaycan İ/ı fark etmez. */
export function filterLedgerGroups(
  groups: readonly LedgerCounterpartyGroup[],
  query: string,
  options: { readonly onlyOverdue?: boolean } = {},
): LedgerCounterpartyGroup[] {
  const needle = fold(query.trim());
  return groups.filter(
    (group) =>
      (needle === '' || fold(group.counterpartyName).includes(needle)) &&
      (options.onlyOverdue !== true ||
        group.lines.some((line) => ledgerSign(line.overdue) === 'positive')),
  );
}

function fold(text: string): string {
  return text.toLocaleLowerCase('az').normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

// ---------------------------------------------------------------- imleç

/**
 * Tek karşı tarafın bakiyesi için imleç: `/ledger/balances` imleçten büyük kimlikleri döndürür
 * (openapi "İmleç karşı taraf kimliğidir"); kimliğin bir öncesi + `limit=1` tam o karşı tarafı verir.
 * Kimlik `00000000-…` ise imleç yok (ilk sayfa zaten odur).
 */
export function ledgerCursorBefore(id: string): string | undefined {
  const hex = id.replaceAll('-', '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new TypeError('uuid bekleniyor');
  const value = BigInt(`0x${hex}`);
  if (value === 0n) return undefined;
  const prev = (value - 1n).toString(16).padStart(32, '0');
  return `${prev.slice(0, 8)}-${prev.slice(8, 12)}-${prev.slice(12, 16)}-${prev.slice(16, 20)}-${prev.slice(20)}`;
}

// ---------------------------------------------------------------- tarih aralığı

export const LEDGER_DEFAULT_RANGE_DAYS = 90;

/** Varsayılan aralık: toptancının bugününden geriye 90 gün (+ devir satırı). `now` çağırandan. */
export function ledgerDefaultRange(
  now: Date,
  timeZone: string,
  days = LEDGER_DEFAULT_RANGE_DAYS,
): { from: string; to: string } {
  const today = new TZDate(now.getTime(), timeZone);
  return {
    from: formatDateFns(subDays(today, days), 'yyyy-MM-dd'),
    to: formatDateFns(today, 'yyyy-MM-dd'),
  };
}

// ---------------------------------------------------------------- form

export type LedgerFormKind = 'opening' | 'adjustment';

export interface LedgerFormInput {
  readonly side: LedgerSide | '';
  readonly amount: string;
  readonly note: string;
  /** Yalnız açılışta; boş = vadesi gelmiş (F5.6a K1 = A). */
  readonly dueDate?: string;
}

/** Alan hata anahtarı (`ledger.form.error.<kod>`). */
export type LedgerFormError =
  | 'side_required'
  | 'amount_required'
  | 'amount_format'
  | 'amount_positive'
  | 'amount_too_large'
  | 'note_required'
  | 'note_too_long'
  | 'due_date_invalid';

export interface LedgerFormErrors {
  side?: LedgerFormError;
  amount?: LedgerFormError;
  note?: LedgerFormError;
  dueDate?: LedgerFormError;
}

export type LedgerFormCheck<T> =
  | { readonly ok: true; readonly body: T }
  | { readonly ok: false; readonly errors: LedgerFormErrors };

/** Kullanıcı yazımı → Decimal metni: boşluklar atılır, ondalık virgül noktaya çevrilir. */
export function normalizeLedgerAmount(text: string): string {
  return text.replace(/[\s\u00a0]/g, '').replace(',', '.');
}

function amountError(text: string): LedgerFormError | undefined {
  if (text === '') return 'amount_required';
  if (!/^\d+(\.\d+)?$/.test(text)) return 'amount_format';
  const [whole = '', fraction = ''] = text.split('.');
  if (fraction.length > 2) return 'amount_format';
  if (whole.replace(/^0+(?=\d)/, '').length > 12) return 'amount_too_large';
  if (!/[1-9]/.test(text)) return 'amount_positive';
  return undefined;
}

/** F5.6b-AC1: açılış / düzeltme formu → API gövdesi (sunucu şemasıyla aynı sınırlar). */
export function checkLedgerForm(
  kind: 'opening',
  form: LedgerFormInput,
  context: { readonly buyerId: string; readonly currency: string },
): LedgerFormCheck<LedgerOpeningBalanceInput>;
export function checkLedgerForm(
  kind: 'adjustment',
  form: LedgerFormInput,
  context: { readonly buyerId: string; readonly currency: string },
): LedgerFormCheck<LedgerAdjustmentInput>;
export function checkLedgerForm(
  kind: LedgerFormKind,
  form: LedgerFormInput,
  context: { readonly buyerId: string; readonly currency: string },
): LedgerFormCheck<LedgerOpeningBalanceInput | LedgerAdjustmentInput> {
  const errors: LedgerFormErrors = {};
  if (form.side === '') errors.side = 'side_required';
  const amount = normalizeLedgerAmount(form.amount);
  const amountProblem = amountError(amount);
  if (amountProblem !== undefined) errors.amount = amountProblem;
  const note = form.note.trim();
  if (note === '') errors.note = 'note_required';
  else if (note.length > LEDGER_NOTE_MAX) errors.note = 'note_too_long';
  const dueDate = kind === 'opening' ? (form.dueDate ?? '').trim() : '';
  if (dueDate !== '' && !isIsoDate(dueDate)) errors.dueDate = 'due_date_invalid';
  if (Object.keys(errors).length > 0 || form.side === '') return { ok: false, errors };
  // Sunucu deseniyle aynı (tam hane 12, ondalık 2); öndeki sıfırlar atılır.
  const canonical = new D(amount).toFixed();
  if (!LEDGER_AMOUNT_PATTERN.test(canonical))
    return { ok: false, errors: { amount: 'amount_format' } };
  const base = {
    buyerId: context.buyerId,
    currency: context.currency,
    side: form.side,
    amount: canonical,
    note,
  };
  return kind === 'opening'
    ? { ok: true, body: { ...base, dueDate: dueDate === '' ? null : dueDate } }
    : { ok: true, body: base };
}

function isIsoDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match === null) return false;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return (
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(m) - 1 &&
    date.getUTCDate() === Number(d)
  );
}

/**
 * Gönderim hatasının yeri (F5.6b-AC3). `LEDGER_OPENING_EXISTS`: açılış zaten var → bilgi + "Düzeltme
 * ekle" yolu; `LEDGER_PAIR_NOT_FOUND`: bu müşteriyle bağlantı yok; `VALIDATION_FAILED`: forma geri.
 */
export type LedgerSubmitErrorTarget = 'opening_exists' | 'form' | 'general';

export function ledgerSubmitErrorTarget(code: string): LedgerSubmitErrorTarget {
  if (code === 'LEDGER_OPENING_EXISTS') return 'opening_exists';
  if (code === 'VALIDATION_FAILED') return 'form';
  return 'general';
}
