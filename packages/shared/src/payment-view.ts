// Tahsilat ekranı kuralları (F5.7b; US-051; web muhasebe + mobil kargocu ve temsilci aynısını kullanır).
// Saf fonksiyonlar: düğme görünürlüğü (izin + M2), durum rozeti, tahsilat formu ve kapıda nakit
// doğrulaması (sunucu şemasıyla aynı sınırlar), tarih → `receivedAt` (Mimar E4), gönderim hatasının yeri.
// Tutarlar openapi `Decimal` metnidir; yalnız `decimal.js`, `number` yok. Çeviri anahtarları `payments.*`.
import { TZDate } from '@date-fns/tz';
import { format as formatDateFns } from 'date-fns';
import Decimal from 'decimal.js';
import { LEDGER_AMOUNT_PATTERN, LEDGER_NOTE_MAX } from './ledger';
import { normalizeLedgerAmount } from './ledger-view';
import {
  type CashCollected,
  PAYMENT_METHODS,
  type PaymentCreateInput,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentView,
} from './payments';

type PermissionList = readonly { readonly code: string; readonly scope?: string }[];

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function has(permissions: PermissionList, code: string): boolean {
  return permissions.some((permission) => permission.code === code);
}

// ---------------------------------------------------------------- görünürlük (F5.7b-AC1)

/**
 * "Tahsilat gir" düğmesi ve kapsamı: `all` → kayıt hemen cariye (`posted`), `assigned` (temsilci) →
 * "muhasebe onayına gider" (`pending_review`). İzin yoksa `null` (düğme yok).
 */
export function paymentCreateScope(permissions: PermissionList): 'all' | 'assigned' | null {
  const permission = permissions.find((item) => item.code === 'ledger.payment.create');
  if (permission === undefined) return null;
  return permission.scope === 'all' ? 'all' : 'assigned';
}

/**
 * "Tahsilatlar" menüsü ve sayfası: giriş ya da onay izni + `ledger.view` (`GET /payments`). Kargocunun
 * `ledger.payment.create`'i yalnız kapıda tahsilat içindir; `ledger.view`'u yok, sayfa görünmez.
 */
export function canViewPayments(permissions: PermissionList): boolean {
  return (
    has(permissions, 'ledger.view') &&
    (has(permissions, 'ledger.payment.review') || has(permissions, 'ledger.payment.create'))
  );
}

/** Mobil temsilci "Tahsilat gir": giriş izni + müşteri listesi için `ledger.view`. */
export function canCollectPayment(permissions: PermissionList): boolean {
  return has(permissions, 'ledger.view') && has(permissions, 'ledger.payment.create');
}

/** Onay kuyruğu (sekme ve düğmeler). */
export function canReviewPayments(permissions: PermissionList): boolean {
  return has(permissions, 'ledger.payment.review');
}

/**
 * Satırdaki karar: `buttons` → Onayla/Reddet; `own` → giren kişi kendi kaydına karar veremez (M2,
 * düğme yerine bilgi); `none` → karar yok (izin yok ya da bekleyen değil).
 */
export type PaymentReviewAction = 'buttons' | 'own' | 'none';

export function paymentReviewAction(
  permissions: PermissionList,
  payment: Pick<PaymentView, 'status' | 'enteredByUserId'>,
  userId: string | undefined,
): PaymentReviewAction {
  if (payment.status !== 'pending_review' || !canReviewPayments(permissions)) return 'none';
  if (userId !== undefined && payment.enteredByUserId === userId) return 'own';
  return 'buttons';
}

/** "Kargocu nakdi" menüsü, sayfası ve "Teslim aldım" düğmesi. */
export function canManageCourierCash(permissions: PermissionList): boolean {
  return has(permissions, 'ledger.courier_cash.manage');
}

/** Mobil "Üzerimdeki nakit" (kargocu; `GET /courier-cash/mine`). */
export function canViewMyCash(permissions: PermissionList): boolean {
  return has(permissions, 'delivery.update_own');
}

// ---------------------------------------------------------------- rozet

export type PaymentTone = 'amber' | 'emerald' | 'rose';

export function paymentStatusTone(status: PaymentStatus): PaymentTone {
  if (status === 'pending_review') return 'amber';
  return status === 'posted' ? 'emerald' : 'rose';
}

// ---------------------------------------------------------------- tarih (Mimar E4)

/** Toptancının bugünü (`YYYY-MM-DD`); `now` çağırandan (Clock / ekran saati). */
export function paymentToday(now: Date, timeZone: string): string {
  return formatDateFns(new TZDate(now.getTime(), timeZone), 'yyyy-MM-dd');
}

/**
 * Seçilen gün → `receivedAt`: bugünse şu an (sunucunun "gelecek değil" kuralıyla çakışmaz), geçmiş
 * günse o günün 12:00'si (toptancı saat diliminde; gün kayması olmaz).
 */
export function paymentReceivedAt(date: string, now: Date, timeZone: string): string {
  if (date === paymentToday(now, timeZone)) return now.toISOString();
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(new TZDate(y, m - 1, d, 12, 0, 0, 0, timeZone).getTime()).toISOString();
}

