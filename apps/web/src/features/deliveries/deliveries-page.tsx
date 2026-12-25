'use client';
// Toptancı teslimat listesi (F5.1b; US-046). UX kararları:
// - Başlık + açıklama; süzgeç kartı: durum ve kargocu. Süzgeç değişince liste baştan.
// - Satır: sipariş no (detaya bağlantı) + durum rozeti, perakendeci · şube, sağda kargocu ve atama zamanı.
// - "Daha çox" yalnız `nextCursor` varsa. Boş / yükleniyor (iskelet) / hata (yeniden dene).
// - `delivery.view` yoksa no_access kartı (menüde de yok).
import { canViewDeliveries, DELIVERY_STATUSES, formatDateTime } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Button, Card, Field, PageHeader, SelectInput } from '../ui/primitives';
import { type Delivery, type DeliveryStatus, useCouriers, useDeliveries } from './api';
import { DeliveryStatusBadge } from './status-badge';

export function DeliveriesPage() {
  const t = useTranslations('deliveries');
  const locale = useLocale();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const allowed = canViewDeliveries(permissions);
  const canAssign = permissions.some((permission) => permission.code === 'delivery.assign');
  const [status, setStatus] = useState('');
  const [courier, setCourier] = useState('');
  const couriers = useCouriers(businessId, canAssign);
  const deliveries = useDeliveries(allowed ? businessId : undefined, {
    status: status === '' ? undefined : (status as DeliveryStatus),
    courierMembershipId: courier === '' ? undefined : courier,
  });
  const rows = (deliveries.data?.pages ?? []).flatMap((page) => page.items);
  const formatAt = (iso: string) =>
    formatDateTime(iso, locale, { user: shell.me?.timezone ?? null, country: DEFAULT_TIMEZONE });

  if (!allowed) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
        <PageHeader title={t('page.title')} />
        <Card className="max-w-xl p-8">
          <p role="alert" data-testid="deliveries-no-access" className="text-sm text-slate-600">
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
      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <Field id="delivery-filter-status" label={t('filter.status')}>
          <SelectInput
            id="delivery-filter-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
            }}
          >
            <option value="">{t('filter.all')}</option>
            {DELIVERY_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`status.${value}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
        {canAssign && (
          <Field id="delivery-filter-courier" label={t('filter.courier')}>
            <SelectInput
              id="delivery-filter-courier"
              value={courier}
              onChange={(event) => {
                setCourier(event.target.value);
              }}
            >
              <option value="">{t('filter.all')}</option>
              {(couriers.data ?? []).map((item) => (
                <option key={item.membershipId} value={item.membershipId}>
                  {item.fullName}
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
      </Card>

      {deliveries.isError ? (
        <LoadFailed
          onRetry={() => {
            void deliveries.refetch();
          }}
        />
      ) : deliveries.data === undefined ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-900">
            {status !== '' || courier !== '' ? t('empty.filtered') : t('empty.title')}
          </p>
          <p className="max-w-md text-sm text-slate-500">{t('empty.hint')}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <ul
            data-testid="deliveries-list"
            className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 shadow-sm backdrop-blur"
          >
            {rows.map((delivery) => (
              <DeliveryRow
                key={delivery.id}
                delivery={delivery}
                href={`/${locale}/seller/orders/${delivery.orderId}`}
                at={formatAt(delivery.assignedAt)}
              />
            ))}
          </ul>
          {deliveries.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={deliveries.isFetchingNextPage}
                onClick={() => {
                  void deliveries.fetchNextPage();
                }}
              >
                {deliveries.isFetchingNextPage ? t('loading') : t('load_more')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DeliveryRow({ delivery, href, at }: { delivery: Delivery; href: string; at: string }) {
  const t = useTranslations('deliveries');
  const tOrders = useTranslations('orders');
  return (
    <li data-testid="deliveries-row">
      <Link
        href={href}
        className="flex flex-col gap-3 px-5 py-4 transition-colors duration-200 hover:bg-indigo-50/40 focus-visible:bg-indigo-50/60 focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-slate-900 tabular-nums">
              {tOrders('number', { number: delivery.orderNumber })}
            </span>
            <DeliveryStatusBadge status={delivery.status} />
          </div>
          <p className="truncate text-sm text-slate-700">
            {delivery.buyerName ?? (
              <span className="text-slate-400 italic">{tOrders('closed_business')}</span>
            )}
            <span className="text-slate-400"> · </span>
            <span className="text-slate-500">{delivery.branchName}</span>
          </p>
        </div>
        <div className="flex items-baseline justify-between gap-6 sm:block sm:text-right">
          {delivery.provider === 'manual_carrier' ? (
            <p className="text-sm font-semibold text-slate-900" data-testid="deliveries-carrier">
              <span className="mr-2 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-violet-700 uppercase ring-1 ring-violet-200/70">
                {t('provider.manual_carrier')}
              </span>
              {delivery.carrierName}
            </p>
          ) : (
            <p className="text-sm font-semibold text-slate-900">
              {delivery.courierName ?? t('courier_none')}
            </p>
          )}
          <p className="text-xs text-slate-500 tabular-nums">{at}</p>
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
      {[0, 1, 2].map((row) => (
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
