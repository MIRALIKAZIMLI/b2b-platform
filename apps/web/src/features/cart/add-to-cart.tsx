'use client';
// F4.1b ürün kartındaki "Səbətə at" (US-040 AC1, AC3). Sepette yoksa tek düğme (en az sipariş
// miktarını ekler); sepetteyse miktar seçici. Fiyatı olmayan (S1 = B, V7) ve stokta olmayan ürün
// eklenemez: düğme kapalı, nedeni altında. Sunucu hatası kartın altında, çeviri `errors.<KOD>`.
import { stepCartQty } from '@b2b/shared';
import { useTranslations } from 'next-intl';
import { errorCodeOf } from '../../lib/error-code';
import type { BrowseProduct } from '../browse/api';
import { QtyStepper } from './qty-stepper';

export function AddToCart({
  item,
  unitLabel,
  qtyInCart,
  pending,
  error,
  onChange,
}: {
  item: BrowseProduct;
  unitLabel: string;
  /** Sepetteki miktar; yoksa null. */
  qtyInCart: string | null;
  pending: boolean;
  /** Bu kartın son isteğinin hatası. */
  error: unknown;
  onChange: (qty: string) => void;
}) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const rule = { minOrderQty: item.minOrderQty, orderMultiple: item.orderMultiple };
  const noPrice = item.price.finalUnitPrice === null;
  const outOfStock = item.stock.state === 'out_of_stock';
  const blockedReason = noPrice ? t('add.no_price') : outOfStock ? t('add.out_of_stock') : null;

  return (
    <div className="space-y-1.5" data-testid="add-to-cart">
      {qtyInCart === null ? (
        <button
          type="button"
          disabled={pending || blockedReason !== null}
          onClick={() => {
            onChange(stepCartQty('0', rule, 1));
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-slate-800 hover:shadow-md focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
        >
          <svg
            viewBox="0 0 20 20"
            aria-hidden
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
          >
            <path d="M3 4h2l1.6 8.2a1.5 1.5 0 0 0 1.5 1.3h6.3a1.5 1.5 0 0 0 1.4-1.1L17 7H6" />
            <circle cx="8.5" cy="16.5" r="1" />
            <circle cx="14.5" cy="16.5" r="1" />
          </svg>
          {pending ? t('add.adding') : t('add.button')}
        </button>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-indigo-600">{t('add.in_cart')}</p>
          <QtyStepper
            id={`add-${item.packagingId}`}
            qty={qtyInCart}
            rule={rule}
            unitLabel={unitLabel}
            disabled={pending}
            canIncrease={blockedReason === null}
            fullWidth
            onChange={onChange}
          />
        </div>
      )}
      {blockedReason !== null && qtyInCart === null && (
        <p className="text-center text-[11px] text-slate-400">{blockedReason}</p>
      )}
      {error !== null && error !== undefined && (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {tErrors(errorCodeOf(error))}
        </p>
      )}
    </div>
  );
}
