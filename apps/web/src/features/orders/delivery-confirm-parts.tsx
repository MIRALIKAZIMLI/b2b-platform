'use client';
// Teslim onayı ve itiraz parçaları (F5.3b; US-048 AC1, AC2, AC5; web).
// UX kararları:
// - Perakendecide "Teslimat onayı" kartı sağ sütunun en üstünde: kalan süre (dakika düzeyinde metin,
//   dakikada bir yenilenir; geri sayım yok) ve "süre dolunca yanıt vermezseniz onaylanmış sayılır"
//   bilgisi. "Qəbul etdim" ana düğme (onay penceresiyle, geri alınamaz), "Etiraz et" sessiz tehlike.
// - İtiraz penceresi: tür (üç seçenekli radyo), açıklama (1–1000), isteğe bağlı fotoğraf (JPG/PNG/WebP).
//   🔒 Açıklama yalnız istek gövdesinde gider; hata metnine ve log'a girmez.
// - `409` (süre doldu, başkası onayladı, itiraz edilmiş) bilgi gösterir ve sayfa kendiliğinden yenilenir.
// - Toptancıda "Çatdırılma sübutu" kartı: fotoğraf (süreli bağlantı), teslim anı; konum uyuşmazlığı ve
//   mesafe YALNIZ toptancıya (V7). İtiraz kartı iki tarafa.
// - F5.4 (US-048 AC4): itiraz kartında toptancıya "İtirazı çöz" (yalnız `orders.resolve_dispute`, açık
//   itiraz). Pencere iki adımlı: (1) Kabul / Ret seçimi; kabulde satır başına teslim edilen miktar
//   (onaylananla dolu, yalnız azaltılabilir) ve yeni toplam önizlemesi; not iki kararda zorunlu (K1 = A).
//   (2) Özet: "cariye X borç yazılacak, geri alınamaz" → gönder. Anahtar pencere başına sabit (tek sonuç).
//   Çözülen itirazda kart karar rozeti ve toptancının notunu iki tarafa gösterir.
import {
  checkDisputeForm,
  checkResolutionForm,
  confirmTimeLeft,
  createSingleFlight,
  DISPUTE_DESCRIPTION_MAX,
  DISPUTE_TYPES,
  type DisputeForm,
  type DisputeType,
  EMPTY_DISPUTE_FORM,
  formatOrderQty,
  initialResolutionForm,
  pickLocalizedText,
  previewResolutionTotal,
  RESOLUTION_NOTE_MAX,
  type ResolutionForm,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../ui/dialog';
import { Button, Card, Field, TextArea, TextInput } from '../ui/primitives';
import { DISPUTE_PHOTO_CONTENT_TYPES, type Order } from './api';

/** Dakikada bir yenilenen "şimdi" (kalan süre metni için; geri sayım yok). */
export function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}

