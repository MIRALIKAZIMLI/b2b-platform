'use client';
// Sipariş detayı parçaları (F4.6b). Saf görünüm: veri ve karar `order-detail-page.tsx`'te, kural
// `@b2b/shared` `order-view.ts`'te. Render testleri `__tests__/order-parts.test.tsx`.
import {
  type ApproveEdit,
  asOrderStatus,
  type ApproveErrorLine,
  type ApproveFormCheck,
  browseCurrency,
  formatMoney,
  formatOrderQty,
  orderLineState,
  pickLocalizedText,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { DeliveryStatusBadge } from '../deliveries/status-badge';
import { Dialog } from '../ui/dialog';
import { Button, Card, Field, TextArea, TextInput } from '../ui/primitives';
import type { Order, OrderItem } from './api';
import { OrderStatusBadge } from './status-badge';

function money(amount: string, currency: string, locale: string): string {
  return formatMoney({ amount, currency }, locale, browseCurrency(currency));
}

function percent(value: string): string | null {
  const text = formatOrderQty(value);
  return text === '0' ? null : `${text}%`;
}

// ---------------------------------------------------------------- satırlar

export interface LineEditing {
  readonly edits: ReadonlyMap<string, ApproveEdit>;
  readonly check: ApproveFormCheck;
  readonly serverErrors: readonly ApproveErrorLine[];
  readonly serverCode: string | null;
  readonly disabled: boolean;
  readonly onChange: (itemId: string, edit: ApproveEdit) => void;
}

/** Satırlar: istenen / onaylanan miktar (Müfettiş #114: boş ≠ 0), fiyat, indirim, KDV, tutar. */
export function OrderItemsCard({
  order,
  unitText,
  editing,
}: {
  order: Order;
  unitText: (code: string) => string;
  editing?: LineEditing | undefined;
}) {
  const t = useTranslations('orders');
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-sm font-semibold text-slate-900">
          {t('detail.items', { count: order.items.length })}
        </h2>
        {editing !== undefined && (
          <p className="text-xs text-slate-500">{t('approve.edit_hint')}</p>
        )}
      </div>
      <ul className="divide-y divide-slate-100" data-testid="order-items">
        {order.items.map((item) => (
          <OrderItemRow
            key={item.id}
            item={item}
            currency={order.currency}
            unitText={unitText}
            editing={editing}
          />
        ))}
      </ul>
    </Card>
  );
}

function OrderItemRow({
  item,
  currency,
  unitText,
  editing,
}: {
  item: OrderItem;
  currency: string;
  unitText: (code: string) => string;
  editing: LineEditing | undefined;
}) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const state = orderLineState(item);
  const unit = unitText(item.unitCode);
  const name = pickLocalizedText(item.name, locale) ?? '';
  const discounts = [
    percent(item.tierDiscountPercent) === null
      ? null
      : t('line.tier_discount', { percent: percent(item.tierDiscountPercent) ?? '' }),
    percent(item.branchDiscountPercent) === null
      ? null
      : t('line.branch_discount', { percent: percent(item.branchDiscountPercent) ?? '' }),
  ].filter((text): text is string => text !== null);
  return (
    <li
      data-testid="order-item"
      data-state={state}
      className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:px-6"
    >
      <div className="min-w-0 space-y-1">
        <p
          className={`text-sm font-semibold ${
            state === 'removed' ? 'text-slate-400 line-through' : 'text-slate-900'
          }`}
        >
          {name}
        </p>
        <p className="text-xs text-slate-500 tabular-nums">
          {money(item.unitPrice, currency, locale)} / {unit}
          {discounts.length > 0 && <> · {discounts.join(' · ')}</>}
          {' · '}
          {t('line.vat', { rate: formatOrderQty(item.vatRate) })}
        </p>
        {item.changeReason !== null && (
          <p className="text-xs text-amber-700" data-testid="order-item-reason">
            {t('line.reason', { reason: item.changeReason })}
          </p>
        )}
        {(item.lotNo !== null || item.expiryDate !== null) && (
          <p className="text-xs text-slate-500">
            {item.lotNo !== null && t('line.lot', { lot: item.lotNo })}
            {item.lotNo !== null && item.expiryDate !== null && ' · '}
            {item.expiryDate !== null && t('line.expiry', { date: item.expiryDate })}
          </p>
        )}
      </div>
      {editing === undefined ? (
        <LineQty item={item} unit={unit} currency={currency} />
      ) : (
        <LineEditor item={item} unit={unit} editing={editing} />
      )}
    </li>
  );
}

