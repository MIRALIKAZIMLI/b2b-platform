'use client';
// Tahsilatlar (F5.7b; US-051 AC1, AC4). Toptancı `/seller/payments`. UX kararları:
// - Sekmeler: onay bekleyen (varsayılan; onay izni yoksa kaydedilen), kaydedilen, reddedilen.
// - Satır: tarih, müşteri (cariye bağlantı), tutar, yöntem, giren kişi (Mimar E2 `enteredByName`),
//   durum rozeti. Onayla / Reddet yalnız `ledger.payment.review` ile; giren kişinin kendi satırında
//   düğme yerine "Kendi kaydınız, başka biri onaylar" bilgisi (M2).
// - Karar penceresi: özet + (redde) isteğe bağlı not + onay. `409`: "başkası karar verdi" bilgisi,
//   liste yenilenir. Çift tıklama tek istek.
// - Müşteri adı `/ledger/balances`'ın yüklenen sayfalarından eşlenir (yoksa "Müşteri").
import {
  browseCurrency,
  canReviewPayments,
  canViewPayments,
  formatDate,
  formatMoney,
  LEDGER_NOTE_MAX,
  PAYMENT_STATUSES,
  type PaymentStatus,
  paymentReviewAction,
  paymentStatusTone,
  paymentSubmitErrorTarget,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useLedgerBalances } from '../ledger/api';
import { createSubmitOnce } from '../ledger/submit-once';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Dialog } from '../ui/dialog';
import { Badge, Button, Card, Field, PageHeader, TextArea } from '../ui/primitives';
import { type Payment, usePayments, useReviewPayment } from './api';
import { submitDecision } from './submit-decision';

const TONE = { amber: 'amber', emerald: 'emerald', rose: 'slate' } as const;

