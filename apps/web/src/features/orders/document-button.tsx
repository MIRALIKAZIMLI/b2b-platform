'use client';
// Sipariş belgesi düğmesi (F4.7, US-044 AC1, AC6; K1 = A). Yalnız `documents.generate` izni olan ve
// sipariş onaylı/sonraki durumdaysa görünür (yetki sunucuda). Tıklayınca belge istenir; üretiliyorsa
// "Hazırlanır…" ile yoklanır, hazır olunca süreli bağlantı yeni sekmede açılır. Hata tek satır.
// UX: ikincil düğme, eylem düğmelerinin solunda; sayfa kapanınca yoklama durur.
import { runDocumentRequest } from '@b2b/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { sameOriginUrl } from '../imports/wizard-state';
import { Button } from '../ui/primitives';
import { fetchDocument, requestOrderDocument } from './api';

export function OrderDocumentButton({
  businessId,
  orderId,
}: {
  businessId: string | undefined;
  orderId: string;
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

  const open = async () => {
    setBusy(true);
    setError(null);
    // Açılır pencere engellenmesin: sekme tıklamada açılır, bağlantı hazır olunca yönlendirilir.
    const tab = window.open('', '_blank');
    const outcome = await runDocumentRequest({
      request: () => requestOrderDocument(businessId, orderId),
      poll: (id) => fetchDocument(businessId, id),
      sleep: (ms) =>
        new Promise((resolve) => {
          window.setTimeout(resolve, ms);
        }),
      now: () => performance.now(),
      aborted: () => closed.current,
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
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        variant="secondary"
        disabled={busy}
        data-testid="order-document"
        onClick={() => {
          void open();
        }}
      >
        {busy ? t('orders.document.preparing') : t('orders.document.button')}
      </Button>
      {error !== null && (
        <p role="alert" className="text-xs text-rose-600">
          {t(error)}
        </p>
      )}
    </div>
  );
}