function LineQty({ item, unit, currency }: { item: OrderItem; unit: string; currency: string }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const state = orderLineState(item);
  const ordered = `${formatOrderQty(item.qtyOrdered)} ${unit}`;
  return (
    <div className="flex items-baseline justify-between gap-6 sm:flex-col sm:items-end sm:gap-1">
      <p className="text-sm text-slate-700 tabular-nums" data-testid="order-item-qty">
        {state === 'pending' || state === 'approved' ? (
          ordered
        ) : (
          <>
            <span className="text-slate-400 line-through">{ordered}</span>{' '}
            <span className="font-semibold text-slate-900">
              {state === 'removed'
                ? t('line.removed')
                : `${formatOrderQty(item.qtyApproved ?? '0')} ${unit}`}
            </span>
          </>
        )}
      </p>
      {/* F5.4: itiraz kabulünde düzeltilen satır — "teslim edilen" miktar (iki tarafa). */}
      {item.qtyDelivered !== null && (
        <p
          className="text-xs font-medium text-amber-700 tabular-nums"
          data-testid="order-item-delivered"
        >
          {t('line.delivered', { qty: `${formatOrderQty(item.qtyDelivered)} ${unit}` })}
        </p>
      )}
      {/* `line_total` sipariş anındaki tutardır (F4.4a onayda yalnız miktar yazılır); değişen satırda
          üstü çizili gösterilir, güncel tutar sipariş toplamındadır (istemci para hesaplamaz). */}
      <p
        className={`text-sm tabular-nums ${
          state === 'reduced' || state === 'removed'
            ? 'text-slate-400 line-through'
            : 'font-semibold text-slate-900'
        }`}
        data-testid="order-item-total"
      >
        {money(item.lineTotal, currency, locale)}
      </p>
    </div>
  );
}

function LineEditor({
  item,
  unit,
  editing,
}: {
  item: OrderItem;
  unit: string;
  editing: LineEditing;
}) {
  const t = useTranslations('orders');
  const tErrors = useTranslations('errors');
  const edit = editing.edits.get(item.id);
  if (edit === undefined) return null;
  const local = editing.check.fields.get(item.id);
  const server = editing.serverErrors.find((line) => line.itemId === item.id);
  const qtyError =
    local?.field === 'qty'
      ? t(`approve.error.${local.error}`)
      : server === undefined || editing.serverCode === null
        ? undefined
        : server.availableQty !== undefined
          ? t('approve.error.stock', { qty: formatOrderQty(server.availableQty), unit })
          : server.orderMultiple !== undefined
            ? t('approve.error.multiple', { multiple: formatOrderQty(server.orderMultiple), unit })
            : tErrors(editing.serverCode);
  const fieldError = (field: keyof ApproveEdit) =>
    local?.field === field ? t(`approve.error.${local.error}`) : undefined;
  const changed = edit.qty.trim() !== formatOrderQty(item.qtyOrdered);
  const id = `approve-${item.id}`;
  const set = (patch: Partial<ApproveEdit>) => {
    editing.onChange(item.id, { ...edit, ...patch });
  };
  return (
    <div className="grid gap-3 sm:w-[26rem] sm:grid-cols-2" data-testid="order-item-editor">
      <Field
        id={`${id}-qty`}
        label={t('approve.qty', { ordered: formatOrderQty(item.qtyOrdered), unit })}
        error={qtyError}
      >
        <TextInput
          id={`${id}-qty`}
          inputMode="decimal"
          value={edit.qty}
          disabled={editing.disabled}
          invalid={qtyError !== undefined}
          aria-describedby={qtyError === undefined ? undefined : `${id}-qty-error`}
          onChange={(event) => {
            set({ qty: event.target.value });
          }}
        />
      </Field>
      <Field id={`${id}-reason`} label={t('approve.reason')} error={fieldError('reason')}>
        <TextInput
          id={`${id}-reason`}
          value={edit.reason}
          maxLength={500}
          disabled={editing.disabled || !changed}
          placeholder={changed ? t('approve.reason_placeholder') : ''}
          onChange={(event) => {
            set({ reason: event.target.value });
          }}
        />
      </Field>
      <Field id={`${id}-lot`} label={t('approve.lot')} error={fieldError('lotNo')}>
        <TextInput
          id={`${id}-lot`}
          value={edit.lotNo}
          maxLength={64}
          disabled={editing.disabled}
          onChange={(event) => {
            set({ lotNo: event.target.value });
          }}
        />
      </Field>
      <Field id={`${id}-expiry`} label={t('approve.expiry')} error={fieldError('expiryDate')}>
        <TextInput
          id={`${id}-expiry`}
          type="date"
          value={edit.expiryDate}
          disabled={editing.disabled}
          onChange={(event) => {
            set({ expiryDate: event.target.value });
          }}
        />
      </Field>
    </div>
  );
}

// ---------------------------------------------------------------- yan kartlar