export function PaymentsPage() {
  const t = useTranslations('payments');
  const locale = useLocale();
  const shell = useShell();
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const allowed = canViewPayments(permissions);
  const reviewer = canReviewPayments(permissions);
  const businessId = allowed ? shell.activeBusinessId : undefined;
  const userId = shell.me?.id;
  const zone = shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE;
  const chain = { user: shell.me?.timezone ?? null, business: zone, country: DEFAULT_TIMEZONE };
  const [status, setStatus] = useState<PaymentStatus>(reviewer ? 'pending_review' : 'posted');
  const list = usePayments(businessId, status);
  const balances = useLedgerBalances(businessId);
  const names = new Map(
    (balances.data?.pages ?? [])
      .flatMap((page) => page.items)
      .map((row) => [row.counterpartyId, row.counterpartyName] as const),
  );
  const [deciding, setDeciding] = useState<{
    payment: Payment;
    decision: 'post' | 'reject';
  } | null>(null);
  const [decided, setDecided] = useState(false);
  const rows = (list.data?.pages ?? []).flatMap((page) => page.items);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
        <PageHeader title={t('page.title')} />
        <Card className="max-w-xl p-8">
          <p role="alert" data-testid="payments-no-access" className="text-sm text-slate-600">
            {t('page.no_access')}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        eyebrow={t('page.eyebrow')}
        title={t('page.title')}
        description={t('page.description')}
      />

      <div
        role="tablist"
        aria-label={t('page.tabs')}
        className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1"
      >
        {PAYMENT_STATUSES.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={value === status}
            data-testid={`payments-tab-${value}`}
            className={
              value === status
                ? 'rounded-lg bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 shadow-sm'
                : 'rounded-lg px-4 py-1.5 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-800'
            }
            onClick={() => {
              setStatus(value);
              setDecided(false);
            }}
          >
            {t(`tab.${value}`)}
          </button>
        ))}
      </div>

      {decided && (
        <p
          role="status"
          data-testid="payments-already-decided"
          className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {t('review.already_decided')}
        </p>
      )}

      {list.isError ? (
        <LoadFailed
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.data === undefined ? (
        <Card className="h-40 animate-pulse bg-slate-50">
          <span className="sr-only">{t('loading')}</span>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-900">{t(`empty.${status}`)}</p>
          <p className="max-w-md text-sm text-slate-500">{t('empty.hint')}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="overflow-x-auto">
            <table data-testid="payments-table" className="w-full min-w-[56rem] text-sm">
              <thead className="border-b border-slate-200/80 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3">
                    {t('column.date')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('column.customer')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    {t('column.amount')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('column.method')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('column.entered_by')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('column.status')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    <span className="sr-only">{t('column.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((payment) => {
                  const action = paymentReviewAction(permissions, payment, userId);
                  return (
                    <tr
                      key={payment.id}
                      data-testid="payments-row"
                      className="transition-colors duration-200 hover:bg-slate-50/60"
                    >
                      <td className="px-5 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                        {formatDate(payment.receivedAt, locale, chain)}
                      </td>
                      <td className="px-5 py-3">
                        <Link
                          href={`/${locale}/seller/ledger/${payment.counterpartyId}`}
                          className="font-medium text-slate-900 transition-colors duration-200 hover:text-indigo-600"
                        >
                          {names.get(payment.counterpartyId) ?? t('customer_unknown')}
                        </Link>
                      </td>
                      <td
                        data-testid="payments-row-amount"
                        className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums"
                      >
                        {formatMoney(
                          { amount: payment.amount, currency: payment.currency },
                          locale,
                          browseCurrency(payment.currency),
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {t(`method.${payment.method}`)}
                        {payment.deliveryId !== null && (
                          <span className="ml-1 text-xs text-slate-400">{t('at_door')}</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {payment.enteredByName ?? t('entered_by_unknown')}
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={TONE[paymentStatusTone(payment.status)]}>
                          {t(`status.${payment.status}`)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {action === 'buttons' && (
                          <div className="inline-flex gap-2">
                            <Button
                              variant="secondary"
                              data-testid="payments-reject"
                              onClick={() => {
                                setDecided(false);
                                setDeciding({ payment, decision: 'reject' });
                              }}
                            >
                              {t('review.reject')}
                            </Button>
                            <Button
                              data-testid="payments-approve"
                              onClick={() => {
                                setDecided(false);
                                setDeciding({ payment, decision: 'post' });
                              }}
                            >
                              {t('review.approve')}
                            </Button>
                          </div>
                        )}
                        {action === 'own' && (
                          <span data-testid="payments-own" className="text-xs text-slate-500">
                            {t('review.own')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          {list.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={list.isFetchingNextPage}
                onClick={() => {
                  void list.fetchNextPage();
                }}
              >
                {list.isFetchingNextPage ? t('loading') : t('load_more')}
              </Button>
            </div>
          )}
        </div>
      )}

      {deciding !== null && (
        <ReviewDialog
          businessId={businessId}
          payment={deciding.payment}
          decision={deciding.decision}
          customer={names.get(deciding.payment.counterpartyId) ?? null}
          onClose={() => {
            setDeciding(null);
          }}
          onAlreadyDecided={() => {
            setDeciding(null);
            setDecided(true);
          }}
        />
      )}
    </div>
  );
}

function ReviewDialog({
  businessId,
  payment,
  decision,
  customer,
  onClose,
  onAlreadyDecided,
}: {
  businessId: string | undefined;
  payment: Payment;
  decision: 'post' | 'reject';
  customer: string | null;
  onClose: () => void;
  onAlreadyDecided: () => void;
}) {
  const t = useTranslations('payments');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const review = useReviewPayment(businessId);
  const lock = useRef(createSubmitOnce());
  const [note, setNote] = useState('');
  const error = review.error instanceof ApiError ? review.error : null;

  const submit = () => {
    submitDecision(
      lock.current,
      (handlers) => {
        review.mutate(
          { id: payment.id, decision, note: decision === 'reject' ? note.trim() : undefined },
          handlers,
        );
      },
      { onDone: onClose, onAlreadyDecided },
    );
  };

  return (
    <Dialog labelledBy="payment-review-title" describedBy="payment-review-body" onClose={onClose}>
      <div className="space-y-5" data-testid={`payment-review-${decision}`}>
        <div className="space-y-1">
          <h2 id="payment-review-title" className="text-lg font-semibold text-slate-900">
            {t(`review.title_${decision}`)}
          </h2>
          <p id="payment-review-body" className="text-sm text-slate-500">
            {t(`review.body_${decision}`)}
          </p>
        </div>
        <dl className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t('column.customer')}</dt>
            <dd className="font-medium text-slate-900">{customer ?? t('customer_unknown')}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t('column.amount')}</dt>
            <dd className="font-semibold text-slate-900 tabular-nums">
              {formatMoney(
                { amount: payment.amount, currency: payment.currency },
                locale,
                browseCurrency(payment.currency),
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t('column.entered_by')}</dt>
            <dd className="text-slate-900">{payment.enteredByName ?? t('entered_by_unknown')}</dd>
          </div>
          {payment.note !== null && (
            <div className="space-y-1">
              <dt className="text-slate-500">{t('form.note')}</dt>
              <dd className="break-words whitespace-pre-line text-slate-900">{payment.note}</dd>
            </div>
          )}
        </dl>
        {decision === 'reject' && (
          <Field id="payment-review-note" label={t('review.note')} hint={t('review.note_hint')}>
            <TextArea
              id="payment-review-note"
              rows={2}
              maxLength={LEDGER_NOTE_MAX}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
          </Field>
        )}
        {error !== null && paymentSubmitErrorTarget(error.code) !== 'already_decided' && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {tErrors(error.code)}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={review.isPending} onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button
            data-testid="payment-review-submit"
            variant={decision === 'reject' ? 'danger' : 'primary'}
            disabled={review.isPending}
            onClick={submit}
          >
            {review.isPending ? t('busy') : t(`review.submit_${decision}`)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
