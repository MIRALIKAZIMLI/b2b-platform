'use client';
// Bir karşı tarafla cari hareketleri (F5.6b; US-050 AC2). Toptancı `/seller/ledger/[id]`,
// perakendeci `/buyer/ledger/[id]` (yalnız okuma). UX kararları:
// - Başlık karşı taraf adı + "iptal edildi" rozeti; üstte seçili para biriminin bakiye, gecikmiş ve
//   7 gün kartları. Para birimi sekmeleri yalnız birden çok para birimi varsa.
// - Tarih aralığı varsayılanı son 90 gün (toptancının günü) + devir satırı; "Tümü" aralığı kaldırır.
// - Tablo: tarih, tür, belge (sipariş varsa `orderId` ile detaya; numara API'de yok), borç, alacak,
//   yürüyen bakiye, gerekçe. Dar ekranda yatay kaydırma.
// - `ledger.adjust` varsa "Açılış bakiyesi" ve "Düzeltme" düğmeleri (iki adımlı pencere).
// - F5.7b: `ledger.payment.create` varsa "Tahsilat gir" (temsilcide "muhasebe onayına gider").
// - F5.8: tarih alanlarının yanında "Ekstre (PDF)" (seçili aralık; "Tümü"de pasif + ipucu).
import {
  canAdjustLedger,
  canViewLedger,
  formatDate,
  ledgerAbs,
  ledgerBalanceLabel,
  ledgerCell,
  ledgerDefaultRange,
  type LedgerFormKind,
  ledgerSign,
  paymentCreateScope,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { LoadFailed } from '../seller-settings/status';
import { PaymentDialog } from '../payments/payment-dialog';
import { useShell } from '../shell/use-shell';
import { Badge, Button, Card, Field, PageHeader, TextInput } from '../ui/primitives';
import { type LedgerEntryRow, useCounterpartyBalance, useLedgerEntries } from './api';
import { LedgerNoAccess, type LedgerSide, money, SummaryTile } from './balances-page';
import { LedgerEntryDialog } from './entry-dialog';
import { StatementButton } from './statement-button';

export function LedgerEntriesPage({
  side,
  counterpartyId,
}: {
  side: LedgerSide;
  counterpartyId: string;
}) {
  const t = useTranslations('ledger');
  const locale = useLocale();
  const shell = useShell();
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const allowed = canViewLedger(permissions);
  const canAdjust = canAdjustLedger(permissions, side);
  const paymentScope = side === 'seller' ? paymentCreateScope(permissions) : null;
  const [paying, setPaying] = useState(false);
  const businessId = allowed ? shell.activeBusinessId : undefined;
  const zone = shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE;
  const chain = { user: shell.me?.timezone ?? null, business: zone, country: DEFAULT_TIMEZONE };
  const balance = useCounterpartyBalance(businessId, counterpartyId);
  const lines = balance.data ?? [];
  const currencies = lines.length === 0 ? ['AZN'] : lines.map((line) => line.currency);
  const [picked, setPicked] = useState<string | null>(null);
  const currency =
    picked !== null && currencies.includes(picked) ? picked : (currencies[0] ?? 'AZN');
  const [range, setRange] = useState(() => ledgerDefaultRange(new Date(), zone));
  const entries = useLedgerEntries(balance.data === undefined ? undefined : businessId, {
    counterpartyId,
    currency,
    from: range.from,
    to: range.to,
  });
  const [dialog, setDialog] = useState<LedgerFormKind | null>(null);
  const line = lines.find((item) => item.currency === currency);
  const name = lines[0]?.counterpartyName ?? null;
  const first = entries.data?.pages[0];
  const carry =
    range.from === ''
      ? null
      : (first?.openingCarry.find((item) => item.currency === currency)?.amount ?? '0.00');
  const rows = (entries.data?.pages ?? []).flatMap((page) => page.items);
  const notFound = entries.error instanceof ApiError && entries.error.code === 'NOT_FOUND';

  if (!allowed) return <LedgerNoAccess side={side} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <Link
        href={`/${locale}/${side}/ledger`}
        className="inline-flex text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-indigo-600"
      >
        ← {t(`page.title_${side}`)}
      </Link>
      <PageHeader
        eyebrow={t('page.eyebrow')}
        title={name ?? t(`detail.title_unknown_${side}`)}
        description={t(`detail.description_${side}`)}
        action={
          (canAdjust || paymentScope !== null) && !notFound ? (
            <div className="flex flex-wrap gap-3">
              {paymentScope !== null && (
                <Button
                  variant={canAdjust ? 'secondary' : 'primary'}
                  data-testid="ledger-open-payment"
                  onClick={() => {
                    setPaying(true);
                  }}
                >
                  {t('detail.add_payment')}
                </Button>
              )}
              {canAdjust && (
                <>
                  <Button
                    variant="secondary"
                    data-testid="ledger-open-opening"
                    onClick={() => {
                      setDialog('opening');
                    }}
                  >
                    {t('detail.add_opening')}
                  </Button>
                  <Button
                    data-testid="ledger-open-adjustment"
                    onClick={() => {
                      setDialog('adjustment');
                    }}
                  >
                    {t('detail.add_adjustment')}
                  </Button>
                </>
              )}
            </div>
          ) : undefined
        }
      />
      {lines[0]?.connectionStatus === 'cancelled' && (
        <div>
          <Badge tone="slate">{t('connection_cancelled')}</Badge>
        </div>
      )}

      {currencies.length > 1 && (
        <div
          role="tablist"
          aria-label={t('detail.currency')}
          className="inline-flex gap-1 rounded-xl bg-slate-100 p-1"
        >
          {currencies.map((code) => (
            <button
              key={code}
              type="button"
              role="tab"
              aria-selected={code === currency}
              data-testid={`ledger-currency-${code}`}
              className={
                code === currency
                  ? 'rounded-lg bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 shadow-sm'
                  : 'rounded-lg px-4 py-1.5 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-800'
              }
              onClick={() => {
                setPicked(code);
              }}
            >
              {code}
            </button>
          ))}
        </div>
      )}

      {line !== undefined && (
        <section aria-label={t('summary.label')} className="grid gap-4 md:grid-cols-3">
          <SummaryTile
            label={t(`balance_label.${ledgerBalanceLabel(side, line.balance)}`)}
            value={money(ledgerAbs(line.balance), line.currency, locale)}
            tone="slate"
            testId="ledger-detail-balance"
          />
          <SummaryTile
            label={t('overdue')}
            value={money(line.overdue, line.currency, locale)}
            tone={ledgerSign(line.overdue) === 'positive' ? 'rose' : 'slate'}
            testId="ledger-detail-overdue"
          />
          <SummaryTile
            label={t('due_next_7_days')}
            value={money(line.dueNext7Days, line.currency, locale)}
            tone={ledgerSign(line.dueNext7Days) === 'positive' ? 'amber' : 'slate'}
            testId="ledger-detail-due"
          />
        </section>
      )}

      <Card className="grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
        <Field id="ledger-from" label={t('detail.from')}>
          <TextInput
            id="ledger-from"
            type="date"
            value={range.from}
            max={range.to === '' ? undefined : range.to}
            onChange={(event) => {
              setRange((current) => ({ ...current, from: event.target.value }));
            }}
          />
        </Field>
        <Field id="ledger-to" label={t('detail.to')}>
          <TextInput
            id="ledger-to"
            type="date"
            value={range.to}
            min={range.from === '' ? undefined : range.from}
            onChange={(event) => {
              setRange((current) => ({ ...current, to: event.target.value }));
            }}
          />
        </Field>
        <Button
          variant="secondary"
          data-testid="ledger-range-all"
          onClick={() => {
            setRange({ from: '', to: '' });
          }}
        >
          {t('detail.all_time')}
        </Button>
        {!notFound && (
          <StatementButton
            businessId={businessId}
            counterpartyId={counterpartyId}
            permissions={permissions}
            range={range}
          />
        )}
      </Card>

      {notFound ? (
        <Card className="max-w-xl p-8">
          <p role="alert" className="text-sm text-slate-600">
            {t('detail.not_found')}
          </p>
        </Card>
      ) : balance.isError || entries.isError ? (
        <LoadFailed
          onRetry={() => {
            void balance.refetch();
            void entries.refetch();
          }}
        />
      ) : entries.data === undefined ? (
        <div aria-hidden="true" className="h-48 animate-pulse rounded-2xl bg-slate-100" />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 shadow-sm backdrop-blur">
            <table data-testid="ledger-entries" className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <th scope="col" className="px-5 py-3">
                    {t('col.date')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('col.type')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('col.document')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    {t('col.debit')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    {t('col.credit')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    {t('col.balance')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    {t('col.note')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carry !== null && (
                  <tr data-testid="ledger-carry" className="bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-500 tabular-nums">{range.from}</td>
                    <td className="px-5 py-3 font-medium text-slate-700" colSpan={4}>
                      {t('detail.carry')}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {money(carry, currency, locale)}
                    </td>
                    <td className="px-5 py-3" />
                  </tr>
                )}
                {rows.map((row) => (
                  <EntryRow
                    key={row.id}
                    row={row}
                    side={side}
                    date={formatDate(row.postedAt, locale, chain)}
                  />
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                      {t('detail.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {entries.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={entries.isFetchingNextPage}
                onClick={() => {
                  void entries.fetchNextPage();
                }}
              >
                {entries.isFetchingNextPage ? t('loading') : t('load_more')}
              </Button>
            </div>
          )}
        </div>
      )}

      {paying && paymentScope !== null && (
        <PaymentDialog
          businessId={businessId}
          buyerId={counterpartyId}
          buyerName={name}
          scope={paymentScope}
          currencies={currencies.includes('AZN') ? currencies : ['AZN', ...currencies]}
          initialCurrency={currency}
          timeZone={zone}
          onClose={() => {
            setPaying(false);
          }}
        />
      )}

      {dialog !== null && (
        <LedgerEntryDialog
          key={dialog}
          businessId={businessId}
          buyerId={counterpartyId}
          buyerName={name}
          kind={dialog}
          currencies={currencies.includes('AZN') ? currencies : ['AZN', ...currencies]}
          initialCurrency={currency}
          onClose={() => {
            setDialog(null);
          }}
          onSwitchToAdjustment={() => {
            setDialog('adjustment');
          }}
        />
      )}
    </div>
  );
}

function EntryRow({ row, side, date }: { row: LedgerEntryRow; side: LedgerSide; date: string }) {
  const t = useTranslations('ledger');
  const locale = useLocale();
  const debit = ledgerCell(row.debit);
  const credit = ledgerCell(row.credit);
  return (
    <tr
      data-testid="ledger-entry"
      data-type={row.type}
      className="transition-colors duration-200 hover:bg-slate-50/60"
    >
      <td className="px-5 py-3 whitespace-nowrap text-slate-700 tabular-nums">{date}</td>
      <td className="px-5 py-3 whitespace-nowrap text-slate-900">{t(`type.${row.type}`)}</td>
      <td className="px-5 py-3 whitespace-nowrap">
        {row.orderId === null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <Link
            href={`/${locale}/${side}/orders/${row.orderId}`}
            data-testid="ledger-entry-order"
            className="font-medium text-indigo-600 hover:text-indigo-700"
          >
            {t('detail.order_link')}
          </Link>
        )}
      </td>
      <td
        className="px-5 py-3 text-right text-slate-900 tabular-nums"
        data-testid="ledger-entry-debit"
      >
        {debit === null ? '' : money(debit, row.currency, locale)}
      </td>
      <td
        className="px-5 py-3 text-right text-emerald-700 tabular-nums"
        data-testid="ledger-entry-credit"
      >
        {credit === null ? '' : money(credit, row.currency, locale)}
      </td>
      <td
        className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums"
        data-testid="ledger-entry-balance"
      >
        {money(row.runningBalance, row.currency, locale)}
      </td>
      <td className="max-w-xs px-5 py-3 text-slate-600">
        <span className="line-clamp-2 break-words">{row.note ?? ''}</span>
        {row.type === 'opening_balance' && row.dueDate !== null && (
          <span className="block text-xs text-slate-400 tabular-nums">
            {t('detail.due', { date: row.dueDate })}
          </span>
        )}
      </td>
    </tr>
  );
}