export function OrderTotalsCard({ order }: { order: Order }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const rows: [string, string][] = [
    [t('totals.subtotal'), order.subtotal],
    [t('totals.discount'), order.discountTotal],
    [t('totals.vat'), order.vatTotal],
  ];
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-sm font-semibold text-slate-900">{t('totals.title')}</h2>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-900 tabular-nums">{money(amount, order.currency, locale)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-slate-100 pt-3">
          <dt className="font-semibold text-slate-900">{t('totals.total')}</dt>
          <dd
            className="text-base font-semibold text-slate-900 tabular-nums"
            data-testid="order-total"
          >
            {money(order.total, order.currency, locale)}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-slate-500">
        {order.vatIncluded ? t('totals.vat_included') : t('totals.vat_excluded')} ·{' '}
        {t('totals.payment_term', { days: order.paymentTermDays })}
      </p>
    </Card>
  );
}

/** 🔒 Teslim bilgisi (yalnız taraflara; arşivlenen perakendecide iletişim boş). */
export function OrderDeliveryCard({ order }: { order: Order }) {
  const t = useTranslations('orders');
  const snapshot = order.deliverySnapshot;
  return (
    <Card className="space-y-2 p-5">
      <h2 className="text-sm font-semibold text-slate-900">{t('delivery.title')}</h2>
      <p className="text-sm font-medium text-slate-800">{snapshot.branchName}</p>
      <p className="text-sm text-slate-600">{snapshot.addressLine}</p>
      {(snapshot.contactName !== null || snapshot.contactPhone !== null) && (
        <p className="text-sm text-slate-600">
          {[snapshot.contactName, snapshot.contactPhone].filter(Boolean).join(' · ')}
        </p>
      )}
    </Card>
  );
}

/** F5.1b: kargocu ve teslimat durumu (iki taraf okur; telefon yok). Teslimat yoksa kart yok. F5.5: dış kargo firması + takip no. */
export function OrderCourierCard({
  order,
  formatAt,
}: {
  order: Order;
  formatAt: (iso: string) => string;
}) {
  const t = useTranslations('orders');
  const delivery = order.delivery;
  if (delivery === null) return null;
  // F5.5 K1 = A: dış kargoda firma ve takip no iki tarafa (kargocu adı yok).
  const manual = delivery.provider === 'manual_carrier';
  return (
    <Card className="space-y-3 p-5">
      <div data-testid="order-courier" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {t(manual ? 'delivery.carrier_title' : 'delivery.courier_title')}
          </h2>
          <DeliveryStatusBadge status={delivery.status} />
        </div>
        {manual ? (
          <div className="space-y-1" data-testid="order-carrier">
            <p className="text-sm font-medium text-slate-800" data-testid="order-carrier-name">
              {delivery.carrierName}
            </p>
            <p className="text-xs text-slate-500">
              {t('delivery.tracking_no')}{' '}
              <span
                className="font-mono text-sm text-slate-800 select-all"
                data-testid="order-tracking-no"
              >
                {delivery.trackingNo}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-sm font-medium text-slate-800" data-testid="order-courier-name">
            {delivery.courierName ?? t('delivery.courier_none')}
          </p>
        )}
        <dl className="space-y-1 text-xs text-slate-500">
          {!manual && (
            <div className="flex justify-between gap-3">
              <dt>{t('delivery.assigned_at')}</dt>
              <dd className="tabular-nums">{formatAt(delivery.assignedAt)}</dd>
            </div>
          )}
          {delivery.departedAt !== null && (
            <div className="flex justify-between gap-3">
              <dt>{t('delivery.departed_at')}</dt>
              <dd className="tabular-nums">{formatAt(delivery.departedAt)}</dd>
            </div>
          )}
        </dl>
      </div>
    </Card>
  );
}

