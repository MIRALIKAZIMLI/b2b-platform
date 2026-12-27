'use client';
// Sipariş detayı (F4.6b; US-043 AC1–AC5, US-048 detay kısmı). Toptancı ve perakendeci aynı sayfa.
// UX kararları:
// - Üstte "← Sifarişlər", numara + durum rozeti, karşı taraf · şube · gönderim zamanı. Toptancı
//   eylemleri başlığın sağında: `submitted` → "Təsdiqlə" (ana; tam onay küçük onay penceresiyle,
//   geri alınamaz, Mimar kararı #115), "Dəyişərək
//   təsdiqlə" (satırlar düzenlenebilir olur), sessiz tehlike "Rədd et" (gerekçe penceresi);
//   `approved` → "Hazırlanır". Düğmeler izin + duruma göre (`orderActions`), yetki sunucuda.
// - Geniş ekranda solda satırlar, sağda yapışkan toplamlar, teslim bilgisi ve durum geçmişi.
// - Değiştirerek onayda satır başına miktar (artırılamaz, US-043 AC4), gerekçe (yalnız değişen
//   satırda), lot ve son kullanma (V13). Hata satırın altında (`STOCK_INSUFFICIENT` satılabilir
//   miktarla, `QTY_NOT_MULTIPLE` katla); hepsi 0 ise "rədd edin" uyarısı ve onay kapalı.
// - F4.5: "Ləğv et" sessiz tehlike düğmesi (perakendeci `submitted`, toptancı `approved` /
//   `preparing`; `orderCancelAllowed`), gerekçe penceresi; gerekçe durum geçmişinde görünür.
// - F4.7: "Sənəd" ikincil düğmesi (onaylı ve sonraki durumlar, `documents.generate`); PDF yeni sekmede.
// - Reddedilen siparişte gerekçe kartı; kısmen onaylanan siparişte "dəyişdirilib" kartı (iki taraf).
// - Yükleniyor iskelet; bulunamadı / kapsam dışı `404` ayrı metin; diğer hata yeniden dene.
import {
  approveErrorLines,
  browseCurrency,
  buildResolveDisputeBody,
  canAssignCourier,
  canResolveDispute,
  createIdempotencyKey,
  canConfirmDelivery,
  carrierDeliveredAllowed,
  deliveryDecisionErrorTarget,
  failedAttemptCancelAllowed,
  manualCarrierCancelAllowed,
  type ApproveEdit,
  buildApproveLines,
  checkApproveForm,
  formatDateTime,
  formatMoney,
  initialApproveEdits,
  orderActions,
  orderCancelAllowed,
  orderDocumentVisible,
  orderLineState,
  orderSide,
  pickLocalizedText,
  reorderVisible,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { useCarrierDelivered } from '../deliveries/api';
import { AssignCourierDialog } from '../deliveries/assign-dialog';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useUnits } from '../products/api';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Button, Card } from '../ui/primitives';
import {
  type Order,
  useApproveOrder,
  useCancelOrder,
  useConfirmDelivery,
  useDisputeOrder,
  useOrder,
  usePrepareOrder,
  useRejectOrder,
  useResolveDispute,
} from './api';
import {
  ApproveDialog,
  CancelDialog,
  CarrierDeliveredDialog,
  ChangedBanner,
  OrderCourierCard,
  OrderDeliveryCard,
  OrderHistoryCard,
  OrderItemsCard,
  OrderTotalsCard,
  RejectDialog,
  RejectedBanner,
} from './order-parts';
import type { OrderSide } from './orders-page';
import {
  AutoConfirmedBadge,
  ConfirmDeliveryDialog,
  DeliveryConfirmCard,
  DisputeDialog,
  OrderDisputeCard,
  OrderProofCard,
  ResolveDisputeDialog,
  useMinuteNow,
} from './delivery-confirm-parts';
import { OrderDocumentButton } from './document-button';
import { ReorderButton } from './reorder-button';
import { OrderStatusBadge } from './status-badge';

