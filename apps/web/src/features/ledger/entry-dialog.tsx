'use client';
// Açılış bakiyesi / elle düzeltme penceresi (F5.6b; S5 = A, S6 = A; F5.6a K1 = A). UX kararları:
// - İki adım: form → özet ("geri alınmaz, düzeltme yeni kayıtla") → kaydet. Özet adımında
//   `Idempotency-Key` bir kez üretilir; aynı gövdenin yeniden denemesi aynı anahtarla gider, forma
//   dönülürse yeni anahtar (düzeltilmiş gövde eski anahtarla gitmez).
// - Borç / alacak iki seçenekli bölüm; seçeneğin altında perakendeci açısından ne demek olduğu.
// - Tutar `12,50` ya da `12.50`; para birimi seçici (sekmedeki ile başlar). Açılışta vade isteğe bağlı.
// - Hata: doğrulama alanın altında; `LEDGER_OPENING_EXISTS` amber bilgi + "Düzeltme ekle"; diğerleri
//   genel satırda (`errors.<KOD>`). Gerekçe hiçbir hata metnine girmez.
import {
  checkLedgerForm,
  createIdempotencyKey,
  formatMoney,
  browseCurrency,
  type LedgerFormErrors,
  type LedgerFormKind,
  LEDGER_NOTE_MAX,
  ledgerSubmitErrorTarget,
  type LedgerSide,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { Dialog } from '../ui/dialog';
import { Button, Field, SelectInput, TextArea, TextInput } from '../ui/primitives';
import {
  type AdjustmentBody,
  type OpeningBalanceBody,
  usePostAdjustment,
  usePostOpeningBalance,
} from './api';
import { createSubmitOnce } from './submit-once';

type Review =
  | { kind: 'opening'; body: OpeningBalanceBody; key: string }
  | { kind: 'adjustment'; body: AdjustmentBody; key: string };

export function LedgerEntryDialog({
  businessId,
  buyerId,
  buyerName,
  kind,
  currencies,
  initialCurrency,
  onClose,
  onSwitchToAdjustment,
}: {
  businessId: string | undefined;
  buyerId: string;
  buyerName: string | null;
  kind: LedgerFormKind;
  currencies: readonly string[];
  initialCurrency: string;
  onClose: () => void;
  onSwitchToAdjustment: () => void;
}) {
  const t = useTranslations('ledger');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const opening = usePostOpeningBalance(businessId);
  const adjustment = usePostAdjustment(businessId);
  const lock = useRef(createSubmitOnce());
  const [side, setSide] = useState<LedgerSide | ''>('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(initialCurrency);
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<LedgerFormErrors>({});
  const [review, setReview] = useState<Review | null>(null);
  const active = kind === 'opening' ? opening : adjustment;
  const error = active.error instanceof ApiError ? active.error : null;
  const target = error === null ? null : ledgerSubmitErrorTarget(error.code);
  const busy = active.isPending;

  const next = () => {
    const form = { side, amount, note, dueDate };
    const context = { buyerId, currency };
    const key = createIdempotencyKey('ledger');
    if (kind === 'opening') {
      const check = checkLedgerForm('opening', form, context);
      if (!check.ok) {
        setErrors(check.errors);
        return;
      }
      setReview({ kind, body: { ...check.body, dueDate: check.body.dueDate ?? null }, key });
    } else {
      const check = checkLedgerForm('adjustment', form, context);
      if (!check.ok) {
        setErrors(check.errors);
        return;
      }
      setReview({ kind, body: check.body, key });
    }
    setErrors({});
    active.reset();
  };

  const submit = () => {
    if (review === null) return;
    lock.current.run((release) => {
      const options = {
        onSuccess: onClose,
        onError: (failure: Error) => {
          if (failure instanceof ApiError && ledgerSubmitErrorTarget(failure.code) === 'form') {
            setReview(null);
          }
        },
        onSettled: release,
      };
      if (review.kind === 'opening') {
        opening.mutate({ body: review.body, idempotencyKey: review.key }, options);
      } else {
        adjustment.mutate({ body: review.body, idempotencyKey: review.key }, options);
      }
    });
  };

  const fieldError = (code: string | undefined) =>
    code === undefined ? undefined : t(`form.error.${code}`);

  return (
    <Dialog labelledBy="ledger-entry-title" describedBy="ledger-entry-body" onClose={onClose}>
      <div className="space-y-5" data-testid={`ledger-${kind}-dialog`}>
        <div className="space-y-1">
          <h2 id="ledger-entry-title" className="text-lg font-semibold text-slate-900">
            {t(`form.title_${kind}`)}
          </h2>
          <p id="ledger-entry-body" className="text-sm text-slate-500">
            {buyerName === null
              ? t(`form.body_${kind}`)
              : t(`form.body_${kind}_named`, { name: buyerName })}
          </p>
        </div>

        {review === null ? (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">{t('form.side')}</legend>
              <div
                role="radiogroup"
                aria-label={t('form.side')}
                className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
              >
                {(['debit', 'credit'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={side === value}
                    data-testid={`ledger-side-${value}`}
                    className={
                      side === value
                        ? 'rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm transition-colors duration-200'
                        : 'rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-800'
                    }
                    onClick={() => {
                      setSide(value);
                    }}
                  >
                    {t(`form.side_${value}`)}
                  </button>
                ))}
              </div>
              {errors.side === undefined ? (
                side !== '' && (
                  <p className="text-xs text-slate-500">{t(`form.side_${side}_hint`)}</p>
                )
              ) : (
                <p role="alert" className="text-xs font-medium text-rose-600">
                  {fieldError(errors.side)}
                </p>
              )}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field id="ledger-amount" label={t('form.amount')} error={fieldError(errors.amount)}>
                <TextInput
                  id="ledger-amount"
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
              <Field id="ledger-currency" label={t('form.currency')}>
                <SelectInput
                  id="ledger-currency"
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
            {kind === 'opening' && (
              <Field
                id="ledger-due-date"
                label={t('form.due_date')}
                hint={t('form.due_date_hint')}
                error={fieldError(errors.dueDate)}
              >
                <TextInput
                  id="ledger-due-date"
                  type="date"
                  invalid={errors.dueDate !== undefined}
                  value={dueDate}
                  onChange={(event) => {
                    setDueDate(event.target.value);
                  }}
                />
              </Field>
            )}
            <Field
              id="ledger-note"
              label={t('form.note')}
              hint={t('form.note_hint')}
              error={fieldError(errors.note)}
            >
              <TextArea
                id="ledger-note"
                rows={3}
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
            data-testid="ledger-entry-review"
            className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm"
          >
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t('form.side')}</dt>
              <dd className="font-medium text-slate-900">{t(`form.side_${review.body.side}`)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t('form.amount')}</dt>
              <dd
                className="font-semibold text-slate-900 tabular-nums"
                data-testid="ledger-entry-review-amount"
              >
                {formatMoney(
                  { amount: review.body.amount, currency: review.body.currency },
                  locale,
                  browseCurrency(review.body.currency),
                )}
              </dd>
            </div>
            {review.kind === 'opening' && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">{t('form.due_date')}</dt>
                <dd className="text-slate-900 tabular-nums">
                  {review.body.dueDate ?? t('form.due_date_none')}
                </dd>
              </div>
            )}
            <div className="space-y-1">
              <dt className="text-slate-500">{t('form.note')}</dt>
              <dd className="break-words whitespace-pre-line text-slate-900">{review.body.note}</dd>
            </div>
            <p className="border-t border-slate-200/80 pt-3 text-xs text-slate-500">
              {t('form.irreversible')}
            </p>
          </dl>
        )}

        {target === 'opening_exists' && (
          <div
            role="alert"
            data-testid="ledger-opening-exists"
            className="space-y-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <p>{tErrors('LEDGER_OPENING_EXISTS')}</p>
            <Button variant="secondary" onClick={onSwitchToAdjustment}>
              {t('form.to_adjustment')}
            </Button>
          </div>
        )}
        {(target === 'general' || target === 'form') && error !== null && (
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
              <Button data-testid="ledger-entry-next" onClick={next}>
                {t('form.next')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  active.reset();
                  setReview(null);
                }}
              >
                {t('form.back')}
              </Button>
              <Button
                data-testid="ledger-entry-submit"
                disabled={busy || target === 'opening_exists'}
                onClick={submit}
              >
                {busy ? t('busy') : t(`form.submit_${kind}`)}
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
