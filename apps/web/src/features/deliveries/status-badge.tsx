'use client';
// Teslimat durum rozeti (F5.1b): sipariş rozetiyle aynı görünüm dili; renk `deliveryStatusTone`.
import { deliveryStatusTone } from '@b2b/shared';
import { useTranslations } from 'next-intl';
import { TONES } from '../orders/status-badge';

export function DeliveryStatusBadge({ status }: { status: string }) {
  const t = useTranslations('deliveries');
  return (
    <span
      data-testid="delivery-status"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[deliveryStatusTone(status)]}`}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {t(`status.${status}`)}
    </span>
  );
}
