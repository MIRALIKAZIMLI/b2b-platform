'use client';
// "Tahsilat gir" penceresi (F5.7b; US-051 AC1, AC4). Toptancı cari detayından açılır. UX kararları:
// - İki adım: form (tutar + para birimi, yöntem, tarih, not) → özet → kaydet. `Idempotency-Key` özet
//   adımında bir kez üretilir; aynı gövdenin yeniden denemesi aynı anahtarla gider, forma dönülürse
//   yeni anahtar. Çift tıklama `createSubmitOnce` ile tek istek.
// - Yöntem üç seçenekli bölüm (nakit, havale, kart). Tarih varsayılanı toptancının bugünü; gelecek gün
//   seçilemez (Mimar E4: bugün → şu an, geçmiş gün → o günün 12:00'si).
// - Kapsam `assigned` (temsilci) ise amber bilgi: "muhasebe onayına gider, cari şimdi değişmez".
// - Hata: doğrulama alanın altında; diğerleri genel satırda (`errors.<KOD>`). Not hata metnine girmez.
import {
  browseCurrency,
  checkPaymentForm,
  createIdempotencyKey,
  formatMoney,
  LEDGER_NOTE_MAX,
  PAYMENT_METHODS,
  type PaymentCreateInput,
  type PaymentFormErrors,
  type PaymentMethod,
  paymentSubmitErrorTarget,
  paymentToday,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { createSubmitOnce } from '../ledger/submit-once';
import { Dialog } from '../ui/dialog';
import { Button, Field, SelectInput, TextArea, TextInput } from '../ui/primitives';
import { usePostPayment } from './api';

export function PaymentDialog({
  businessId,
  buyerId,
  buyerName,
  scope,
  currencies,
  initialCurrency,
  timeZone,
  onClose,
}: {
  businessId: string | undefined;
  buyerId: string;
  buyerName: string | null;
  scope: 'all' | 'assigned';
  currencies: readonly string[];
  initialCurrency: string;
  timeZone: string;
  onClose: () => void;
}) {
  const t = useTranslations('payments');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const post = usePostPayment(businessId);
  const lock = useRef(createSubmitOnce());
  const [today] = useState(() => paymentToday(new Date(), timeZone));
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(initialCurrency);
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [review, setReview] = useState<{ body: PaymentCreateInput; key: string } | null>(null);
  const error = post.error instanceof ApiError ? post.error : null;
  const busy = post.isPending;

  const next = () => {
    const check = checkPaymentForm(
      { buyerId, amount, method, date, note },
      { currency, now: new Date(), timeZone },
    );
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    post.reset();
    setReview({ body: check.body, key: createIdempotencyKey('pay') });
  };

  const submit = () => {
    if (review === null) return;
    lock.current.run((release) => {
      post.mutate(
        { body: review.body, idempotencyKey: review.key },
        {
          onSuccess: onClose,
          onError: (failure) => {
            if (failure instanceof ApiError && paymentSubmitErrorTarget(failure.code) === 'form') {
              setReview(null);
            }
          },
          onSettled: release,
        },
      );
    });
  };

  const fieldError = (code: string | undefined) =>
    code === undefined ? undefined : t(`form.error.${code}`);

  return (
    <Dialog labelledBy="payment-title" describedBy="payment-body" onClose={onClose}>
      <div className="space-y-5" data-testid="payment-dialog">
        <div className="space-y-1">
          <h2 id="payment-title" className="text-lg font-semibold text-slate-900">
            {t('form.title')}
          </h2>
          <p id="payment-body" className="text-sm text-slate-500">
            {buyerName === null ? t('form.body') : t('form.body_named', { name: buyerName })}
          </p>
        </div>
        {scope === 'assigned' && (
          <p
            data-testid="payment-needs-review"
            className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            {t('form.needs_review')}
          </p>
        )}

        {review === null ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field id="payment-amount" label={t('form.amount')} error={fieldError(errors.amount)}>
                <TextInput
                  id="payment-amount"
                  data-autofocus
                  inputMode="decimal"
                  autoComplete="off"
                  invalid={errors.amount !== undefined}
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                  }}
                />
              </Field>
              <Field id="payment-currency" label={t('form.currency')}>
                <SelectInput
                  id="payment-currency"
                  value={currency}
                  onChange={(event) => {
                    setCurrency(event.target.value);
                  }}
                >
                  {currencies.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">{t('form.method')}</legend>
              <div
                role="radiogroup"
                aria-label={t('form.method')}
                className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
              >
                {PAYMENT_METHODS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={method === value}
                    data-testid={`payment-method-${value}`}
                    className={
                      method === value
                        ? 'rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm transition-colors duration-200'
                        : 'rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-800'
                    }
                    onClick={() => {
                      setMethod(value);
                    }}
                  >
                    {t(`method.${value}`)}
                  </button>
                ))}
              </div>
              {errors.method !== undefined && (
                <p role="alert" className="text-xs font-medium text-rose-600">
                  {fieldError(errors.method)}
                </p>
              )}
            </fieldset>
            <Field id="payment-date" label={t('form.date')} error={fieldError(errors.date)}>
              <TextInput
                id="payment-date"
                type="date"
                max={today}
                invalid={errors.date !== undefined}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                }}
              />
            </Field>
            <Field
              id="payment-note"
              label={t('form.note')}
              hint={t('form.note_hint')}
              error={fieldError(errors.note)}
            >
              <TextArea
                id="payment-note"
                rows={2}
                maxLength={LEDGER_NOTE_MAX}
                invalid={errors.note !== undefined}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                }}
              />
            </Field>
          </div>
        ) : (
          <dl
            data-testid="payment-review"
            className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm"
          >
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t('form.amount')}</dt>
              <dd
                className="font-semibold text-slate-900 tabular-nums"
                data-testid="payment-review-amount"
              >
                {formatMoney(
                  { amount: review.body.amount, currency: review.body.currency },
                  locale,
                  browseCurrency(review.body.currency),
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t('form.method')}</dt>
              <dd className="font-medium text-slate-900">{t(`method.${review.body.method}`)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t('form.date')}</dt>
              <dd className="text-slate-900 tabular-nums">{date}</dd>
            </div>
            {review.body.note !== undefined && (
              <div className="space-y-1">
                <dt className="text-slate-500">{t('form.note')}</dt>
                <dd className="break-words whitespace-pre-line text-slate-900">
                  {review.body.note}
                </dd>
              </div>
            )}
            <p className="border-t border-slate-200/80 pt-3 text-xs text-slate-500">
              {scope === 'all' ? t('form.posts_now') : t('form.needs_review')}
            </p>
          </dl>
        )}

        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {tErrors(error.code)}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {review === null ? (
            <>
              <Button variant="secondary" onClick={onClose}>
                {t('form.cancel')}
              </Button>
              <Button data-testid="payment-next" onClick={next}>
                {t('form.next')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  post.reset();
                  setReview(null);
                }}
              >
                {t('form.back')}
              </Button>
              <Button data-testid="payment-submit" disabled={busy} onClick={submit}>
                {busy ? t('busy') : t('form.submit')}
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
