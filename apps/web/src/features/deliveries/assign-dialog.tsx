'use client';
// "Kargocu ata" / "Kargocuyu değiştir" penceresi (F5.1b; US-046 AC1). UX kararları:
// - Kargocu seçici ad sırasıyla basit liste (telefon yok); boş listede "ekipte kargocu yok" + ekip bağlantısı.
// - `COURIER_NOT_ELIGIBLE` seçicinin altında; `INVALID_STATE_TRANSITION` pencerede yenile uyarısı + "Yenilə";
//   diğer hata genel satırda.
import { courierAssignErrorTarget } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { Dialog } from '../ui/dialog';
import { Button, Field, SelectInput } from '../ui/primitives';
import { useAssignCourier, useCouriers } from './api';

export function AssignCourierDialog({
  businessId,
  orderId,
  mode,
  onClose,
}: {
  businessId: string | undefined;
  orderId: string;
  mode: 'assign' | 'change';
  onClose: () => void;
}) {
  const t = useTranslations('deliveries');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const couriers = useCouriers(businessId, true);
  const assign = useAssignCourier(businessId, orderId);
  const [selected, setSelected] = useState('');
  const error = assign.error instanceof ApiError ? assign.error : null;
  const target = error === null ? null : courierAssignErrorTarget(error.code);
  const list = couriers.data ?? [];

  return (
    <Dialog labelledBy="assign-title" describedBy="assign-body" onClose={onClose}>
      <div className="space-y-5" data-testid="assign-courier-dialog">
        <div className="space-y-1">
          <h2 id="assign-title" className="text-lg font-semibold text-slate-900">
            {t(`assign.title_${mode}`)}
          </h2>
          <p id="assign-body" className="text-sm text-slate-500">
            {t('assign.body')}
          </p>
        </div>
        {couriers.isError ? (
          <p role="alert" className="text-sm text-rose-700">
            {t('assign.load_failed')}
          </p>
        ) : couriers.data === undefined ? (
          <div aria-hidden className="h-10 animate-pulse rounded-xl bg-slate-100" />
        ) : list.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center">
            <p className="text-sm font-medium text-slate-800">{t('assign.none')}</p>
            <Link
              href={`/${locale}/seller/team`}
              className="mt-1 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              {t('assign.none_link')}
            </Link>
          </div>
        ) : (
          <Field
            id="assign-courier"
            label={t('assign.courier')}
            error={target === 'field' && error !== null ? tErrors(error.code) : undefined}
          >
            <SelectInput
              id="assign-courier"
              data-autofocus
              invalid={target === 'field'}
              value={selected}
              onChange={(event) => {
                assign.reset();
                setSelected(event.target.value);
              }}
            >
              <option value="">{t('assign.choose')}</option>
              {list.map((courier) => (
                <option key={courier.membershipId} value={courier.membershipId}>
                  {courier.fullName}
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
        {target === 'refresh' && (
          <div
            role="alert"
            className="space-y-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <p>{t('assign.state_changed')}</p>
            <Button
              variant="secondary"
              onClick={() => {
                window.location.reload();
              }}
            >
              {t('assign.reload')}
            </Button>
          </div>
        )}
        {target === 'general' && error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {tErrors(error.code)}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={assign.isPending}>
            {t('assign.close')}
          </Button>
          <Button
            disabled={
              assign.isPending || selected === '' || list.length === 0 || target === 'refresh'
            }
            onClick={() => {
              assign.mutate(selected, { onSuccess: onClose });
            }}
          >
            {assign.isPending ? t('busy') : t(`assign.submit_${mode}`)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
