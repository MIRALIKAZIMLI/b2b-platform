// Sipariş detayı — mobil (F4.6c; US-043 AC1–AC5, US-048 detay kısmı; web F4.6b
// `order-detail-page.tsx` karşılığı). Toptancı ve perakendeci aynı ekran. UX kararları:
// - Üstte geri, numara + durum rozeti, karşı taraf · şube · gönderim zamanı.
// - Toptancı eylemleri başlığın altında tam genişlik: `submitted` → "Təsdiqlə" (ana; tam onay alttan
//   açılan onay sayfasıyla, geri alınamaz, Mimar kararı #115), "Dəyişərək təsdiqlə" (satırlar
//   düzenlenebilir olur), sessiz tehlike "Rədd et" (gerekçe sayfası); `approved` → "Hazırlanır".
//   Düğmeler izin + duruma göre (`orderActions`), yetki sunucuda.
// - F4.5: en altta sessiz tehlike "Ləğv et" (perakendeci `submitted`, toptancı `approved` /
//   `preparing`; `orderCancelAllowed`), gerekçe sayfası; gerekçe durum geçmişinde görünür.
// - F4.7: "Sənəd (PDF)" ikincil düğmesi (onaylı ve sonraki durumlar, `documents.generate`); PDF
//   sistem görüntüleyicisinde açılır.
// - Tek sütun kartlar: (red / değişti şeridi) → satırlar → toplamlar → teslim → durum geçmişi.
// - Değiştirerek onayda her satırın altında miktar (artırılamaz), gerekçe (yalnız değişen satırda),
//   lot ve son kullanma; hata satırda (`STOCK_INSUFFICIENT` satılabilir miktarla). Altta yapışık
//   çubuk: değişen satır sayısı, "İmtina", "Təsdiqlə"; hepsi 0 ise "rədd edin" uyarısı.
// - Tam onay satır hatasıyla düşerse düzenleme kendiliğinden açılır (Müfettiş #115 M1).
// - Aşağı çekince yenilenir. Bulunamadı / kapsam dışı ayrı metin; diğer hata yeniden dene.
import {
  type ApproveEdit,
  type ApproveLineBody,
  buildApproveLines,
  canConfirmDelivery,
  checkApproveForm,
  formatDateTime,
  initialApproveEdits,
  orderActions,
  failedAttemptCancelAllowed,
  orderCancelAllowed,
  orderDocumentVisible,
  orderLineState,
  pickLocalizedText,
  reorderVisible,
} from '@b2b/shared';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, softShadow, space } from '../../lib/theme';
import { useUnits } from '../inventory/queries';
import { useShell } from '../shell/use-shell';
import type { Order } from './api';
import {
  AutoConfirmedChip,
  ConfirmDeliverySheet,
  DeliveryConfirmCard,
  DisputeSheet,
  OrderDisputeCard,
  OrderProofCard,
  useMinuteNow,
} from './delivery-confirm-parts';
import { OrderDocumentButton } from './document-button';
import { ReorderButton } from './reorder-button';
import {
  ApproveSheet,
  ChangedBanner,
  OrderDeliveryCard,
  OrderHistoryCard,
  OrderItemsCard,
  OrderTotalsCard,
  CancelSheet,
  RejectedBanner,
  RejectSheet,
} from './order-parts';
import {
  canSubmitApprove,
  deliveryDecisionState,
  type OrderSide,
  orderActionError,
  orderDetailState,
  orderErrorCode,
  opensEditorOnError,
} from './order-state';
import { BackLink, ErrorLine, InfoCard, Primary, Secondary, ui } from './order-ui';
import { COUNTRY_TIMEZONE } from './orders-screen';
import { useDeliveryDecisions, useOrder, useOrderDecisions } from './queries';
import { OrderStatusBadge } from './status-badge';

