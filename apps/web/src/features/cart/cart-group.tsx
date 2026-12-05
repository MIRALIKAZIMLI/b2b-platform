'use client';
// F4.1b sepet grubu (US-040 AC2–AC4): bir toptancının satırları, ara toplam, KDV, toplam; en az
// sipariş tutarı (S5 = A, KDV dahil) ve kredi limiti (S4 = A, yalnız uyarı) uyarıları. Satır durumları
// openapi `CartLine.status`: alınamaz / fiyat yok / stokta yok satırı yalnız azaltılır veya silinir.
// Değişen fiyat (AC4) eski fiyat üstü çizili + rozet; kademe (US-037 AC1), stok uyarısı (S2 = A) ve
// yuvarlama (AC3, yalnız son yazılan satırda) satırın altında.
import { browseCurrency, formatMoney, type MoneyView } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { errorCodeOf } from '../../lib/error-code';
import type { CartGroup, CartLine } from './api';
import { QtyStepper } from './qty-stepper';

function useMoney() {
  const locale = useLocale();
  return (value: MoneyView | null) =>
    value === null ? '—' : formatMoney(value, locale, browseCurrency(value.currency));
}

function Pill({
  tone,
  children,
}: {
  tone: 'amber' | 'emerald' | 'slate' | 'indigo' | 'rose';
  children: ReactNode;
}) {
  const tones = {
    amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    slate: 'bg-slate-100 text-slate-600 ring-slate-500/20',
    indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
    rose: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export interface CartLineActions {
  readonly editable: boolean;
  /** İstek süren satırın ambalajı. */
  readonly pendingPackagingId: string | null;
  /** Son başarısız isteğin satırı ve hatası. */
  readonly lineError: { readonly packagingId: string; readonly error: unknown } | null;
  readonly onChange: (packagingId: string, qty: string) => void;
}

function CartLineRow({
  line,
  unitLabel,
  actions,
}: {
  line: CartLine;
  unitLabel: string;
  actions: CartLineActions;
}) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const money = useMoney();
  const pending = actions.pendingPackagingId === line.packagingId;
  const error =
    actions.lineError?.packagingId === line.packagingId ? actions.lineError.error : null;
  const muted = line.status === 'unavailable';
  const rule =
    line.minOrderQty !== null && line.orderMultiple !== null
      ? { minOrderQty: line.minOrderQty, orderMultiple: line.orderMultiple }
      : { minOrderQty: '0', orderMultiple: '1' };

  return (
    <li
      data-testid="cart-line"
      data-status={line.status}
      className={`grid gap-4 px-5 py-4 transition-colors duration-200 hover:bg-slate-50/60 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${
        muted ? 'opacity-70' : ''
      }`}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-slate-900">{line.name}</p>
          {line.status === 'unavailable' && <Pill tone="slate">{t('status.unavailable')}</Pill>}
          {line.status === 'no_price' && <Pill tone="amber">{t('status.no_price')}</Pill>}
          {line.status === 'blocked_by_stock' && (
            <Pill tone="amber">{t('status.blocked_by_stock')}</Pill>
          )}
          {line.priceChanged && <Pill tone="indigo">{t('price_changed')}</Pill>}
          {line.tierApplied && <Pill tone="emerald">{t('tier_applied')}</Pill>}
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          {line.sku !== null && (
            <span className="font-mono text-[11px] text-slate-400">{line.sku}</span>
          )}
          {line.price.finalUnitPrice !== null && line.status !== 'unavailable' && (
            <span className="tabular-nums" data-testid="cart-unit-price">
              {money(line.price.finalUnitPrice)}
              {unitLabel !== '' && <span className="text-slate-400"> / {unitLabel}</span>}
              {line.priceChanged && line.previousUnitPrice !== null && (
                <span className="ml-1.5 text-slate-400 line-through">
                  {money(line.previousUnitPrice)}
                </span>
              )}
            </span>
          )}
          <span>{t('added_by', { name: line.addedBy.name })}</span>
        </p>
        {line.stockWarning !== null && (
          <p className="text-xs text-amber-700" data-testid="cart-stock-warning">
            {t('stock_warning', { qty: line.stockWarning.availableQty, unit: unitLabel })}
          </p>
        )}
        {line.qtyRounded && line.requestedQty !== null && (
          <p className="text-xs text-indigo-700" data-testid="cart-rounded">
            {t('rounded', { requested: line.requestedQty, qty: line.qty, unit: unitLabel })}
          </p>
        )}
        {error !== null && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {tErrors(errorCodeOf(error))}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        {actions.editable && (
          <QtyStepper
            id={`cart-qty-${line.packagingId}`}
            qty={line.qty}
            rule={rule}
            unitLabel={unitLabel}
            disabled={pending}
            canIncrease={line.status === 'ok'}
            onChange={(qty) => {
              actions.onChange(line.packagingId, qty);
            }}
          />
        )}
        {!actions.editable && (
          <span className="text-sm text-slate-600 tabular-nums">
            {line.qty} {unitLabel}
          </span>
        )}
        <p
          className="w-28 text-right text-sm font-semibold text-slate-900 tabular-nums"
          data-testid="cart-line-total"
        >
          {money(line.lineTotal)}
        </p>
        {actions.editable && (
          <button
            type="button"
            disabled={pending}
            aria-label={t('remove', { name: line.name })}
            title={t('remove', { name: line.name })}
            onClick={() => {
              actions.onChange(line.packagingId, '0');
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-all duration-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-500/40 focus-visible:outline-none active:scale-95 disabled:opacity-40"
          >
            <svg
              viewBox="0 0 20 20"
              aria-hidden
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
            >
              <path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6" />
            </svg>
          </button>
        )}
      </div>
    </li>
  );
}

function TotalRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? 'text-sm font-semibold text-slate-900' : 'text-sm text-slate-500'}>
        {label}
      </dt>
      <dd
        className={`tabular-nums ${strong ? 'text-lg font-semibold tracking-tight text-slate-900' : 'text-sm text-slate-700'}`}
      >
        {value}
      </dd>
    </div>
  );
}

function Notice({
  tone,
  testId,
  children,
}: {
  tone: 'amber' | 'slate';
  testId: string;
  children: ReactNode;
}) {
  return (
    <p
      data-testid={testId}
      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
        tone === 'amber'
          ? 'border-amber-200 bg-amber-50 text-amber-800'
          : 'border-slate-200 bg-slate-50 text-slate-600'
      }`}
    >
      <svg
        viewBox="0 0 20 20"
        aria-hidden
        className="mt-px h-4 w-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      >
        <circle cx="10" cy="10" r="7.5" />
        <path d="M10 6.5v4M10 13.5h.01" strokeLinecap="round" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

export function CartGroupCard({
  group,
  unitText,
  actions,
}: {
  group: CartGroup;
  /** Birim kodu → kullanıcının dilinde kısa ad. */
  unitText: (code: string) => string;
  actions: CartLineActions;
}) {
  const t = useTranslations('cart');
  const money = useMoney();
  return (
    <section
      data-testid="cart-group"
      data-seller-id={group.sellerId}
      aria-label={group.sellerName}
      className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-shadow duration-200 hover:shadow-md"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-sm"
          >
            {group.sellerName.slice(0, 1).toUpperCase()}
          </span>
          <h2 className="truncate text-sm font-semibold text-slate-900">{group.sellerName}</h2>
        </div>
        <span className="text-xs text-slate-500">
          {t('line_count', { count: group.items.length })}
        </span>
      </header>
      <ul className="divide-y divide-slate-100">
        {group.items.map((line) => (
          <CartLineRow
            key={line.packagingId}
            line={line}
            unitLabel={line.salesUnit === null ? '' : unitText(line.salesUnit)}
            actions={actions}
          />
        ))}
      </ul>
      <footer className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
        {!group.connectionActive && (
          <Notice tone="slate" testId="cart-connection-inactive">
            {t('connection_inactive')}
          </Notice>
        )}
        {group.belowMinimum && (
          <Notice tone="amber" testId="cart-below-minimum">
            {t('below_minimum', { amount: money(group.minOrderAmount) })}
          </Notice>
        )}
        {group.creditLimitWarning && (
          <Notice tone="amber" testId="cart-credit-limit">
            {t('credit_limit_warning', { amount: money(group.creditLimit) })}
          </Notice>
        )}
        <dl className="ml-auto max-w-xs space-y-1.5" data-testid="cart-group-totals">
          <TotalRow label={t('subtotal')} value={money(group.subtotal)} />
          <TotalRow label={t('vat')} value={money(group.vatTotal)} />
          <TotalRow label={t('total')} value={money(group.total)} strong />
        </dl>
      </footer>
    </section>
  );
}
