'use client';
// Perakendeci ürün kartı (F3.12b, US-032 AC1; S1 = A en küçük satış birimi; V7 fiyatsız ürün).
// Görsel → toptancı → ad → marka ve özellikler → fiyat (indirimde eski fiyat üstü çizili) + stok.
import { browseCurrency, browsePriceDisplay, formatMoney, type MoneyView } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { BrowseProduct } from './api';

function attributeText(attributes: BrowseProduct['attributes']): string {
  return Object.values(attributes)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .map(String)
    .join(' · ');
}

function StockLabel({ stock, unit }: { stock: BrowseProduct['stock']; unit: string }) {
  const t = useTranslations('browse.stock');
  if (stock.state === 'untracked') return null;
  const tone = {
    in_stock: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    low: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    out_of_stock: 'bg-slate-100 text-slate-500 ring-slate-500/20',
  }[stock.state];
  return (
    <span
      data-testid="browse-stock"
      data-state={stock.state}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}
    >
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${
          stock.state === 'in_stock'
            ? 'bg-emerald-500'
            : stock.state === 'low'
              ? 'bg-amber-500'
              : 'bg-slate-400'
        }`}
      />
      {stock.state === 'low'
        ? t('low', { qty: stock.lowQty ?? '', unit })
        : t(stock.state === 'in_stock' ? 'in_stock' : 'out_of_stock')}
    </span>
  );
}

export function BrowseProductCard({
  item,
  unitLabel,
}: {
  item: BrowseProduct;
  /** Satış biriminin kısa adı (kullanıcının dilinde). */
  unitLabel: string;
}) {
  const t = useTranslations('browse');
  const locale = useLocale();
  const price = browsePriceDisplay(item.price);
  const money = (value: MoneyView) => formatMoney(value, locale, browseCurrency(value.currency));
  const attributes = attributeText(item.attributes);
  const meta = [item.brand, attributes].filter((part) => part !== null && part !== '').join(' · ');
  const minOrder = item.minOrderQty !== '1' ? item.minOrderQty : null;

  return (
    <li
      data-testid="browse-card"
      data-variant-id={item.variantId}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-900/5"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-slate-50 to-slate-100">
        {item.imageUrl === null ? (
          <div className="flex h-full w-full items-center justify-center" aria-hidden>
            <svg
              viewBox="0 0 24 24"
              className="h-10 w-10 text-slate-300"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z" />
              <path d="M3 7.5 12 12l9-4.5M12 12v9" />
            </svg>
          </div>
        ) : (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        <span className="absolute top-3 left-3 max-w-[80%] truncate rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-900/5 backdrop-blur">
          {item.sellerName}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <h3 className="line-clamp-2 text-sm leading-snug font-semibold text-slate-900">
            {item.name}
          </h3>
          {meta !== '' && <p className="truncate text-xs text-slate-500">{meta}</p>}
          <p className="font-mono text-[11px] text-slate-400">{item.sku}</p>
        </div>
        <div className="mt-auto space-y-2 border-t border-slate-100 pt-3">
          <div className="min-w-0" data-testid="browse-price">
            {price.kind === 'none' ? (
              <p className="text-sm font-medium text-slate-400">{t('price.none')}</p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-lg font-semibold tracking-tight whitespace-nowrap text-slate-900 tabular-nums">
                  {money(price.final)}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    /&nbsp;{unitLabel}
                  </span>
                </span>
                {price.original !== null && (
                  <span className="text-xs whitespace-nowrap text-slate-400 line-through tabular-nums">
                    {money(price.original)}
                  </span>
                )}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              {price.kind === 'price' && price.vatIncluded !== null
                ? t(price.vatIncluded ? 'price.vat_included' : 'price.vat_excluded')
                : ''}
              {minOrder !== null && (
                <span className="ml-2">{t('min_order', { qty: minOrder, unit: unitLabel })}</span>
              )}
            </span>
            <StockLabel stock={item.stock} unit={unitLabel} />
          </div>
        </div>
      </div>
    </li>
  );
}
