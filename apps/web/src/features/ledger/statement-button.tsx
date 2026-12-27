'use client';
// "Ekstre" düğmesi (F5.8, US-052 AC1; Mimar E6). Cari detayında seçili tarih aralığıyla ekstre PDF'i
// istenir; görünürlük `documents.generate` + `ledger.view` (`statementButtonState`, yetki sunucuda).
// "Tümü" seçiliyken (aralık yok) pasif ve kısa ipucu. Akış sipariş belgesi düğmesiyle aynı
// (`runDocumentRequest`): üretiliyorsa "Hazırlanır…" ile yoklanır, hazır olunca süreli bağlantı yeni
// sekmede açılır; hata tek satır. UX: ikincil düğme, tarih alanlarının yanında.
import { runDocumentRequest, statementButtonState, statementErrorKey } from '@b2b/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { sameOriginUrl } from '../imports/wizard-state';
import { fetchDocument } from '../orders/api';
import { Button } from '../ui/primitives';
import { requestStatement } from './api';

export function StatementButton({
  businessId,
  counterpartyId,
  permissions,
  range,
}: {
  businessId: string | undefined;
  counterpartyId: string;
  permissions: readonly { readonly code: string }[];
  range: { readonly from: string; readonly to: string };
}) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  const state = statementButtonState(permissions, range);
  if (state === 'hidden') return null;

  const open = async () => {
    setBusy(true);
    setError(null);
    // Açılır pencere engellenmesin: sekme tıklamada açılır, bağlantı hazır olunca yönlendirilir.
    const tab = window.open('', '_blank');
    const outcome = await runDocumentRequest({
      request: () =>
        requestStatement(businessId, { counterpartyId, from: range.from, to: range.to }),
      poll: (id) => fetchDocument(businessId, id),
      sleep: (ms) =>
        new Promise((resolve) => {
          window.setTimeout(resolve, ms);
        }),
      now: () => performance.now(),
      aborted: () => closed.current,
      errorKey: statementErrorKey,
    });
    if (outcome.kind === 'ready') {
      const url = sameOriginUrl(outcome.url, window.location.origin);
      if (tab === null) window.location.assign(url);
      else tab.location.href = url;
    } else {
      tab?.close();
    }
    if (closed.current) return;
    setBusy(false);
    if (outcome.kind === 'error') setError(outcome.messageKey);
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        disabled={busy || state === 'needs_range'}
        data-testid="ledger-statement"
        onClick={() => {
          void open();
        }}
      >
        {busy ? t('ledger.statement.preparing') : t('ledger.statement.button')}
      </Button>
      {state === 'needs_range' && (
        <p className="text-xs text-slate-500">{t('ledger.statement.needs_range')}</p>
      )}
      {error !== null && (
        <p role="alert" className="text-xs text-rose-600">
          {t(error)}
        </p>
      )}
    </div>
  );
}
