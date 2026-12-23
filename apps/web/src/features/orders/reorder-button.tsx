'use client';
// Tekrar sipariş düğmesi (F4.8, US-045 AC1). Yalnız perakendecide ve `cart.edit` izniyle görünür
// (`reorderVisible`; kapsam sunucuda). Tıklayınca siparişin kalemleri şubesinin sepetine yazılır;
// sonuç penceresi eklenen sayısını, yuvarlanan miktarları ve eklenemeyenleri gerekçesiyle gösterir,
// "Səbətə keç" şubenin sepetine götürür. Hata tek satır (ör. onay bekleyen sepet).
// UX: ikincil düğme, belge düğmesinin yanında; pencere kapanınca odak düğmeye döner.
import { reorderSummary } from '@b2b/shared';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { Dialog } from '../ui/dialog';
import { Button } from '../ui/primitives';
import { type ReorderResult, useReorder } from './api';

export function ReorderButton({
  businessId,
  orderId,
}: {
  businessId: string | undefined;
  orderId: string;
}) {
  const t = useTranslations('orders.reorder');
  const tErrors = useTranslations('errors');
  const reorder = useReorder(businessId, orderId);
  const [result, setResult] = useState<ReorderResult | null>(null);

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        variant="secondary"
        disabled={reorder.isPending}
        data-testid="order-reorder"
        onClick={() => {
          reorder.mutate(undefined, { onSuccess: setResult });
        }}
      >
        {reorder.isPending ? t('busy') : t('button')}
      </Button>
      {reorder.error !== null && (
        <p role="alert" className="text-xs text-rose-600">
          {tErrors(reorder.error instanceof ApiError ? reorder.error.code : 'INTERNAL_ERROR')}
        </p>
      )}
      {result !== null && (
        <ReorderDialog
          result={result}
          onClose={() => {
            setResult(null);
          }}
        />
      )}
    </div>
  );
}

function ReorderDialog({ result, onClose }: { result: ReorderResult; onClose: () => void }) {
  const t = useTranslations('orders.reorder');
  const tRoot = useTranslations();
  const locale = useLocale();
  const summary = reorderSummary(result);
  return (
    <Dialog labelledBy="order-reorder-title" describedBy="order-reorder-body" onClose={onClose}>
      <div className="space-y-5" data-testid="order-reorder-dialog">
        <div className="space-y-1">
          <h2 id="order-reorder-title" className="text-lg font-semibold text-slate-900">
            {t('title')}
          </h2>
          <p id="order-reorder-body" className="text-sm text-slate-600">
            {summary.addedCount > 0 ? t('added', { count: summary.addedCount }) : t('none_added')}
          </p>
          {summary.roundedCount > 0 && (
            <p className="text-sm text-slate-500">
              {t('rounded', { count: summary.roundedCount })}
            </p>
          )}
        </div>
        {summary.skipped.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              {t('skipped_title')}
            </p>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
              {summary.skipped.map((line, index) => (
                <li
                  key={`${line.name}-${String(index)}`}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
                >
                  <span className="truncate text-slate-800">{line.name}</span>
                  <span className="shrink-0 text-xs text-amber-700">{tRoot(line.messageKey)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
          {summary.addedCount > 0 && (
            <Link
              data-autofocus
              href={`/${locale}/buyer/cart?branch=${result.branchId}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition-all duration-200 hover:shadow-lg hover:shadow-indigo-500/30 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
            >
              {t('go_to_cart')}
            </Link>
          )}
        </div>
      </div>
    </Dialog>
  );
}
