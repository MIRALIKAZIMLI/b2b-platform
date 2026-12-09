'use client';
// Sepet gönderimi ve şube onayı (F4.2b; US-041 AC1–AC4, US-042 AC3–AC4, US-006 AC4; V6).
// UX kararları:
// - Gönderim paneli özetin altında (geniş ekranda yapışkan sütun): tek birincil düğme. Metin kurala
//   göre "Sifarişi göndər" ya da "Təsdiqə göndər" (K1 = A: onaylayıcı doğrudan gönderir). Sipariş
//   olmayacak gruplar (en az tutar altı, bağlantı yok) düğmenin üstünde tek satır uyarı.
// - Onay bekleyen sepet: üstte indigo şerit (kim, ne zaman). Onaylayıcıya panelde "Təsdiqlə və
//   göndər" ve "Geri göndər" (not zorunlu pencere); çalışana yalnız bilgi.
// - Geri gönderilen sepet: üstte amber şeritte not.
// - Sonuç: sepetin üstünde zümrüt kart (oluşan siparişler; gönderilemeyen gruplar ve sepette kalan
//   satırlar nedenleriyle; fiyatı değişenler). Hiç sipariş yoksa nötr kart.
// - Hata panelde; VÖEN / şube adresi eksikse çözüm ekranına bağlantı (Müfettiş #109 notu).
import {
  type CartResultView,
  type CartSubmitMode,
  cartHeldGroupCount,
  cartReturnNoteValid,
  cartSubmitFix,
  CART_RETURN_NOTE_MAX,
  browseCurrency,
  formatMoney,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useId, useState } from 'react';
import { errorCodeOf } from '../../lib/error-code';
import { Dialog } from '../ui/dialog';
import { Button, Field, TextArea } from '../ui/primitives';
import type { Cart } from './api';

const linkClass =
  'inline-flex items-center gap-1 font-semibold text-indigo-700 underline-offset-2 transition-colors duration-200 hover:text-indigo-900 hover:underline';

/** Hata satırı; VÖEN / adres eksikse düzeltme ekranına bağlantı. */
export function SubmitError({ error }: { error: unknown }) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const code = errorCodeOf(error);
  const fix = cartSubmitFix(code);
  return (
    <div
      role="alert"
      data-testid="cart-submit-error"
      className="space-y-1.5 rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-800 ring-1 ring-rose-600/20 ring-inset"
    >
      <p>{tErrors(code)}</p>
      {fix !== null && (
        <Link
          href={`/${locale}/buyer/${fix === 'business_profile' ? 'profile' : 'branches'}`}
          className={linkClass}
        >
          {t(`submit.fix.${fix}`)} →
        </Link>
      )}
    </div>
  );
}

export interface SubmitPanelProps {
  readonly cart: Cart;
  readonly mode: CartSubmitMode;
  readonly busy: boolean;
  readonly error: unknown;
  readonly onSubmit: () => void;
  readonly onApprove: () => void;
  readonly onReturn: () => void;
}

export function SubmitPanel({
  cart,
  mode,
  busy,
  error,
  onSubmit,
  onApprove,
  onReturn,
}: SubmitPanelProps) {
  const t = useTranslations('cart');
  if (mode === 'none' || mode === 'waiting') return null;
  const held = cartHeldGroupCount(cart.groups);
  return (
    <div
      data-testid="cart-submit-panel"
      className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      <p className="text-xs leading-relaxed text-slate-500">
        {mode === 'request_approval'
          ? t('submit.hint_approval')
          : mode === 'approve'
            ? t('approval.hint')
            : t('submit.hint_send')}
      </p>
      {held > 0 && (
        <p
          data-testid="cart-submit-held"
          className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-600/20 ring-inset"
        >
          {t('submit.held', { count: held })}
        </p>
      )}
      {error !== null && error !== undefined && <SubmitError error={error} />}
      {mode === 'approve' ? (
        <div className="flex flex-col gap-2">
          <Button onClick={onApprove} disabled={busy} className="w-full">
            {busy ? t('submit.sending') : t('approval.approve')}
          </Button>
          <Button variant="secondary" onClick={onReturn} disabled={busy} className="w-full">
            {t('approval.return')}
          </Button>
        </div>
      ) : (
        <Button onClick={onSubmit} disabled={busy} className="w-full">
          {busy
            ? t('submit.sending')
            : mode === 'request_approval'
              ? t('submit.request_approval')
              : t('submit.send')}
        </Button>
      )}
    </div>
  );
}

