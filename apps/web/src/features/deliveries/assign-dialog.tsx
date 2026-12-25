'use client';
// "Kargocu ata" / "Kargocuyu değiştir" penceresi (F5.1b; US-046 AC1). UX kararları:
// - Kargocu seçici ad sırasıyla basit liste (telefon yok); boş listede "ekipte kargocu yok" + ekip bağlantısı.
// - `COURIER_NOT_ELIGIBLE` seçicinin altında; `INVALID_STATE_TRANSITION` pencerede yenile uyarısı + "Yenilə";
//   diğer hata genel satırda.
// F5.5 (US-049 AC1): ilk atamada "Kendi kargocum / Dış kargo" seçimi (iki düğmeli bölüm); dış kargoda
// firma + takip no (kırpılır, 1–100), gönderince sipariş doğrudan "yolda" olur. Değiştirmede seçim yok.
import { CARRIER_TEXT_MAX, courierAssignErrorTarget } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { Dialog } from '../ui/dialog';
import { Button, Field, SelectInput, TextInput } from '../ui/primitives';
import { useAssignCourier, useCouriers, useShipManual } from './api';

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
  const ship = useShipManual(businessId, orderId);
  const [method, setMethod] = useState<'own' | 'carrier'>('own');
  const [selected, setSelected] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [trackingNo, setTrackingNo] = useState('');
  const active = method === 'own' ? assign : ship;
  const error = active.error instanceof ApiError ? active.error : null;
  const target = error === null ? null : courierAssignErrorTarget(error.code);
  const list = couriers.data ?? [];
  const carrierReady = carrierName.trim() !== '' && trackingNo.trim() !== '';
  const busy = assign.isPending || ship.isPending;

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
        {mode === 'assign' && (
          <div
            role="radiogroup"
            aria-label={t('assign.method')}
            className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
            data-testid="assign-method"
          >
            {(['own', 'carrier'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={method === value}
                className={
                  method === value
                    ? 'rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm transition-colors duration-200'
                    : 'rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-800'
                }
                onClick={() => {
                  assign.reset();
                  ship.reset();
                  setMethod(value);
                }}
              >
                {t(`assign.method_${value}`)}
              </button>
            ))}
          </div>
        )}
        {method === 'carrier' ? (
          <div className="space-y-4" data-testid="assign-carrier">
            <Field id="assign-carrier-name" label={t('assign.carrier_name')}>
              <TextInput
                id="assign-carrier-name"
                data-autofocus
                maxLength={CARRIER_TEXT_MAX}
                autoComplete="off"
                value={carrierName}
                onChange={(event) => {
                  ship.reset();
                  setCarrierName(event.target.value);
                }}
              />
            </Field>
            <Field
              id="assign-tracking-no"
              label={t('assign.tracking_no')}
              hint={t('assign.carrier_hint')}
            >
              <TextInput
                id="assign-tracking-no"
                maxLength={CARRIER_TEXT_MAX}
                autoComplete="off"
                value={trackingNo}
                onChange={(event) => {
                  ship.reset();
                  setTrackingNo(event.target.value);
                }}
              />
            </Field>
          </div>
        ) : couriers.isError ? (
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
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('assign.close')}
          </Button>
          {method === 'carrier' ? (
            <Button
              disabled={busy || !carrierReady || target === 'refresh'}
              onClick={() => {
                ship.mutate(
                  { carrierName: carrierName.trim(), trackingNo: trackingNo.trim() },
                  { onSuccess: onClose },
                );
              }}
            >
              {ship.isPending ? t('busy') : t('assign.submit_carrier')}
            </Button>
          ) : (
            <Button
              disabled={busy || selected === '' || list.length === 0 || target === 'refresh'}
              onClick={() => {
                assign.mutate(selected, { onSuccess: onClose });
              }}
            >
              {assign.isPending ? t('busy') : t(`assign.submit_${mode}`)}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
