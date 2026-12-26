'use client';
// Kargocularda bekleyen nakit (F5.7b; US-051 AC2, AC3). Toptancı `/seller/courier-cash`. UX kararları:
// - Üstte para birimi başına toplam kartı (süzgece uyan tüm satırlar; API `totals`).
// - Süzgeç: durum (bekleyen / teslim alınan) ve kargocu. Kargocu seçenekleri yüklenen satırların
//   `courierName`'inden (Mimar E3; muhasebede `delivery.assign` yok).
// - Satır: tarih, kargocu, müşteri, tutar, durum; "Teslim aldım" `ledger.courier_cash.manage` ile ve
//   onay adımıyla. `409`: "zaten teslim alındı" bilgisi, liste yenilenir. Çift tıklama tek istek.
import {
  browseCurrency,
  canManageCourierCash,
  type CourierCashStatus,
  COURIER_CASH_STATUSES,
  formatDate,
  formatMoney,
  paymentSubmitErrorTarget,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useLedgerBalances } from '../ledger/api';
import { SummaryTile } from '../ledger/balances-page';
import { createSubmitOnce } from '../ledger/submit-once';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Dialog } from '../ui/dialog';
import { Badge, Button, Card, Field, PageHeader, SelectInput } from '../ui/primitives';
import { type CourierCash, useCourierCash, useHandOverCash } from './api';
import { submitDecision } from './submit-decision';

