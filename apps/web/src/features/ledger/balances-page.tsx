'use client';
// Cari bakiye listesi (F5.6b; US-050 AC3). Toptancı `/seller/ledger` ("Cari") ve perakendeci
// `/buyer/ledger` ("Borcum") aynı bileşen. UX kararları:
// - Perakendecide üstte para birimi başına özet kartı: toplam borç, gecikmiş (rose), 7 gün (amber).
// - Liste: karşı taraf başına kart; ad + "bağlantı iptal edildi" rozeti; her para biriminde bakiye
//   etiketi ("Alacağımız" / "Borcum"), gecikmiş ve 7 gün tutarı; kart detaya gider.
// - Arama ve "yalnız gecikmiş" süzgeci istemcide, gelen sayfalar üzerinde; "Daha çox" imleçle.
// - Temsilci yalnız API'nin döndürdüğü müşterilerini görür (ek süzgeç yok). `ledger.view` yoksa no_access.
import {
  browseCurrency,
  canViewLedger,
  filterLedgerGroups,
  formatMoney,
  groupLedgerBalances,
  ledgerAbs,
  ledgerBalanceLabel,
  type LedgerCounterpartyGroup,
  ledgerSign,
  ledgerTotalsByCurrency,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Badge, Button, Card, PageHeader, TextInput } from '../ui/primitives';
import { useLedgerBalances } from './api';

export type LedgerSide = 'seller' | 'buyer';

export function money(amount: string, currency: string, locale: string): string {
  return formatMoney({ amount, currency }, locale, browseCurrency(currency));
}

export function LedgerNoAccess({ side }: { side: LedgerSide }) {
  const t = useTranslations('ledger');
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader title={t(`page.title_${side}`)} />
      <Card className="max-w-xl p-8">
        <p role="alert" data-testid="ledger-no-access" className="text-sm text-slate-600">
          {t('page.no_access')}
        </p>
      </Card>
    </div>
  );
}