/** US-048 AC5: kalan süre ve otomatik onay bilgisi + eylem düğmeleri (düğmeler yalnız `canAct`). */
export function DeliveryConfirmCard({
  order,
  now,
  canAct,
  busy,
  info,
  error,
  onConfirm,
  onDispute,
}: {
  order: Order;
  now: Date;
  canAct: boolean;
  busy: boolean;
  /** `409` bilgisi (durum değişti); sayfa yenileniyor. */
  info: boolean;
  error: string | null;
  onConfirm: () => void;
  onDispute: () => void;
}) {
  const t = useTranslations('orders');
  const left = confirmTimeLeft(order.autoConfirmAt ?? null, now);
  return (
    <Card className="space-y-3 p-5">
      <div data-testid="order-confirm-card" className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">{t('confirm.title')}</h2>
        {left !== null && (
          <p
            className="text-sm font-medium text-slate-800 tabular-nums"
            data-testid="order-confirm-left"
          >
            {left.totalMinutes === 0
              ? t('confirm.expired')
              : t('confirm.time_left', { hours: left.hours, minutes: left.minutes })}
          </p>
        )}
        <p className="text-xs text-slate-500" data-testid="order-confirm-auto-note">
          {t('confirm.auto_note')}
        </p>
        {info && (
          <p
            role="status"
            className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"
            data-testid="order-confirm-conflict"
          >
            {t('confirm.conflict')}
          </p>
        )}
        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        {canAct && (
          <div className="flex flex-col gap-2 sm:flex-row" data-testid="order-confirm-actions">
            <Button disabled={busy} data-testid="order-confirm" onClick={onConfirm}>
              {t('confirm.action')}
            </Button>
            <Button
              variant="quiet-danger"
              disabled={busy}
              data-testid="order-dispute"
              onClick={onDispute}
            >
              {t('dispute.action')}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Onay penceresi (geri alınamaz). Çift tıklama tek istek (F5.3b-AC2). */
export function ConfirmDeliveryDialog({
  busy,
  error,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('orders');
  const flight = useRef(createSingleFlight());
  useEffect(() => {
    if (!busy) flight.current.release();
  }, [busy]);
  return (
    <Dialog labelledBy="order-confirm-title" describedBy="order-confirm-body" onClose={onClose}>
      <div className="space-y-5" data-testid="order-confirm-dialog">
        <div className="space-y-1">
          <h2 id="order-confirm-title" className="text-lg font-semibold text-slate-900">
            {t('confirm.dialog_title')}
          </h2>
          <p id="order-confirm-body" className="text-sm text-slate-500">
            {t('confirm.dialog_body')}
          </p>
        </div>
        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('confirm.cancel')}
          </Button>
          <Button
            data-autofocus
            disabled={busy}
            onClick={() => {
              flight.current.run(onConfirm);
            }}
          >
            {busy ? t('busy') : t('confirm.confirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** İtiraz penceresi: tür + açıklama + isteğe bağlı fotoğraf. */
export function DisputeDialog({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (form: DisputeForm, photo: File | null) => void;
}) {
  const t = useTranslations('orders');
  const [form, setForm] = useState<DisputeForm>(EMPTY_DISPUTE_FORM);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState(false);
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const flight = useRef(createSingleFlight());
  useEffect(() => {
    if (!busy) flight.current.release();
  }, [busy]);
  const problem = checkDisputeForm(form);
  const shownProblem = touched ? problem : null;
  return (
    <Dialog labelledBy="order-dispute-title" describedBy="order-dispute-body" onClose={onClose}>
      <div className="space-y-5" data-testid="order-dispute-dialog">
        <div className="space-y-1">
          <h2 id="order-dispute-title" className="text-lg font-semibold text-slate-900">
            {t('dispute.title')}
          </h2>
          <p id="order-dispute-body" className="text-sm text-slate-500">
            {t('dispute.body')}
          </p>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-900">{t('dispute.type_label')}</legend>
          {DISPUTE_TYPES.map((type: DisputeType) => (
            <label
              key={type}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-800 transition-colors duration-200 hover:border-slate-300 has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50/60"
            >
              <input
                type="radio"
                name="dispute-type"
                value={type}
                checked={form.type === type}
                disabled={busy}
                onChange={() => {
                  setForm((current) => ({ ...current, type }));
                }}
              />
              {t(`dispute.type.${type}`)}
            </label>
          ))}
          {shownProblem === 'type_required' && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {t('dispute.error.type_required')}
            </p>
          )}
        </fieldset>
        <Field
          id="order-dispute-description"
          label={t('dispute.description_label')}
          error={
            shownProblem === 'description_required' || shownProblem === 'description_too_long'
              ? t(`dispute.error.${shownProblem}`)
              : undefined
          }
        >
          <TextArea
            id="order-dispute-description"
            data-autofocus
            rows={4}
            maxLength={DISPUTE_DESCRIPTION_MAX}
            value={form.description}
            disabled={busy}
            invalid={shownProblem === 'description_required'}
            onChange={(event) => {
              setForm((current) => ({ ...current, description: event.target.value }));
            }}
          />
        </Field>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-900">{t('dispute.photo_label')}</p>
          <input
            ref={input}
            type="file"
            accept={DISPUTE_PHOTO_CONTENT_TYPES.join(',')}
            className="sr-only"
            data-testid="order-dispute-photo-input"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = '';
              if (file === null) return;
              if (!(DISPUTE_PHOTO_CONTENT_TYPES as readonly string[]).includes(file.type)) {
                setPhotoError(true);
                return;
              }
              setPhotoError(false);
              setPhoto(file);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                input.current?.click();
              }}
            >
              {photo === null ? t('dispute.photo_add') : t('dispute.photo_replace')}
            </Button>
            {photo !== null && (
              <>
                <span className="max-w-[12rem] truncate text-xs text-slate-500">{photo.name}</span>
                <Button
                  variant="quiet-danger"
                  disabled={busy}
                  onClick={() => {
                    setPhoto(null);
                  }}
                >
                  {t('dispute.photo_remove')}
                </Button>
              </>
            )}
          </div>
          {photoError ? (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {t('dispute.photo_invalid')}
            </p>
          ) : (
            <p className="text-xs text-slate-500">{t('dispute.photo_hint')}</p>
          )}
        </div>
        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('dispute.cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            data-testid="order-dispute-submit"
            onClick={() => {
              setTouched(true);
              if (problem !== null) return;
              flight.current.run(() => {
                onSubmit(form, photo);
              });
            }}
          >
            {busy ? t('busy') : t('dispute.submit')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Teslim kanıtı (F5.2a): fotoğraf ve teslim anı iki tarafa; konum uyuşmazlığı ve mesafe yalnız
 * toptancıya (V7, F5.3b-AC3). Teslim anı yoksa kart yok.
 */
export function OrderProofCard({
  order,
  side,
  formatAt,
}: {
  order: Order;
  side: 'seller' | 'buyer';
  formatAt: (iso: string) => string;
}) {
  const t = useTranslations('orders');
  const delivery = order.delivery;
  const deliveredAt = delivery?.deliveredAt ?? null;
  if (delivery === null || deliveredAt === null) return null;
  const photoUrl = delivery.photoUrl ?? null;
  const sellerView = side === 'seller';
  const distance = delivery.distanceM ?? null;
  return (
    <Card className="space-y-3 p-5">
      <div data-testid="order-proof" className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">{t('proof.title')}</h2>
        {photoUrl !== null ? (
          <a href={photoUrl} target="_blank" rel="noreferrer" data-testid="order-proof-photo">
            <img
              src={photoUrl}
              alt={t('proof.photo_alt')}
              loading="lazy"
              className="max-h-64 w-full rounded-xl border border-slate-200/80 object-cover"
            />
          </a>
        ) : (
          <p className="text-xs text-slate-500">{t('proof.no_photo')}</p>
        )}
        <dl className="space-y-1 text-xs text-slate-500">
          <div className="flex justify-between gap-3">
            <dt>{t('proof.delivered_at')}</dt>
            <dd className="tabular-nums">{formatAt(deliveredAt)}</dd>
          </div>
          {sellerView && distance !== null && (
            <div className="flex justify-between gap-3" data-testid="order-proof-distance">
              <dt>{t('proof.distance')}</dt>
              <dd className="tabular-nums">{t('proof.meters', { meters: distance })}</dd>
            </div>
          )}
        </dl>
        {sellerView && delivery.locationMismatch === true && (
          <p
            className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20 ring-inset"
            data-testid="order-proof-mismatch"
          >
            {t('proof.location_mismatch')}
          </p>
        )}
      </div>
    </Card>
  );
}

const DISPUTE_STATUS_TONE: Record<'open' | 'accepted' | 'rejected', string> = {
  open: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  accepted: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  rejected: 'bg-slate-100 text-slate-700 ring-slate-500/20',
};

/**
 * İtiraz kartı: tür, açıklama, fotoğraf, açılış zamanı (iki taraf). F5.4: çözülünce karar ve not;
 * açıkken toptancıya "İtirazı çöz" (yalnız `canResolve`).
 */
export function OrderDisputeCard({
  order,
  formatAt,
  canResolve = false,
  onResolve,
}: {
  order: Order;
  formatAt: (iso: string) => string;
  canResolve?: boolean;
  onResolve?: () => void;
}) {
  const t = useTranslations('orders');
  const dispute = order.dispute;
  if (dispute === null) return null;
  const resolved = dispute.status !== 'open';
  return (
    <Card className={`space-y-3 p-5 ${resolved ? '' : 'border-rose-200/80'}`}>
      <div data-testid="order-dispute-card" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">{t('dispute_card.title')}</h2>
          <span
            data-testid="order-dispute-status"
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${DISPUTE_STATUS_TONE[dispute.status]}`}
          >
            {t(`dispute_card.status.${dispute.status}`)}
          </span>
        </div>
        <p className="text-sm font-medium text-slate-800" data-testid="order-dispute-type">
          {t(`dispute.type.${dispute.type}`)}
        </p>
        <p
          className="text-sm break-words whitespace-pre-wrap text-slate-700"
          data-testid="order-dispute-text"
        >
          {dispute.description}
        </p>
        {dispute.photoUrl !== null && (
          <a href={dispute.photoUrl} target="_blank" rel="noreferrer">
            <img
              src={dispute.photoUrl}
              alt={t('dispute_card.photo_alt')}
              loading="lazy"
              className="max-h-64 w-full rounded-xl border border-slate-200/80 object-cover"
            />
          </a>
        )}
        <p className="text-xs text-slate-500 tabular-nums">
          {t('dispute_card.opened_at')} {formatAt(dispute.openedAt)}
        </p>
        {resolved && dispute.resolutionNote !== null && (
          <div
            className="space-y-1 rounded-xl bg-slate-50 px-3.5 py-3"
            data-testid="order-dispute-resolution"
          >
            <p className="text-xs font-medium text-slate-500">{t('resolve.note_title')}</p>
            <p className="text-sm break-words whitespace-pre-wrap text-slate-800">
              {dispute.resolutionNote}
            </p>
            {dispute.resolvedAt !== null && (
              <p className="text-xs text-slate-500 tabular-nums">
                {t('resolve.resolved_at')} {formatAt(dispute.resolvedAt)}
              </p>
            )}
          </div>
        )}
        {canResolve && !resolved && (
          <Button data-testid="order-dispute-resolve" onClick={onResolve}>
            {t('resolve.action')}
          </Button>
        )}
      </div>
    </Card>
  );
}

/**
 * F5.4 itiraz çözümü penceresi (US-048 AC4). Adım 1 form, adım 2 özet + gönder. Çift tıklama tek
 * istek (tek uçuş kilidi + sabit anahtar çağıranda). 🔒 Not yalnız istek gövdesinde gider.
 */
export function ResolveDisputeDialog({
  order,
  unitText,
  money,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  order: Order;
  unitText: (code: string) => string;
  money: (amount: string) => string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (form: ResolutionForm) => void;
}) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const items = order.items;
  const [form, setForm] = useState<ResolutionForm>(() => initialResolutionForm(items));
  const [touched, setTouched] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const flight = useRef(createSingleFlight());
  useEffect(() => {
    if (!busy) flight.current.release();
  }, [busy]);
  const check = checkResolutionForm(items, form);
  const problem = touched ? check.error : null;
  const preview =
    form.decision === 'accept' ? previewResolutionTotal(items, form, order.vatIncluded) : null;
  const debt = form.decision === 'accept' ? (preview ?? order.total) : order.total;
  return (
    <Dialog labelledBy="order-resolve-title" describedBy="order-resolve-body" onClose={onClose}>
      <div className="space-y-5" data-testid="order-resolve-dialog">
        <div className="space-y-1">
          <h2 id="order-resolve-title" className="text-lg font-semibold text-slate-900">
            {reviewing ? t('resolve.review_title') : t('resolve.title')}
          </h2>
          <p id="order-resolve-body" className="text-sm text-slate-500">
            {reviewing ? t('resolve.review_body') : t('resolve.body')}
          </p>
        </div>
        {reviewing ? (
          <dl className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">{t('resolve.decision_label')}</dt>
              <dd
                className="font-medium text-slate-900"
                data-testid="order-resolve-review-decision"
              >
                {t(`resolve.decision.${form.decision ?? 'reject'}`)}
              </dd>
            </div>
            {form.decision === 'accept' && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">{t('resolve.old_total')}</dt>
                <dd className="text-slate-400 tabular-nums line-through">{money(order.total)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">{t('resolve.debt')}</dt>
              <dd
                className="font-semibold text-slate-900 tabular-nums"
                data-testid="order-resolve-review-debt"
              >
                {money(debt)}
              </dd>
            </div>
          </dl>
        ) : (
          <>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-medium text-slate-900">
                {t('resolve.decision_label')}
              </legend>
              {(['accept', 'reject'] as const).map((decision) => (
                <label
                  key={decision}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200/80 px-3.5 py-3 text-sm text-slate-800 transition-colors duration-200 hover:border-slate-300 has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50/60"
                >
                  <input
                    type="radio"
                    name="resolve-decision"
                    value={decision}
                    className="mt-0.5"
                    checked={form.decision === decision}
                    disabled={busy}
                    data-testid={`order-resolve-${decision}`}
                    onChange={() => {
                      setForm((current) => ({ ...current, decision }));
                    }}
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium">{t(`resolve.decision.${decision}`)}</span>
                    <span className="block text-xs text-slate-500">
                      {t(`resolve.decision_hint.${decision}`)}
                    </span>
                  </span>
                </label>
              ))}
              {problem === 'decision_required' && (
                <p role="alert" className="text-xs font-medium text-rose-600 sm:col-span-2">
                  {t('resolve.error.decision_required')}
                </p>
              )}
            </fieldset>
            {form.decision === 'accept' && (
              <div className="space-y-3" data-testid="order-resolve-lines">
                <p className="text-sm font-medium text-slate-900">{t('resolve.lines_label')}</p>
                <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
                  {items.map((item) => {
                    const lineError = check.lines.get(item.id);
                    const value = form.delivered.get(item.id) ?? '';
                    const approved = formatOrderQty(item.qtyApproved ?? '0');
                    const reduced =
                      value.trim() !== '' && value.trim() !== approved && lineError === undefined;
                    return (
                      <li
                        key={item.id}
                        data-testid="order-resolve-line"
                        className={`grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center ${
                          reduced ? 'bg-amber-50/60' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {pickLocalizedText(item.name, locale) ?? ''}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {t('resolve.approved_qty', {
                              qty: approved,
                              unit: unitText(item.unitCode),
                            })}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <TextInput
                            aria-label={t('resolve.delivered_label')}
                            inputMode="decimal"
                            value={value}
                            disabled={busy}
                            invalid={touched && lineError !== undefined}
                            data-testid="order-resolve-qty"
                            onChange={(event) => {
                              const next = new Map(form.delivered);
                              next.set(item.id, event.target.value);
                              setForm((current) => ({ ...current, delivered: next }));
                            }}
                          />
                          {touched && lineError !== undefined && (
                            <p role="alert" className="text-xs font-medium text-rose-600">
                              {t(`resolve.error.line_${lineError}`)}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-slate-500">{t('resolve.new_total')}</span>
                  <span className="tabular-nums" data-testid="order-resolve-preview">
                    {preview !== null && preview !== order.total && (
                      <span className="mr-2 text-slate-400 line-through">{money(order.total)}</span>
                    )}
                    <span className="font-semibold text-slate-900">
                      {preview === null ? '—' : money(preview)}
                    </span>
                  </span>
                </div>
                {problem === 'no_reduction' && (
                  <p role="alert" className="text-xs font-medium text-rose-600">
                    {t('resolve.error.no_reduction')}
                  </p>
                )}
              </div>
            )}
            <Field
              id="order-resolve-note"
              label={t('resolve.note_label')}
              error={
                problem === 'note_required' || problem === 'note_too_long'
                  ? t(`resolve.error.${problem}`)
                  : undefined
              }
            >
              <TextArea
                id="order-resolve-note"
                rows={3}
                maxLength={RESOLUTION_NOTE_MAX}
                value={form.note}
                disabled={busy}
                invalid={problem === 'note_required'}
                data-testid="order-resolve-note"
                onChange={(event) => {
                  setForm((current) => ({ ...current, note: event.target.value }));
                }}
              />
            </Field>
          </>
        )}
        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              if (reviewing) setReviewing(false);
              else onClose();
            }}
          >
            {reviewing ? t('resolve.back') : t('resolve.cancel')}
          </Button>
          {reviewing ? (
            <Button
              data-autofocus
              disabled={busy}
              data-testid="order-resolve-submit"
              onClick={() => {
                flight.current.run(() => {
                  onSubmit(form);
                });
              }}
            >
              {busy ? t('busy') : t('resolve.submit')}
            </Button>
          ) : (
            <Button
              disabled={busy}
              data-testid="order-resolve-next"
              onClick={() => {
                setTouched(true);
                if (check.error === null) setReviewing(true);
              }}
            >
              {t('resolve.next')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/** Otomatik onay rozeti (sistem 48 saatte onayladı). */
export function AutoConfirmedBadge() {
  const t = useTranslations('orders');
  return (
    <span
      data-testid="order-auto-confirmed"
      className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-500/20 ring-inset"
    >
      {t('confirm.auto_confirmed')}
    </span>
  );
}
