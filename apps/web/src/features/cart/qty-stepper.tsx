'use client';
// F4.1b miktar seçici (US-040 AC3): "−" / alan / "+". Adım sipariş katı; "−" en az miktarın altına
// inince satır silinir (0). Alana yazılan miktar Enter'da veya alandan çıkınca gönderilir; geçersiz
// metin gönderilmez (Enter alanı bırakır, gönderim tek yerden: blur), alan eski değere döner. Sunucu miktarı yine en yakın geçerli kata yuvarlar.
import { type CartQtyRule, parseCartQtyInput, stepCartQty } from '@b2b/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

export function QtyStepper({
  id,
  qty,
  rule,
  unitLabel,
  disabled,
  canIncrease = true,
  fullWidth = false,
  onChange,
}: {
  id: string;
  qty: string;
  rule: CartQtyRule;
  unitLabel: string;
  disabled: boolean;
  /** Fiyatsız / stoksuz / alınamaz satırda yalnız azaltma ve silme. */
  canIncrease?: boolean;
  /** Dar ürün kartında alanı doldurur (alan genişler). */
  fullWidth?: boolean;
  onChange: (qty: string) => void;
}) {
  const t = useTranslations('cart');
  const [text, setText] = useState(qty);
  useEffect(() => {
    setText(qty);
  }, [qty]);

  const commit = () => {
    const parsed = parseCartQtyInput(text);
    if (parsed === null || parsed === qty) {
      setText(qty);
      return;
    }
    onChange(parsed);
  };
  const button =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-all duration-200 hover:bg-white hover:text-slate-900 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:shadow-none';

  return (
    <div
      data-testid="cart-qty"
      className={`${fullWidth ? 'flex w-full' : 'inline-flex'} items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-50 p-1`}
    >
      <button
        type="button"
        className={button}
        disabled={disabled}
        aria-label={t('qty.decrease')}
        onClick={() => {
          onChange(stepCartQty(qty, rule, -1));
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4" fill="none" stroke="currentColor">
          <path d="M5 10h10" strokeWidth={2} strokeLinecap="round" />
        </svg>
      </button>
      <label htmlFor={id} className="sr-only">
        {t('qty.label', { unit: unitLabel })}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        maxLength={15}
        disabled={disabled}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setText(qty);
        }}
        className={`${fullWidth ? 'min-w-0 flex-1' : 'w-16'} rounded-lg border border-transparent bg-transparent px-1 py-1.5 text-center text-sm font-semibold text-slate-900 tabular-nums transition-colors duration-200 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 focus:outline-none disabled:opacity-60`}
      />
      <button
        type="button"
        className={button}
        disabled={disabled || !canIncrease}
        aria-label={t('qty.increase')}
        onClick={() => {
          onChange(stepCartQty(qty, rule, 1));
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4" fill="none" stroke="currentColor">
          <path d="M5 10h10M10 5v10" strokeWidth={2} strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