/** Onay bekleyen sepetin şeridi (US-041 AC1): gönderen ve zaman; kime ne yapabileceği. */
export function PendingBanner({
  cart,
  approver,
  formatAt,
}: {
  cart: Cart;
  approver: boolean;
  formatAt: (iso: string) => string;
}) {
  const t = useTranslations('cart');
  const by = cart.submittedBy;
  const at = cart.submittedAt;
  const text =
    by === null || at === null
      ? t('pending_approval')
      : t(approver ? 'approval.review' : 'approval.waiting', { name: by.name, at: formatAt(at) });
  return (
    <p
      role="status"
      data-testid="cart-pending-approval"
      className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
    >
      {text}
    </p>
  );
}

/** Geri gönderilen sepet (US-041 AC3): şube admininin notu. */
export function ReturnedBanner({ note }: { note: string }) {
  const t = useTranslations('cart');
  return (
    <div
      role="status"
      data-testid="cart-returned"
      className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <p className="font-semibold">{t('returned.title')}</p>
      <p className="break-words whitespace-pre-line">{note}</p>
    </div>
  );
}

/** Notla geri gönderme penceresi (US-041 AC3); not boşken düğme kapalı. */
export function ReturnDialog({
  busy,
  error,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const t = useTranslations('cart');
  const id = useId();
  const [note, setNote] = useState('');
  const valid = cartReturnNoteValid(note);
  return (
    <Dialog labelledBy={`${id}-title`} describedBy={`${id}-body`} onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-1.5">
          <h2 id={`${id}-title`} className="text-lg font-semibold text-slate-900">
            {t('approval.return_title')}
          </h2>
          <p id={`${id}-body`} className="text-sm text-slate-500">
            {t('approval.return_body')}
          </p>
        </div>
        <Field id={`${id}-note`} label={t('approval.note_label')}>
          <TextArea
            id={`${id}-note`}
            data-autofocus
            rows={4}
            maxLength={CART_RETURN_NOTE_MAX}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </Field>
        {error !== null && error !== undefined && <SubmitError error={error} />}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('approval.cancel')}
          </Button>
          <Button
            onClick={() => {
              onConfirm(note);
            }}
            disabled={busy || !valid}
          >
            {t('approval.return')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Gönderim / onay sonucu (V6; US-042 AC3–AC4). */
export function ResultCard({ result, onClose }: { result: CartResultView; onClose: () => void }) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const created = result.orders.length > 0;
  return (
    <section
      data-testid="cart-result"
      aria-labelledby="cart-result-title"
      className={`space-y-4 rounded-2xl border p-5 shadow-sm sm:p-6 ${
        created ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200/80 bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="cart-result-title" className="text-base font-semibold text-slate-900">
            {created ? t('result.title') : t('result.none_title')}
          </h2>
          {!created && <p className="text-sm text-slate-500">{t('result.none_body')}</p>}
        </div>
        <Button variant="secondary" onClick={onClose} className="shrink-0 px-3 py-1.5 text-xs">
          {t('result.close')}
        </Button>
      </div>
      {created && (
        <ul className="divide-y divide-emerald-100 overflow-hidden rounded-xl bg-white ring-1 ring-emerald-100">
          {result.orders.map((order) => (
            <li
              key={order.id}
              data-testid="cart-result-order"
              className="flex items-baseline justify-between gap-3 px-4 py-3"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {order.sellerName}
                </span>
                <Link
                  href={`/${locale}/buyer/orders/${order.id}`}
                  className="text-xs font-medium text-indigo-600 tabular-nums transition-colors duration-200 hover:text-indigo-800 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
                >
                  {t('result.order', { number: order.number })}
                </Link>
              </span>
              <span className="text-sm font-semibold whitespace-nowrap text-slate-900 tabular-nums">
                {formatMoney(order.total, locale, browseCurrency(order.total.currency))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {result.skippedGroups.length > 0 && (
        <ResultList title={t('result.skipped_groups')} testId="cart-result-skipped-group">
          {result.skippedGroups.map((group) => (
            <li key={group.sellerName + group.reason} data-testid="cart-result-skipped-group">
              <span className="font-medium text-slate-800">{group.sellerName}</span>
              {' — '}
              {tErrors(group.reason)}
            </li>
          ))}
        </ResultList>
      )}
      {result.skippedItems.length > 0 && (
        <ResultList title={t('result.skipped_items')} testId="cart-result-skipped-item">
          {result.skippedItems.map((item) => (
            <li key={item.sellerName + item.name}>
              <span className="font-medium text-slate-800">{item.name}</span>
              {' — '}
              {t(`status.${item.status}`)}
            </li>
          ))}
        </ResultList>
      )}
      {result.priceChanged.length > 0 && (
        <ResultList title={t('result.price_changed')} testId="cart-result-price-changed">
          {result.priceChanged.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ResultList>
      )}
    </section>
  );
}

function ResultList({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5" data-testid={`${testId}s`}>
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{children}</ul>
    </div>
  );
}
