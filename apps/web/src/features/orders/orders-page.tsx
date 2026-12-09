'use client';
// Sipariş listesi (F4.6b; US-043, US-048 liste kısmı). Toptancı ve perakendeci aynı bileşen, `side`
// ile. UX kararları:
// - Başlık + açıklama; altında durum sekmeleri (Yeni / İşlənir / Çatdırılıb / Bağlanıb / Hamısı;
//   adres `?tab=`). Toptancıda açılış "Yeni" (karar bekleyen iş önce), perakendecide "Hamısı".
// - Süzgeç şeridi tek kartta: karşı taraf, şube (perakendecide birden çok şube varsa), tarih aralığı,
//   perakendecide "Yalnız mənim sifarişlərim" (`mine`, F4.2b K1 = A). Süzgeç değişince liste baştan.
// - Satır bütünüyle detay bağlantısı: numara + durum rozeti, karşı taraf, şube; sağda toplam
//   (`tabular-nums`) ve gönderim zamanı, kalem sayısı. Hover'da kart vurgusu.
// - "Daha çox" yalnız `nextCursor` varsa (en yeni önce; Müfettiş #114 notu).
// - Boş (sekmeye göre metin), yükleniyor (iskelet), hata (yeniden dene). Alanla uyuşmayan satır
//   (iki yetenekli işletme, #114) gösterilmez.
import {
  browseCurrency,
  formatDateTime,
  formatMoney,
  isOrderListTab,
  ORDER_LIST_TAB_KEYS,
  ORDER_LIST_TABS,
  type OrderListTab,
  orderDayRange,
  orderSide,
  resolveTimeZone,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useBrowseOptions } from '../browse/api';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Button, Card, Field, PageHeader, SelectInput, TextInput } from '../ui/primitives';
import { type CounterpartyOption, type OrderSummary, useCustomerOptions, useOrders } from './api';
import { OrderStatusBadge } from './status-badge';

export type OrderSide = 'seller' | 'buyer';