export function OrderDetailPage({ side, id }: { side: OrderSide; id: string }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const order = useOrder(businessId, id);
  const units = useUnits();
  const unitText = useMemo(() => {
    const map = new Map(
      (units.data ?? []).map((unit) => [
        unit.code,
        pickLocalizedText(unit.abbreviation, locale) ?? unit.code,
      ]),
    );
    return (code: string) => map.get(code) ?? code;
  }, [units.data, locale]);
  const formatAt = (iso: string) =>
    formatDateTime(iso, locale, { user: shell.me?.timezone ?? null, country: DEFAULT_TIMEZONE });

  const back = (
    <Link
      href={`/${locale}/${side}/orders`}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors duration-200 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
    >
      <span aria-hidden>←</span> {t('detail.back')}
    </Link>
  );

  let body;
  if (order.isError) {
    body =
      order.error instanceof ApiError && order.error.code === 'NOT_FOUND' ? (
        <Card className="px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-900">{t('detail.not_found')}</p>
          <p className="mt-1 text-sm text-slate-500">{t('detail.not_found_hint')}</p>
        </Card>
      ) : (
        <LoadFailed
          onRetry={() => {
            void order.refetch();
          }}
        />
      );
  } else if (order.data === undefined) {
    body = <DetailSkeleton />;
  } else if (orderSide(order.data, businessId) !== side) {
    body = (
      <Card className="px-6 py-14 text-center">
        <p className="text-base font-semibold text-slate-900">{t('detail.not_found')}</p>
      </Card>
    );
  } else {
    body = (
      <LoadedOrder
        key={`${order.data.id}-${order.data.status}`}
        order={order.data}
        side={side}
        businessId={businessId}
        unitText={unitText}
        formatAt={formatAt}
      />
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      {back}
      {body}
    </div>
  );
}

function LoadedOrder({
  order,
  side,
  businessId,
  unitText,
  formatAt,
}: {
  order: Order;
  side: OrderSide;
  businessId: string | undefined;
  unitText: (code: string) => string;
  formatAt: (iso: string) => string;
}) {
  const t = useTranslations('orders');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const shell = useShell();
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const actions = orderActions(side, order.status, permissions);
  // F5.5 K2 = A: dış kargodaki yoldaki sipariş de gerekçeyle iptal edilir.
  // F5.3b-AC4 (#127 notu): kendi kargocuda en az bir "teslim edilemedi" kaydı varsa da iptal edilir.
  const canCancel =
    orderCancelAllowed(side, order.status, permissions) ||
    manualCarrierCancelAllowed(side, order, permissions) ||
    failedAttemptCancelAllowed(side, order, permissions);
  const now = useMinuteNow();
  const canDecideDelivery = canConfirmDelivery(side, order, permissions, now);
  const confirmDelivery = useConfirmDelivery(businessId, order.id);
  const dispute = useDisputeOrder(businessId, order.id);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const decisionError = confirmDelivery.error ?? dispute.error;
  const decisionCode = decisionError instanceof ApiError ? decisionError.code : null;
  // 409 (süre doldu, başkası onayladı): bilgi gösterilir, sayfa onSettled ile yenilenir.
  const decisionConflict =
    decisionCode !== null && deliveryDecisionErrorTarget(decisionCode) === 'refresh';
  const decisionText =
    decisionError === null || decisionConflict ? null : tErrors(decisionCode ?? 'INTERNAL_ERROR');
  // F5.4: itiraz çözümü (toptancı). Anahtar pencere açılışında üretilir, pencere boyunca sabit.
  const canResolve = canResolveDispute(side, order, permissions);
  const resolveDispute = useResolveDispute(businessId, order.id);
  const [resolveKey, setResolveKey] = useState<string | null>(null);
  const resolveCode = resolveDispute.error instanceof ApiError ? resolveDispute.error.code : null;
  const resolveText =
    resolveDispute.error === null ||
    (resolveCode !== null && deliveryDecisionErrorTarget(resolveCode) === 'refresh')
      ? null
      : tErrors(resolveCode ?? 'INTERNAL_ERROR');
  const resolveConflict =
    resolveCode !== null && deliveryDecisionErrorTarget(resolveCode) === 'refresh';
  const canCarrierDeliver = carrierDeliveredAllowed(side, order, permissions);
  const carrierDelivered = useCarrierDelivered(businessId);
  const [markingDelivered, setMarkingDelivered] = useState(false);
  const canDocument = orderDocumentVisible(order.status, permissions, order.approvedAt);
  const canReorder = reorderVisible(side, permissions);
  const courierAction = canAssignCourier(side, order, permissions);
  const [assigning, setAssigning] = useState(false);
  const cancel = useCancelOrder(businessId, order.id);
  const [cancelling, setCancelling] = useState(false);
  const approve = useApproveOrder(businessId, order.id);
  const reject = useRejectOrder(businessId, order.id);
  const prepare = usePrepareOrder(businessId, order.id);
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Müfettiş #115 N1: son gönderimden sonra miktarı değiştirilen satırın sunucu hatası bayattır.
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const [edits, setEdits] = useState<Map<string, ApproveEdit>>(() =>
    initialApproveEdits(order.items),
  );
  const check = checkApproveForm(order.items, edits);
  const busy =
    approve.isPending ||
    reject.isPending ||
    prepare.isPending ||
    cancel.isPending ||
    carrierDelivered.isPending ||
    confirmDelivery.isPending ||
    dispute.isPending ||
    resolveDispute.isPending;
  const approveError = approve.error instanceof ApiError ? approve.error : null;
  const serverErrors = (
    approveError === null ? [] : approveErrorLines(approveError.code, approveError.details)
  ).filter((line) => !touched.has(line.itemId));
  const actionError = approve.error ?? prepare.error;
  const generalError =
    actionError === null
      ? null
      : approveError !== null &&
          approveErrorLines(approveError.code, approveError.details).length > 0
        ? t('approve.error.lines')
        : tErrors(actionError instanceof ApiError ? actionError.code : 'INTERNAL_ERROR');
  const changedCount = order.items.filter((item) => {
    const state = orderLineState(item);
    return state === 'reduced' || state === 'removed';
  }).length;
  const counterparty = side === 'seller' ? order.buyerName : order.sellerName;

  /**
   * Müfettiş #115 M1: tam onay satır hatasıyla (`STOCK_INSUFFICIENT`, `QTY_NOT_MULTIPLE`) düşerse
   * düzenleme kendiliğinden açılır ve satılabilir miktar satırda görünür.
   */
  const submitApprove = (lines: ReturnType<typeof buildApproveLines>) => {
    prepare.reset();
    setTouched(new Set());
    approve.mutate(lines, {
      onSettled: () => {
        setConfirming(false);
      },
      onError: (error) => {
        if (error instanceof ApiError && approveErrorLines(error.code, error.details).length > 0) {
          setEditing(true);
        }
      },
    });
  };

  return (
    <>
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            {t(`${side}.eyebrow`)}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-3xl">
              {t('number', { number: order.number })}
            </h1>
            <OrderStatusBadge status={order.status} />
            {order.autoConfirmed && <AutoConfirmedBadge />}
          </div>
          <p className="text-sm text-slate-500">
            {counterparty ?? t('closed_business')} · {order.branchName} ·{' '}
            <span className="tabular-nums">{formatAt(order.submittedAt)}</span>
          </p>
        </div>
        {(actions.approve ||
          actions.reject ||
          actions.prepare ||
          canCancel ||
          canDocument ||
          canReorder ||
          canCarrierDeliver ||
          courierAction !== null) &&
          !editing && (
            <div
              className="flex flex-col gap-2 sm:flex-row sm:items-start"
              data-testid="order-actions"
            >
              {canReorder && <ReorderButton businessId={businessId} orderId={order.id} />}
              {canDocument && <OrderDocumentButton businessId={businessId} orderId={order.id} />}
              {canCancel && (
                <Button
                  variant="quiet-danger"
                  disabled={busy}
                  onClick={() => {
                    cancel.reset();
                    setCancelling(true);
                  }}
                >
                  {t('actions.cancel')}
                </Button>
              )}
              {actions.reject && (
                <Button
                  variant="quiet-danger"
                  disabled={busy}
                  onClick={() => {
                    reject.reset();
                    setRejecting(true);
                  }}
                >
                  {t('actions.reject')}
                </Button>
              )}
              {actions.approve && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setEditing(true);
                  }}
                >
                  {t('actions.approve_with_changes')}
                </Button>
              )}
              {actions.approve && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    approve.reset();
                    setConfirming(true);
                  }}
                >
                  {t('actions.approve')}
                </Button>
              )}
              {canCarrierDeliver && (
                <Button
                  disabled={busy}
                  data-testid="order-carrier-delivered"
                  onClick={() => {
                    carrierDelivered.reset();
                    setMarkingDelivered(true);
                  }}
                >
                  {t('carrier_delivered.action')}
                </Button>
              )}
              {courierAction !== null && (
                <Button
                  disabled={busy}
                  data-testid="order-assign-courier"
                  onClick={() => {
                    setAssigning(true);
                  }}
                >
                  {t(`delivery.${courierAction === 'assign' ? 'assign' : 'change'}`)}
                </Button>
              )}
              {actions.prepare && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    approve.reset();
                    prepare.mutate();
                  }}
                >
                  {prepare.isPending ? t('busy') : t('actions.prepare')}
                </Button>
              )}
            </div>
          )}
      </header>

      {generalError !== null && !editing && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {generalError}
        </p>
      )}
      {order.rejectReason !== null && <RejectedBanner reason={order.rejectReason} />}
      {changedCount > 0 && <ChangedBanner count={changedCount} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          <OrderItemsCard
            order={order}
            unitText={unitText}
            editing={
              editing
                ? {
                    edits,
                    check,
                    serverErrors,
                    serverCode: approveError?.code ?? null,
                    disabled: busy,
                    onChange: (itemId, edit) => {
                      setTouched((current) => new Set(current).add(itemId));
                      setEdits((current) => new Map(current).set(itemId, edit));
                    },
                  }
                : undefined
            }
          />
          {editing && (
            <Card className="space-y-3 p-5">
              {check.allRemoved && (
                <p role="alert" className="text-sm text-amber-700">
                  {t('approve.all_removed')}
                </p>
              )}
              {generalError !== null && (
                <p role="alert" className="text-sm text-rose-700">
                  {generalError}
                </p>
              )}
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-500">
                  {t('approve.changed', { count: check.changedCount })}
                </p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      approve.reset();
                      setEdits(initialApproveEdits(order.items));
                      setEditing(false);
                    }}
                  >
                    {t('approve.cancel')}
                  </Button>
                  <Button
                    disabled={busy || check.fields.size > 0 || check.allRemoved}
                    onClick={() => {
                      submitApprove(buildApproveLines(order.items, edits));
                    }}
                  >
                    {approve.isPending ? t('busy') : t('approve.submit')}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-6">
          {side === 'buyer' && order.status === 'delivered_pending_confirmation' && (
            <DeliveryConfirmCard
              order={order}
              now={now}
              canAct={canDecideDelivery}
              busy={busy}
              info={decisionConflict}
              error={confirmingDelivery || disputing ? null : decisionText}
              onConfirm={() => {
                confirmDelivery.reset();
                dispute.reset();
                setConfirmingDelivery(true);
              }}
              onDispute={() => {
                confirmDelivery.reset();
                dispute.reset();
                setDisputing(true);
              }}
            />
          )}
          {resolveConflict && resolveKey === null && (
            <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {t('resolve.conflict')}
            </p>
          )}
          <OrderDisputeCard
            order={order}
            formatAt={formatAt}
            canResolve={canResolve && !busy}
            onResolve={() => {
              resolveDispute.reset();
              setResolveKey(createIdempotencyKey());
            }}
          />
          <OrderTotalsCard order={order} />
          <OrderCourierCard order={order} formatAt={formatAt} />
          <OrderProofCard order={order} side={side} formatAt={formatAt} />
          <OrderDeliveryCard order={order} />
          <OrderHistoryCard order={order} formatAt={formatAt} />
        </aside>
      </div>

      {confirming && (
        <ApproveDialog
          busy={approve.isPending}
          onClose={() => {
            setConfirming(false);
          }}
          onConfirm={() => {
            submitApprove(undefined);
          }}
        />
      )}
      {confirmingDelivery && (
        <ConfirmDeliveryDialog
          busy={confirmDelivery.isPending}
          error={confirmDelivery.error === null || decisionConflict ? null : decisionText}
          onClose={() => {
            setConfirmingDelivery(false);
          }}
          onConfirm={() => {
            confirmDelivery.mutate(undefined, {
              onSuccess: () => {
                setConfirmingDelivery(false);
              },
              onError: (error) => {
                if (
                  error instanceof ApiError &&
                  deliveryDecisionErrorTarget(error.code) === 'refresh'
                ) {
                  setConfirmingDelivery(false);
                }
              },
            });
          }}
        />
      )}
      {disputing && (
        <DisputeDialog
          busy={dispute.isPending}
          error={dispute.error === null || decisionConflict ? null : decisionText}
          onClose={() => {
            setDisputing(false);
          }}
          onSubmit={(form, photo) => {
            dispute.mutate(
              { form, photo },
              {
                onSuccess: () => {
                  setDisputing(false);
                },
                onError: (error) => {
                  if (
                    error instanceof ApiError &&
                    deliveryDecisionErrorTarget(error.code) === 'refresh'
                  ) {
                    setDisputing(false);
                  }
                },
              },
            );
          }}
        />
      )}
      {resolveKey !== null && (
        <ResolveDisputeDialog
          order={order}
          unitText={unitText}
          money={(amount) =>
            formatMoney(
              { amount, currency: order.currency },
              locale,
              browseCurrency(order.currency),
            )
          }
          busy={resolveDispute.isPending}
          error={resolveText}
          onClose={() => {
            setResolveKey(null);
          }}
          onSubmit={(form) => {
            resolveDispute.mutate(
              { body: buildResolveDisputeBody(order.items, form), key: resolveKey },
              {
                onSuccess: () => {
                  setResolveKey(null);
                },
                onError: (error) => {
                  // 409: başkası çözdü / durum değişti → pencere kapanır, sayfa onSettled ile yenilenir.
                  if (
                    error instanceof ApiError &&
                    deliveryDecisionErrorTarget(error.code) === 'refresh'
                  ) {
                    setResolveKey(null);
                  }
                },
              },
            );
          }}
        />
      )}
      {assigning && courierAction !== null && (
        <AssignCourierDialog
          businessId={businessId}
          orderId={order.id}
          mode={courierAction}
          onClose={() => {
            setAssigning(false);
          }}
        />
      )}
      {markingDelivered && order.delivery !== null && (
        <CarrierDeliveredDialog
          busy={carrierDelivered.isPending}
          error={
            carrierDelivered.error === null
              ? null
              : tErrors(
                  carrierDelivered.error instanceof ApiError
                    ? carrierDelivered.error.code
                    : 'INTERNAL_ERROR',
                )
          }
          onClose={() => {
            setMarkingDelivered(false);
          }}
          onConfirm={() => {
            const deliveryId = order.delivery?.id;
            if (deliveryId === undefined) return;
            carrierDelivered.mutate(deliveryId, {
              onSuccess: () => {
                setMarkingDelivered(false);
              },
            });
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          side={side}
          busy={cancel.isPending}
          error={
            cancel.error === null
              ? null
              : tErrors(cancel.error instanceof ApiError ? cancel.error.code : 'INTERNAL_ERROR')
          }
          onClose={() => {
            setCancelling(false);
          }}
          onConfirm={(reason) => {
            cancel.mutate(reason, {
              onSuccess: () => {
                setCancelling(false);
              },
            });
          }}
        />
      )}
      {rejecting && (
        <RejectDialog
          busy={reject.isPending}
          error={
            reject.error === null
              ? null
              : tErrors(reject.error instanceof ApiError ? reject.error.code : 'INTERNAL_ERROR')
          }
          onClose={() => {
            setRejecting(false);
          }}
          onConfirm={(reason) => {
            reject.mutate(reason, {
              onSuccess: () => {
                setRejecting(false);
              },
            });
          }}
        />
      )}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      <div className="h-9 w-64 animate-pulse rounded-xl bg-slate-100" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
        <div className="h-56 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      </div>
    </div>
  );
}