/** Durum geçmişi: en eski üstte; işlemi yapan taraf (kişi adı yok, F4.6a). */
export function OrderHistoryCard({
  order,
  formatAt,
}: {
  order: Order;
  formatAt: (iso: string) => string;
}) {
  const t = useTranslations('orders');
  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-sm font-semibold text-slate-900">{t('history.title')}</h2>
      <ol className="relative space-y-4 border-l border-slate-200 pl-5" data-testid="order-history">
        {order.history.map((entry) => {
          const status = asOrderStatus(entry.to);
          return (
            <li key={`${entry.to}-${entry.at}`} className="relative">
              <span
                aria-hidden
                className="absolute top-1.5 -left-[1.6rem] h-2.5 w-2.5 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 ring-4 ring-white"
              />
              <div className="flex flex-wrap items-center gap-2">
                {status !== null && <OrderStatusBadge status={status} />}
                <span className="text-xs text-slate-500">{t(`history.actor.${entry.actor}`)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">{formatAt(entry.at)}</p>
              {entry.note !== null && <p className="mt-1 text-sm text-slate-700">{entry.note}</p>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** Red gerekçesi (US-043 AC3): iki tarafa da görünür. */
export function RejectedBanner({ reason }: { reason: string }) {
  const t = useTranslations('orders');
  return (
    <section
      data-testid="order-rejected"
      className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 shadow-sm"
    >
      <h2 className="text-sm font-semibold text-rose-900">{t('rejected.title')}</h2>
      <p className="mt-1 text-sm whitespace-pre-line text-rose-800">{reason}</p>
    </section>
  );
}

/** Kısmi onay özeti (US-043 AC2): perakendecinin göreceği "değişti" uyarısı. */
export function ChangedBanner({ count }: { count: number }) {
  const t = useTranslations('orders');
  return (
    <section
      data-testid="order-changed"
      className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm"
    >
      <h2 className="text-sm font-semibold text-amber-900">{t('changed.title', { count })}</h2>
      <p className="mt-1 text-sm text-amber-800">{t('changed.body')}</p>
    </section>
  );
}

// ---------------------------------------------------------------- tam onay penceresi

/** Tam onay geri alınamaz (stok ayrılır, perakendeciye bildirim gider): kısa onay (Mimar, #115). */
export function ApproveDialog({
  busy,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('orders');
  return (
    <Dialog labelledBy="order-approve-title" describedBy="order-approve-body" onClose={onClose}>
      <div className="space-y-5" data-testid="order-approve-dialog">
        <div className="space-y-1">
          <h2 id="order-approve-title" className="text-lg font-semibold text-slate-900">
            {t('approve_confirm.title')}
          </h2>
          <p id="order-approve-body" className="text-sm text-slate-500">
            {t('approve_confirm.body')}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('approve_confirm.cancel')}
          </Button>
          <Button data-autofocus disabled={busy} onClick={onConfirm}>
            {busy ? t('busy') : t('approve_confirm.confirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- dış kargo teslim edildi

/** F5.5 (US-049 AC2): "Teslim edildi" onayı; perakendecinin onay süresi bu andan başlar. */
export function CarrierDeliveredDialog({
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
  return (
    <Dialog
      labelledBy="order-carrier-delivered-title"
      describedBy="order-carrier-delivered-body"
      onClose={onClose}
    >
      <div className="space-y-5" data-testid="order-carrier-delivered-dialog">
        <div className="space-y-1">
          <h2 id="order-carrier-delivered-title" className="text-lg font-semibold text-slate-900">
            {t('carrier_delivered.title')}
          </h2>
          <p id="order-carrier-delivered-body" className="text-sm text-slate-500">
            {t('carrier_delivered.body')}
          </p>
        </div>
        {error !== null && (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('carrier_delivered.cancel')}
          </Button>
          <Button data-autofocus disabled={busy} onClick={onConfirm}>
            {busy ? t('busy') : t('carrier_delivered.confirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- red penceresi

export function RejectDialog(props: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  return <ReasonDialog kind="reject" {...props} />;
}

/** F4.5: iptal gerekçesi penceresi (metin tarafa göre: perakendeci / toptancı). */
export function CancelDialog({
  side,
  ...props
}: {
  side: 'seller' | 'buyer';
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  return <ReasonDialog kind="cancel" bodyKey={`cancel.body_${side}`} {...props} />;
}

function ReasonDialog({
  kind,
  bodyKey,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  kind: 'reject' | 'cancel';
  bodyKey?: 'cancel.body_seller' | 'cancel.body_buyer';
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const t = useTranslations('orders');
  const [reason, setReason] = useState('');
  const empty = reason.trim() === '';
  const id = `order-${kind}`;
  return (
    <Dialog labelledBy={`${id}-title`} describedBy={`${id}-body`} onClose={onClose} tone="danger">
      <div className="space-y-5">
        <div className="space-y-1">
          <h2 id={`${id}-title`} className="text-lg font-semibold text-slate-900">
            {t(`${kind}.title`)}
          </h2>
          <p id={`${id}-body`} className="text-sm text-slate-500">
            {t(bodyKey ?? 'reject.body')}
          </p>
        </div>
        <Field id={`${id}-reason`} label={t(`${kind}.reason`)} error={error ?? undefined}>
          <TextArea
            id={`${id}-reason`}
            data-autofocus
            rows={4}
            maxLength={500}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </Field>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t(kind === 'reject' ? 'reject.cancel' : 'cancel.close')}
          </Button>
          <Button
            variant="danger"
            disabled={busy || empty}
            onClick={() => {
              onConfirm(reason);
            }}
          >
            {busy ? t('busy') : t(`${kind}.confirm`)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