export function CourierCashPage() {
  const t = useTranslations('payments');
  const locale = useLocale();
  const shell = useShell();
  const allowed = canManageCourierCash(shell.me?.activeBusiness?.permissions ?? []);
  const businessId = allowed ? shell.activeBusinessId : undefined;
  const zone = shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE;
  const chain = { user: shell.me?.timezone ?? null, business: zone, country: DEFAULT_TIMEZONE };
  const [status, setStatus] = useState<CourierCashStatus>('held');
  const [courier, setCourier] = useState('');
  const [couriers, setCouriers] = useState<ReadonlyMap<string, string>>(new Map());
  const list = useCourierCash(businessId, { status, courierMembershipId: courier });
  const balances = useLedgerBalances(businessId);
  const names = new Map(
    (balances.data?.pages ?? [])
      .flatMap((page) => page.items)
      .map((row) => [row.counterpartyId, row.counterpartyName] as const),
  );
  const [confirming, setConfirming] = useState<CourierCash | null>(null);
  const [already, setAlready] = useState(false);
  const pages = list.data?.pages ?? [];
  const rows = pages.flatMap((page) => page.items);
  const totals = pages[0]?.totals ?? [];
  // Süzgeç seçenekleri: görülen kargocular birikir (süzgeç seçilince liste daralsa da kalır).
  const unseen = rows.filter((row) => !couriers.has(row.courierMembershipId));
  if (unseen.length > 0) {
    const nextMap = new Map(couriers);
    for (const row of unseen) {
      nextMap.set(row.courierMembershipId, row.courierName ?? t('courier_unknown'));
    }
    setCouriers(nextMap);
  }

  if (!allowed) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
        <PageHeader title={t('cash.title')} />
        <Card className="max-w-xl p-8">
          <p role="alert" data-testid="courier-cash-no-access" className="text-sm text-slate-600">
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
        title={t('cash.title')}
        description={t('cash.description')}
      />

      {list.data !== undefined && (
        <section aria-label={t('cash.totals')} className="grid gap-4 md:grid-cols-3">
          {totals.length === 0 ? (
            <SummaryTile
              label={t(`cash.total_${status}`)}
              value={formatMoney({ amount: '0', currency: 'AZN' }, locale, browseCurrency('AZN'))}
              tone="slate"
              testId="courier-cash-total"
            />
          ) : (
            totals.map((total) => (
              <SummaryTile
                key={total.currency}
                label={t(`cash.total_${status}`)}
                value={formatMoney(total, locale, browseCurrency(total.currency))}
                tone={status === 'held' ? 'amber' : 'slate'}
                testId="courier-cash-total"
              />
            ))
          )}
        </section>
      )}

      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <Field id="courier-cash-status" label={t('cash.filter_status')}>
          <SelectInput
            id="courier-cash-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as CourierCashStatus);
              setAlready(false);
            }}
          >
            {COURIER_CASH_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`cash.status.${value}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field id="courier-cash-courier" label={t('cash.filter_courier')}>
          <SelectInput
            id="courier-cash-courier"
            value={courier}
            onChange={(event) => {
              setCourier(event.target.value);
              setAlready(false);
            }}
          >
            <option value="">{t('cash.all_couriers')}</option>
            {[...couriers.entries()].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectInput>
        </Field>
      </Card>

      {already && (
        <p
          role="status"
          data-testid="courier-cash-already"
          className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {t('cash.already_handed_over')}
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
          <p className="text-base font-semibold text-slate-900">{t(`cash.empty_${status}`)}</p>
          <p className="max-w-md text-sm text-slate-500">{t('cash.empty_hint')}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="overflow-x-auto">
            <table data-testid="courier-cash-table" className="w-full min-w-[48rem] text-sm">
              <thead className="border-b border-slate-200/80 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3">
                    {t('column.date')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('cash.courier')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('column.customer')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    {t('column.amount')}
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
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    data-testid="courier-cash-row"
                    className="transition-colors duration-200 hover:bg-slate-50/60"
                  >
                    <td className="px-5 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                      {formatDate(row.createdAt, locale, chain)}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {row.courierName ?? t('courier_unknown')}
                    </td>
                    <td className="px-5 py-3">
                      <Link
                        href={`/${locale}/seller/ledger/${row.buyerId}`}
                        className="text-slate-700 transition-colors duration-200 hover:text-indigo-600"
                      >
                        {names.get(row.buyerId) ?? t('customer_unknown')}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {formatMoney(
                        { amount: row.amount, currency: row.currency },
                        locale,
                        browseCurrency(row.currency),
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={row.status === 'held' ? 'amber' : 'emerald'}>
                        {t(`cash.status.${row.status}`)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {row.status === 'held' && (
                        <Button
                          data-testid="courier-cash-hand-over"
                          onClick={() => {
                            setAlready(false);
                            setConfirming(row);
                          }}
                        >
                          {t('cash.hand_over')}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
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

      {confirming !== null && (
        <HandOverDialog
          businessId={businessId}
          cash={confirming}
          onClose={() => {
            setConfirming(null);
          }}
          onAlready={() => {
            setConfirming(null);
            setAlready(true);
          }}
        />
      )}
    </div>
  );
}

function HandOverDialog({
  businessId,
  cash,
  onClose,
  onAlready,
}: {
  businessId: string | undefined;
  cash: CourierCash;
  onClose: () => void;
  onAlready: () => void;
}) {
  const t = useTranslations('payments');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const handOver = useHandOverCash(businessId);
  const lock = useRef(createSubmitOnce());
  const error = handOver.error instanceof ApiError ? handOver.error : null;

  const submit = () => {
    submitDecision(
      lock.current,
      (handlers) => {
        handOver.mutate({ id: cash.id }, handlers);
      },
      { onDone: onClose, onAlreadyDecided: onAlready },
    );
  };

  return (
    <Dialog labelledBy="hand-over-title" describedBy="hand-over-body" onClose={onClose}>
      <div className="space-y-5" data-testid="courier-cash-dialog">
        <div className="space-y-1">
          <h2 id="hand-over-title" className="text-lg font-semibold text-slate-900">
            {t('cash.confirm_title')}
          </h2>
          <p id="hand-over-body" className="text-sm text-slate-500">
            {t('cash.confirm_body', {
              name: cash.courierName ?? t('courier_unknown'),
              amount: formatMoney(
                { amount: cash.amount, currency: cash.currency },
                locale,
                browseCurrency(cash.currency),
              ),
            })}
          </p>
        </div>
        {error !== null && paymentSubmitErrorTarget(error.code) !== 'already_decided' && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {tErrors(error.code)}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={handOver.isPending} onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button data-testid="courier-cash-confirm" disabled={handOver.isPending} onClick={submit}>
            {handOver.isPending ? t('busy') : t('cash.confirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
