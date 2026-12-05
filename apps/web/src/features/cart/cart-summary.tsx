'use client';
// F4.1b sepet özeti: toptancı başına ödenecek toplam (her toptancı ayrı sipariş olur, ADR-0015) ve
// uyarılı grup sayısı. Para birimleri karışabileceği için toptancılar toplanmaz.
import { browseCurrency, formatMoney } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { Cart } from './api';

export function CartSummary({ cart, lineCount }: { cart: Cart; lineCount: number }) {
  const t = useTranslations('cart');
  const locale = useLocale();
  const warnings = cart.groups.filter(
    (group) => group.belowMinimum || group.creditLimitWarning || !group.connectionActive,
  ).length;
  return (
    <div
      data-testid="cart-summary"
      className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-slate-900">{t('summary.title')}</h2>
        <p className="text-xs text-slate-500">
          {t('summary.counts', { sellers: cart.groups.length, lines: lineCount })}
        </p>
      </div>
      <ul className="space-y-2.5 border-t border-slate-100 pt-4">
        {cart.groups.map((group) => (
          <li key={group.sellerId} className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm text-slate-600">{group.sellerName}</span>
            <span className="text-sm font-semibold whitespace-nowrap text-slate-900 tabular-nums">
              {group.total === null
                ? '—'
                : formatMoney(group.total, locale, browseCurrency(group.total.currency))}
            </span>
          </li>
        ))}
      </ul>
      {warnings > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-600/20 ring-inset">
          {t('summary.warnings', { count: warnings })}
        </p>
      )}
      <p className="text-xs leading-relaxed text-slate-400">{t('summary.note')}</p>
    </div>
  );
}