export function LedgerBalancesPage({ side }: { side: LedgerSide }) {
  const t = useTranslations('ledger');
  const locale = useLocale();
  const shell = useShell();
  const allowed = canViewLedger(shell.me?.activeBusiness?.permissions ?? []);
  const balances = useLedgerBalances(allowed ? shell.activeBusinessId : undefined);
  const [query, setQuery] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const rows = (balances.data?.pages ?? []).flatMap((page) => page.items);
  const groups = groupLedgerBalances(rows);
  const visible = filterLedgerGroups(groups, query, { onlyOverdue });
  const filtered = query.trim() !== '' || onlyOverdue;

  if (!allowed) return <LedgerNoAccess side={side} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        eyebrow={t('page.eyebrow')}
        title={t(`page.title_${side}`)}
        description={t(`page.description_${side}`)}
      />

      {side === 'buyer' && balances.data !== undefined && rows.length > 0 && (
        <BuyerSummary rows={rows} />
      )}

      {groups.length > 0 && (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <label htmlFor="ledger-search" className="sr-only">
            {t(`filter.search_${side}`)}
          </label>
          <TextInput
            id="ledger-search"
            type="search"
            placeholder={t(`filter.search_${side}`)}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              checked={onlyOverdue}
              onChange={(event) => {
                setOnlyOverdue(event.target.checked);
              }}
            />
            {t('filter.only_overdue')}
          </label>
        </Card>
      )}

      {balances.isError ? (
        <LoadFailed
          onRetry={() => {
            void balances.refetch();
          }}
        />
      ) : balances.data === undefined ? (
        <ListSkeleton />
      ) : visible.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-900">
            {filtered ? t('empty.filtered') : t(`empty.title_${side}`)}
          </p>
          <p className="max-w-md text-sm text-slate-500">{t(`empty.hint_${side}`)}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <ul data-testid="ledger-balances" className="grid gap-4 lg:grid-cols-2">
            {visible.map((group) => (
              <BalanceCard
                key={group.counterpartyId}
                group={group}
                side={side}
                href={`/${locale}/${side}/ledger/${group.counterpartyId}`}
              />
            ))}
          </ul>
          {balances.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={balances.isFetchingNextPage}
                onClick={() => {
                  void balances.fetchNextPage();
                }}
              >
                {balances.isFetchingNextPage ? t('loading') : t('load_more')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function BuyerSummary({ rows }: { rows: Parameters<typeof ledgerTotalsByCurrency>[0] }) {
  const t = useTranslations('ledger');
  const locale = useLocale();
  return (
    <section aria-label={t('summary.label')} className="grid gap-4 md:grid-cols-3">
      {ledgerTotalsByCurrency(rows).map((total) => (
        <div key={total.currency} className="contents" data-testid="ledger-summary">
          <SummaryTile
            label={t(`balance_label.${ledgerBalanceLabel('buyer', total.balance)}`)}
            value={money(ledgerAbs(total.balance), total.currency, locale)}
            tone="slate"
            testId="ledger-summary-balance"
          />
          <SummaryTile
            label={t('overdue')}
            value={money(total.overdue, total.currency, locale)}
            tone={ledgerSign(total.overdue) === 'positive' ? 'rose' : 'slate'}
            testId="ledger-summary-overdue"
          />
          <SummaryTile
            label={t('due_next_7_days')}
            value={money(total.dueNext7Days, total.currency, locale)}
            tone={ledgerSign(total.dueNext7Days) === 'positive' ? 'amber' : 'slate'}
            testId="ledger-summary-due"
          />
        </div>
      ))}
    </section>
  );
}

const TILE_TONE: Record<'slate' | 'rose' | 'amber', string> = {
  slate: 'text-slate-900',
  rose: 'text-rose-600',
  amber: 'text-amber-600',
};

export function SummaryTile({
  label,
  value,
  tone,
  testId,
}: {
  label: string;
  value: string;
  tone: 'slate' | 'rose' | 'amber';
  testId: string;
}) {
  return (
    <Card className="space-y-1 p-5">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p
        data-testid={testId}
        className={`text-2xl font-semibold tracking-tight tabular-nums ${TILE_TONE[tone]}`}
      >
        {value}
      </p>
    </Card>
  );
}

function BalanceCard({
  group,
  side,
  href,
}: {
  group: LedgerCounterpartyGroup;
  side: LedgerSide;
  href: string;
}) {
  const t = useTranslations('ledger');
  const locale = useLocale();
  return (
    <li data-testid="ledger-balance-card">
      <Link
        href={href}
        className="block h-full rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm backdrop-blur transition-all duration-200 hover:border-indigo-200 hover:shadow-md focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-base font-semibold text-slate-900">
            {group.counterpartyName}
          </span>
          {group.connectionStatus === 'cancelled' && (
            <Badge tone="slate">{t('connection_cancelled')}</Badge>
          )}
        </div>
        <div className="mt-4 space-y-3">
          {group.lines.map((line) => {
            const label = ledgerBalanceLabel(side, line.balance);
            return (
              <div
                key={line.currency}
                data-testid="ledger-balance-line"
                className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0"
              >
                <div>
                  <p className="text-xs text-slate-500">{t(`balance_label.${label}`)}</p>
                  <p
                    data-testid="ledger-balance-amount"
                    className="text-lg font-semibold text-slate-900 tabular-nums"
                  >
                    {money(ledgerAbs(line.balance), line.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t('overdue')}</p>
                  <p
                    className={`text-sm font-semibold tabular-nums ${ledgerSign(line.overdue) === 'positive' ? 'text-rose-600' : 'text-slate-400'}`}
                  >
                    {money(line.overdue, line.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t('due_next_7_days')}</p>
                  <p
                    className={`text-sm font-semibold tabular-nums ${ledgerSign(line.dueNext7Days) === 'positive' ? 'text-amber-600' : 'text-slate-400'}`}
                  >
                    {money(line.dueNext7Days, line.currency, locale)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Link>
    </li>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
      {[0, 1].map((row) => (
        <div key={row} className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-6">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
          <div className="h-6 w-56 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