export function OrdersPage({ side }: { side: OrderSide }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const shell = useShell();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const businessId = shell.activeBusinessId;
  const permissions = new Set(
    (shell.me?.activeBusiness?.permissions ?? []).map((permission) => permission.code),
  );
  const requestedTab = search.get('tab');
  const tab: OrderListTab = isOrderListTab(requestedTab)
    ? requestedTab
    : side === 'seller'
      ? 'new'
      : 'all';
  const timeZone = resolveTimeZone({ user: shell.me?.timezone ?? null, country: DEFAULT_TIMEZONE });

  const [counterpartyId, setCounterpartyId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [mine, setMine] = useState(false);

  const customers = useCustomerOptions(
    businessId,
    side === 'seller' && permissions.has('connections.view'),
  );
  const browse = useBrowseOptions(
    side === 'buyer' && permissions.has('catalog.browse') ? businessId : undefined,
  );
  const counterparties: readonly CounterpartyOption[] =
    side === 'seller' ? (customers.data ?? []) : (browse.data?.sellers ?? []);
  const branches = side === 'buyer' ? (browse.data?.branches ?? []) : [];
  const range = orderDayRange(fromDay, toDay, timeZone);
  const rangeInvalid = range.from !== undefined && range.to !== undefined && range.from > range.to;

  const orders = useOrders(rangeInvalid ? undefined : businessId, {
    status: ORDER_LIST_TABS[tab],
    counterpartyId: counterpartyId === '' ? undefined : counterpartyId,
    branchId: branchId === '' ? undefined : branchId,
    from: range.from,
    to: range.to,
    mine: side === 'buyer' && mine,
  });
  const rows = (orders.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((order) => orderSide(order, businessId) === side);
  const formatAt = (iso: string) =>
    formatDateTime(iso, locale, { user: shell.me?.timezone ?? null, country: DEFAULT_TIMEZONE });
  const filtered =
    counterpartyId !== '' || branchId !== '' || fromDay !== '' || toDay !== '' || mine;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        eyebrow={t(`${side}.eyebrow`)}
        title={t(`${side}.title`)}
        description={t(`${side}.description`)}
      />

      <nav
        aria-label={t('tabs_label')}
        className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/70 p-1 shadow-sm backdrop-blur sm:w-fit"
      >
        {ORDER_LIST_TAB_KEYS.map((key) => {
          const current = key === tab;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={current}
              data-testid={`orders-tab-${key}`}
              onClick={() => {
                router.replace(`${pathname}?tab=${key}`);
              }}
              className={`rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none ${
                current
                  ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {t(`tab.${key}`)}
            </button>
          );
        })}
      </nav>

      <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {counterparties.length > 0 && (
          <Field id="orders-counterparty" label={t(`${side}.counterparty`)}>
            <SelectInput
              id="orders-counterparty"
              value={counterpartyId}
              onChange={(event) => {
                setCounterpartyId(event.target.value);
              }}
            >
              <option value="">{t('filter.any')}</option>
              {counterparties.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
        {branches.length > 1 && (
          <Field id="orders-branch" label={t('filter.branch')}>
            <SelectInput
              id="orders-branch"
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
              }}
            >
              <option value="">{t('filter.any')}</option>
              {branches.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
        <Field id="orders-from" label={t('filter.from')}>
          <TextInput
            id="orders-from"
            type="date"
            value={fromDay}
            onChange={(event) => {
              setFromDay(event.target.value);
            }}
          />
        </Field>
        <Field
          id="orders-to"
          label={t('filter.to')}
          error={rangeInvalid ? t('filter.range_invalid') : undefined}
        >
          <TextInput
            id="orders-to"
            type="date"
            value={toDay}
            invalid={rangeInvalid}
            aria-describedby={rangeInvalid ? 'orders-to-error' : undefined}
            onChange={(event) => {
              setToDay(event.target.value);
            }}
          />
        </Field>
        {side === 'buyer' && (
          <label className="flex items-center gap-3 self-end rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-all duration-200 hover:border-slate-300">
            <input
              type="checkbox"
              checked={mine}
              onChange={(event) => {
                setMine(event.target.checked);
              }}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500/40"
            />
            {t('filter.mine')}
          </label>
        )}
      </Card>

      {orders.isError ? (
        <LoadFailed
          onRetry={() => {
            void orders.refetch();
          }}
        />
      ) : orders.data === undefined && !rangeInvalid ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-900">
            {filtered ? t('empty.filtered_title') : t(`empty.${tab}`)}
          </p>
          <p className="max-w-md text-sm text-slate-500">{t(`${side}.empty_hint`)}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <ul
            data-testid="orders-list"
            className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 shadow-sm backdrop-blur"
          >
            {rows.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                side={side}
                href={`/${locale}/${side}/orders/${order.id}`}
                at={formatAt(order.submittedAt)}
              />
            ))}
          </ul>
          {orders.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={orders.isFetchingNextPage}
                onClick={() => {
                  void orders.fetchNextPage();
                }}
              >
                {orders.isFetchingNextPage ? t('loading') : t('load_more')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OrderRow({
  order,
  side,
  href,
  at,
}: {
  order: OrderSummary;
  side: OrderSide;
  href: string;
  at: string;
}) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const counterparty = side === 'seller' ? order.buyerName : order.sellerName;
  return (
    <li data-testid="orders-row">
      <Link
        href={href}
        className="flex flex-col gap-3 px-5 py-4 transition-colors duration-200 hover:bg-indigo-50/40 focus-visible:bg-indigo-50/60 focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-slate-900 tabular-nums">
              {t('number', { number: order.number })}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="truncate text-sm text-slate-700">
            {counterparty ?? <span className="text-slate-400 italic">{t('closed_business')}</span>}
            <span className="text-slate-400"> · </span>
            <span className="text-slate-500">{order.branchName}</span>
          </p>
        </div>
        <div className="flex items-baseline justify-between gap-6 sm:block sm:text-right">
          <p className="text-base font-semibold text-slate-900 tabular-nums">
            {formatMoney(
              { amount: order.total, currency: order.currency },
              locale,
              browseCurrency(order.currency),
            )}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {at} · {t('item_count', { count: order.itemCount })}
          </p>
        </div>
      </Link>
    </li>
  );
}

function ListSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white"
    >
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center justify-between gap-6 px-6 py-5">
          <div className="flex-1 space-y-2">
            <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-64 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="h-5 w-24 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
