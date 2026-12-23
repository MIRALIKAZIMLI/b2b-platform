// Sipariş belgesi düğmesi — mobil (F4.7, US-044 AC1, AC6; K1 = A; web `document-button.tsx`
// karşılığı). Yalnız `documents.generate` izni olan ve sipariş onaylı/sonraki durumdaysa görünür
// (`orderDocumentVisible`, yetki sunucuda). Dokununca belge istenir, üretiliyorsa "hazırlanır…" ile
// yoklanır, hazır olunca süreli bağlantı sistemin PDF görüntüleyicisinde açılır. Hata tek satır.
import { runDocumentRequest } from '@b2b/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { mobileApi } from '../../lib/session';
import { fetchDocument, requestOrderDocument } from './api';
import { ErrorLine, Secondary } from './order-ui';

export function OrderDocumentButton({
  businessId,
  orderId,
}: {
  readonly businessId: string | undefined;
  readonly orderId: string;
}) {
  const { t } = useTranslation();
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
    const outcome = await runDocumentRequest({
      request: () => requestOrderDocument(mobileApi().client, businessId ?? '', orderId),
      poll: (id) => fetchDocument(mobileApi().client, businessId ?? '', id),
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
      now: () => Date.now(),
      aborted: () => closed.current,
    });
    if (closed.current) return;
    setBusy(false);
    if (outcome.kind === 'ready') {
      await Linking.openURL(outcome.url).catch(() => {
        setError('orders.document.error.failed');
      });
    } else if (outcome.kind === 'error') {
      setError(outcome.messageKey);
    }
  };

  return (
    <View>
      <Secondary
        label={busy ? t('orders.document.preparing') : t('orders.document.button')}
        disabled={busy}
        onPress={() => {
          void open();
        }}
        testID="order-document"
      />
      {error !== null && <ErrorLine text={t(error)} />}
    </View>
  );
}