// ---------------------------------------------------------------- form (F5.7b-AC2)

export type PaymentFormError =
  | 'buyer_required'
  | 'amount_required'
  | 'amount_format'
  | 'amount_positive'
  | 'amount_too_large'
  | 'method_required'
  | 'date_required'
  | 'date_invalid'
  | 'date_future'
  | 'note_too_long';

export interface PaymentFormErrors {
  buyerId?: PaymentFormError;
  amount?: PaymentFormError;
  method?: PaymentFormError;
  date?: PaymentFormError;
  note?: PaymentFormError;
}

export interface PaymentFormInput {
  readonly buyerId: string;
  readonly amount: string;
  readonly method: PaymentMethod | '';
  /** `YYYY-MM-DD` (web `<input type=date>`, mobil metin). */
  readonly date: string;
  readonly note: string;
}

export type PaymentFormCheck<T> =
  | { readonly ok: true; readonly body: T }
  | { readonly ok: false; readonly errors: PaymentFormErrors };

/** Tutar metni → hata ya da kanonik Decimal metni (sunucu deseni: tam hane 12, ondalık 2, > 0). */
export function paymentAmountCheck(
  text: string,
):
  | { readonly ok: true; readonly amount: string }
  | { readonly ok: false; readonly error: PaymentFormError } {
  const amount = normalizeLedgerAmount(text);
  if (amount === '') return { ok: false, error: 'amount_required' };
  if (!/^\d+(\.\d+)?$/.test(amount)) return { ok: false, error: 'amount_format' };
  const [whole = '', fraction = ''] = amount.split('.');
  if (fraction.length > 2) return { ok: false, error: 'amount_format' };
  if (whole.replace(/^0+(?=\d)/, '').length > 12) return { ok: false, error: 'amount_too_large' };
  if (!/[1-9]/.test(amount)) return { ok: false, error: 'amount_positive' };
  const canonical = new D(amount).toFixed();
  if (!LEDGER_AMOUNT_PATTERN.test(canonical)) return { ok: false, error: 'amount_format' };
  return { ok: true, amount: canonical };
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

/** `POST /payments` formu → gövde (`paymentCreateSchema` ile aynı sınırlar). */
export function checkPaymentForm(
  form: PaymentFormInput,
  context: { readonly currency: string; readonly now: Date; readonly timeZone: string },
): PaymentFormCheck<PaymentCreateInput> {
  const errors: PaymentFormErrors = {};
  if (form.buyerId === '') errors.buyerId = 'buyer_required';
  const amount = paymentAmountCheck(form.amount);
  if (!amount.ok) errors.amount = amount.error;
  if (form.method === '' || !PAYMENT_METHODS.includes(form.method))
    errors.method = 'method_required';
  const date = form.date.trim();
  if (date === '') errors.date = 'date_required';
  else if (!isIsoDate(date)) errors.date = 'date_invalid';
  // `YYYY-MM-DD` metinleri sözlük sırasıyla karşılaştırılabilir.
  else if (date > paymentToday(context.now, context.timeZone)) errors.date = 'date_future';
  const note = form.note.trim();
  if (note.length > LEDGER_NOTE_MAX) errors.note = 'note_too_long';
  if (Object.keys(errors).length > 0 || !amount.ok || form.method === '') {
    return { ok: false, errors };
  }
  return {
    ok: true,
    body: {
      buyerId: form.buyerId,
      amount: amount.amount,
      currency: context.currency,
      method: form.method,
      receivedAt: paymentReceivedAt(date, context.now, context.timeZone),
      ...(note === '' ? {} : { note }),
    },
  };
}

/**
 * Kargocu "Kapıda nakit aldım" (V12: yalnız nakit, > 0; M1: para birimi siparişinki, alanda kilitli).
 * Anahtar kapalıysa `undefined` (gövdede `cashCollected` yok).
 */
export function checkCashCollected(
  enabled: boolean,
  text: string,
  currency: string,
):
  | { readonly ok: true; readonly cash: CashCollected | undefined }
  | { readonly ok: false; readonly error: PaymentFormError } {
  if (!enabled) return { ok: true, cash: undefined };
  const amount = paymentAmountCheck(text);
  if (!amount.ok) return amount;
  return { ok: true, cash: { amount: amount.amount, currency } };
}

// ---------------------------------------------------------------- gönderim hatası (F5.7b-AC3)

/**
 * `INVALID_STATE_TRANSITION` (`409`): başkası karar verdi / nakit zaten teslim alındı → bilgi + liste
 * yenilenir; `VALIDATION_FAILED` → forma geri; diğerleri genel satır (`errors.<KOD>`).
 */
export type PaymentSubmitErrorTarget = 'already_decided' | 'form' | 'general';

export function paymentSubmitErrorTarget(code: string): PaymentSubmitErrorTarget {
  if (code === 'INVALID_STATE_TRANSITION') return 'already_decided';
  if (code === 'VALIDATION_FAILED') return 'form';
  return 'general';
}