export function OrderDetailScreen({ side }: { readonly side: OrderSide }) {
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const order = useOrder(businessId, params.id);
  const units = useUnits();
  const unitText = useMemo(() => {
    const map = new Map(
      (units.data ?? []).map((unit) => [
        unit.code,
        pickLocalizedText(unit.abbreviation, i18n.language) ?? unit.code,
      ]),
    );
    return (code: string) => map.get(code) ?? code;
  }, [units.data, i18n.language]);
  const formatAt = (iso: string) =>
    formatDateTime(iso, i18n.language, {
      user: shell.me?.timezone ?? null,
      business: null,
      country: COUNTRY_TIMEZONE,
    });
  const state = orderDetailState({ order: order.data, error: order.error, businessId, side });

  if (state === 'ready' && order.data !== undefined) {
    return (
      <LoadedOrder
        key={`${order.data.id}-${order.data.status}`}
        order={order.data}
        side={side}
        businessId={businessId}
        unitText={unitText}
        formatAt={formatAt}
        refreshing={order.isRefetching}
        refetchError={order.isRefetchError ? order.error : null}
        onRefresh={() => {
          void order.refetch();
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="order-detail">
        <BackLink fallback="/orders" />
        {state === 'loading' && <ActivityIndicator style={styles.loader} />}
        {state === 'not_found' && (
          <InfoCard
            title={t('orders.detail.not_found')}
            body={t('orders.detail.not_found_hint')}
            testID="order-not-found"
          />
        )}
        {state === 'error' && (
          <InfoCard
            tone="error"
            body={t(`errors.${orderErrorCode(order.error)}`)}
            action={{
              label: t('browse.mobile.retry'),
              onPress: () => {
                void order.refetch();
              },
            }}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function LoadedOrder({
  order,
  side,
  businessId,
  unitText,
  formatAt,
  refreshing,
  refetchError,
  onRefresh,
}: {
  readonly order: Order;
  readonly side: OrderSide;
  readonly businessId: string | undefined;
  readonly unitText: (code: string) => string;
  readonly formatAt: (iso: string) => string;
  readonly refreshing: boolean;
  readonly refetchError: unknown;
  readonly onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const shell = useShell();
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const actions = orderActions(side, order.status, permissions);
  // F5.3b-AC4: kendi kargocuda en az bir "teslim edilemedi" kaydı varsa toptancı da iptal edebilir.
  const canCancel =
    orderCancelAllowed(side, order.status, permissions) ||
    failedAttemptCancelAllowed(side, order, permissions);
  const now = useMinuteNow();
  const canDecideDelivery = canConfirmDelivery(side, order, permissions, now);
  const { confirm: confirmDelivery, dispute } = useDeliveryDecisions(businessId, order.id);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const decision = deliveryDecisionState(confirmDelivery.error ?? dispute.error, refetchError);
  const decisionText = decision.message === null ? null : t(decision.message.key);
  const canDocument = orderDocumentVisible(order.status, permissions, order.approvedAt);
  const canReorder = reorderVisible(side, permissions);
  const { approve, reject, prepare, cancel } = useOrderDecisions(businessId, order.id);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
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
    confirmDelivery.isPending ||
    dispute.isPending;
  const general = orderActionError(approve.error ?? prepare.error);
  const generalText = general === null ? null : t(general.key, general.params ?? {});
  const changedCount = order.items.filter((item) => {
    const lineState = orderLineState(item);
    return lineState === 'reduced' || lineState === 'removed';
  }).length;
  const counterparty = side === 'seller' ? order.buyerName : order.sellerName;

  const submitApprove = (lines: ApproveLineBody[] | undefined) => {
    prepare.reset();
    setTouched(new Set());
    approve.mutate(lines, {
      onSettled: () => {
        setConfirming(false);
      },
      onError: (error) => {
        if (opensEditorOnError(error)) setEditing(true);
      },
    });
  };

  const cancelEditing = () => {
    approve.reset();
    setEdits(initialApproveEdits(order.items));
    setTouched(new Set());
    setEditing(false);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing && !busy} onRefresh={onRefresh} />}
          testID="order-detail"
        >
          <BackLink fallback="/orders" />
          <View style={styles.header}>
            <Text style={ui.eyebrow}>{t(`orders.${side}.eyebrow`)}</Text>
            <Text style={styles.number} accessibilityRole="header">
              {t('orders.number', { number: order.number })}
            </Text>
            <OrderStatusBadge status={order.status} />
            {order.autoConfirmed && <AutoConfirmedChip />}
            <Text style={ui.meta}>
              {counterparty ?? t('orders.closed_business')} · {order.branchName} ·{' '}
              {formatAt(order.submittedAt)}
            </Text>
          </View>

          {(actions.approve ||
            actions.reject ||
            actions.prepare ||
            canCancel ||
            canDocument ||
            canReorder) &&
            !editing && (
              <View style={styles.actions} testID="order-actions">
                {actions.approve && (
                  <Primary
                    label={t('orders.actions.approve')}
                    disabled={busy}
                    onPress={() => {
                      approve.reset();
                      setConfirming(true);
                    }}
                    testID="order-approve"
                  />
                )}
                {actions.approve && (
                  <Secondary
                    label={t('orders.actions.approve_with_changes')}
                    disabled={busy}
                    onPress={() => {
                      setEditing(true);
                    }}
                    testID="order-approve-with-changes"
                  />
                )}
                {actions.reject && (
                  <Secondary
                    label={t('orders.actions.reject')}
                    tone="danger"
                    disabled={busy}
                    onPress={() => {
                      reject.reset();
                      setRejecting(true);
                    }}
                    testID="order-reject"
                  />
                )}
                {actions.prepare && (
                  <Primary
                    label={t('orders.actions.prepare')}
                    busy={prepare.isPending}
                    disabled={busy}
                    onPress={() => {
                      approve.reset();
                      prepare.mutate();
                    }}
                    testID="order-prepare"
                  />
                )}
                {canReorder && <ReorderButton businessId={businessId} orderId={order.id} />}
                {canDocument && <OrderDocumentButton businessId={businessId} orderId={order.id} />}
                {canCancel && (
                  <Secondary
                    label={t('orders.actions.cancel')}
                    tone="danger"
                    disabled={busy}
                    onPress={() => {
                      cancel.reset();
                      setCancelling(true);
                    }}
                    testID="order-cancel"
                  />
                )}
              </View>
            )}

          {generalText !== null && !editing && <ErrorLine text={generalText} />}
          {order.rejectReason !== null && <RejectedBanner reason={order.rejectReason} />}
          {changedCount > 0 && <ChangedBanner count={changedCount} />}

          {side === 'buyer' && order.status === 'delivered_pending_confirmation' && (
            <DeliveryConfirmCard
              order={order}
              now={now}
              canAct={canDecideDelivery}
              busy={busy}
              offline={decision.offline}
              conflict={decision.conflict}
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
          <OrderDisputeCard order={order} formatAt={formatAt} />
          <OrderItemsCard
            order={order}
            unitText={unitText}
            editing={
              editing
                ? {
                    edits,
                    check,
                    error: approve.error,
                    touched,
                    disabled: busy,
                    onChange: (itemId, edit) => {
                      setTouched((current) => new Set(current).add(itemId));
                      setEdits((current) => new Map(current).set(itemId, edit));
                    },
                  }
                : undefined
            }
          />
          <OrderTotalsCard order={order} />
          <OrderDeliveryCard order={order} />
          <OrderProofCard order={order} side={side} formatAt={formatAt} />
          <OrderHistoryCard order={order} formatAt={formatAt} />
        </ScrollView>

        {editing && (
          <View style={styles.bar} testID="order-approve-bar">
            {check.allRemoved && (
              <Text style={styles.warning} accessibilityRole="alert">
                {t('orders.approve.all_removed')}
              </Text>
            )}
            {generalText !== null && <ErrorLine text={generalText} />}
            <Text style={ui.meta}>
              {t('orders.approve.changed', { count: check.changedCount })}
            </Text>
            <View style={styles.barButtons}>
              <View style={styles.flex}>
                <Secondary
                  label={t('orders.approve.cancel')}
                  disabled={busy}
                  onPress={cancelEditing}
                />
              </View>
              <View style={styles.flex}>
                <Primary
                  label={t('orders.approve.submit')}
                  busy={approve.isPending}
                  disabled={!canSubmitApprove(check, busy)}
                  onPress={() => {
                    submitApprove(buildApproveLines(order.items, edits));
                  }}
                  testID="order-approve-submit"
                />
              </View>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {confirming && (
        <ApproveSheet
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
        <ConfirmDeliverySheet
          busy={confirmDelivery.isPending}
          error={
            decision.conflict ? null : decision.offline ? t('orders.confirm.offline') : decisionText
          }
          onClose={() => {
            setConfirmingDelivery(false);
          }}
          onConfirm={() => {
            confirmDelivery.mutate(undefined, {
              onSuccess: () => {
                setConfirmingDelivery(false);
              },
              onError: () => {
                // 409: bilgi kartta görünür, sayfa kapanır ve sipariş yenilenir.
                setConfirmingDelivery(false);
              },
            });
          }}
        />
      )}
      {disputing && (
        <DisputeSheet
          busy={dispute.isPending}
          error={
            decision.conflict ? null : decision.offline ? t('orders.confirm.offline') : decisionText
          }
          onClose={() => {
            setDisputing(false);
          }}
          onSubmit={(form, photoUri) => {
            dispute.mutate(
              { form, photoUri },
              {
                onSuccess: () => {
                  setDisputing(false);
                },
                onError: (error) => {
                  if (deliveryDecisionState(error, null).conflict) setDisputing(false);
                },
              },
            );
          }}
        />
      )}
      {cancelling && (
        <CancelSheet
          side={side}
          busy={cancel.isPending}
          error={cancel.error === null ? null : t(`errors.${orderErrorCode(cancel.error)}`)}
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
        <RejectSheet
          busy={reject.isPending}
          error={reject.error === null ? null : t(`errors.${orderErrorCode(reject.error)}`)}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl * 2 },
  loader: { marginTop: space.xl },
  header: { gap: space.sm },
  number: { fontSize: 26, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  actions: { gap: space.sm },
  bar: {
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(3),
  },
  barButtons: { flexDirection: 'row', gap: space.md },
  warning: { fontSize: 13, lineHeight: 18, color: colors.warningText, fontWeight: '500' },
});
