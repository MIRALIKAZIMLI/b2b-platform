// Sipariş detayı parçaları — mobil (F4.6c; web `order-parts.tsx` karşılığı). Saf görünüm: veri ve
// karar `order-detail-screen.tsx`'te, kural `@b2b/shared` `order-view.ts` ve `order-state.ts`'te.
import {
  type ApproveEdit,
  type ApproveFormCheck,
  asOrderStatus,
  browseCurrency,
  formatMoney,
  formatOrderQty,
  orderLineState,
  pickLocalizedText,
} from '@b2b/shared';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius, space, softShadow } from '../../lib/theme';
import type { Order, OrderItem } from './api';
import { lineFieldError, lineQtyError, type Message } from './order-state';
import { ErrorLine, Primary, Secondary, ui } from './order-ui';
import { OrderStatusBadge } from './status-badge';

function money(amount: string, currency: string, lang: string): string {
  return formatMoney({ amount, currency }, lang, browseCurrency(currency));
}

function percent(value: string): string | null {
  const text = formatOrderQty(value);
  return text === '0' ? null : `${text}%`;
}

function useMessage() {
  const { t } = useTranslation();
  return (message: Message | null): string | undefined =>
    message === null ? undefined : t(message.key, message.params ?? {});
}

// ---------------------------------------------------------------- satırlar

export interface LineEditing {
  readonly edits: ReadonlyMap<string, ApproveEdit>;
  readonly check: ApproveFormCheck;
  /** Son onay isteğinin hatası (satır hataları buradan, `order-state.ts` `lineQtyError`). */
  readonly error: unknown;
  readonly touched: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onChange: (itemId: string, edit: ApproveEdit) => void;
}

/** Satırlar: istenen / onaylanan miktar (Müfettiş #114: boş ≠ 0), fiyat, indirim, KDV, tutar. */
export function OrderItemsCard({
  order,
  unitText,
  editing,
}: {
  readonly order: Order;
  readonly unitText: (code: string) => string;
  readonly editing: LineEditing | undefined;
}) {
  const { t } = useTranslation();
  return (
    <View style={ui.card} testID="order-items">
      <Text style={ui.cardTitle}>{t('orders.detail.items', { count: order.items.length })}</Text>
      {editing !== undefined && <Text style={styles.hint}>{t('orders.approve.edit_hint')}</Text>}
      {order.items.map((item, index) => (
        <View key={item.id} style={index > 0 && styles.divider}>
          <OrderItemRow
            item={item}
            currency={order.currency}
            unitText={unitText}
            editing={editing}
          />
        </View>
      ))}
    </View>
  );
}

function OrderItemRow({
  item,
  currency,
  unitText,
  editing,
}: {
  readonly item: OrderItem;
  readonly currency: string;
  readonly unitText: (code: string) => string;
  readonly editing: LineEditing | undefined;
}) {
  const { t, i18n } = useTranslation();
  const state = orderLineState(item);
  const unit = unitText(item.unitCode);
  const name = pickLocalizedText(item.name, i18n.language) ?? '';
  const tier = percent(item.tierDiscountPercent);
  const branch = percent(item.branchDiscountPercent);
  const facts = [
    `${money(item.unitPrice, currency, i18n.language)} / ${unit}`,
    tier === null ? null : t('orders.line.tier_discount', { percent: tier }),
    branch === null ? null : t('orders.line.branch_discount', { percent: branch }),
    t('orders.line.vat', { rate: formatOrderQty(item.vatRate) }),
  ].filter((text): text is string => text !== null);
  const ordered = `${formatOrderQty(item.qtyOrdered)} ${unit}`;
  const changed = state === 'reduced' || state === 'removed';
  return (
    <View style={styles.line} testID={`order-item-${state}`}>
      <Text style={[styles.lineName, state === 'removed' && styles.struck]}>{name}</Text>
      <Text style={styles.lineFacts}>{facts.join(' · ')}</Text>
      {item.changeReason !== null && (
        <Text style={styles.reason} testID="order-item-reason">
          {t('orders.line.reason', { reason: item.changeReason })}
        </Text>
      )}
      {(item.lotNo !== null || item.expiryDate !== null) && (
        <Text style={styles.lineFacts}>
          {[
            item.lotNo === null ? null : t('orders.line.lot', { lot: item.lotNo }),
            item.expiryDate === null ? null : t('orders.line.expiry', { date: item.expiryDate }),
          ]
            .filter((text): text is string => text !== null)
            .join(' · ')}
        </Text>
      )}
      {editing === undefined ? (
        <View style={styles.qtyRow}>
          <Text style={styles.qty} testID="order-item-qty">
            {changed ? (
              <>
                <Text style={styles.struck}>{ordered}</Text>{' '}
                <Text style={styles.qtyStrong}>
                  {state === 'removed'
                    ? t('orders.line.removed')
                    : `${formatOrderQty(item.qtyApproved ?? '0')} ${unit}`}
                </Text>
              </>
            ) : (
              ordered
            )}
          </Text>
          {/* `line_total` sipariş anındaki tutardır; değişen satırda üstü çizili, güncel tutar
              sipariş toplamında (istemci para hesaplamaz; web F4.6b ile aynı). */}
          <Text style={[styles.lineTotal, changed && styles.struck]} testID="order-item-total">
            {money(item.lineTotal, currency, i18n.language)}
          </Text>
        </View>
      ) : (
        <LineEditor item={item} unit={unit} editing={editing} />
      )}
      {/* F5.4: itiraz kabulünde düzeltilen satır (web ile aynı). */}
      {item.qtyDelivered !== null && (
        <Text style={styles.delivered} testID="order-item-delivered">
          {t('orders.line.delivered', { qty: `${formatOrderQty(item.qtyDelivered)} ${unit}` })}
        </Text>
      )}
    </View>
  );
}

function LineEditor({
  item,
  unit,
  editing,
}: {
  readonly item: OrderItem;
  readonly unit: string;
  readonly editing: LineEditing;
}) {
  const { t } = useTranslation();
  const message = useMessage();
  const edit = editing.edits.get(item.id);
  if (edit === undefined) return null;
  const qtyError = message(
    lineQtyError({
      itemId: item.id,
      unit,
      check: editing.check,
      error: editing.error,
      touched: editing.touched,
    }),
  );
  const changed = edit.qty.trim() !== formatOrderQty(item.qtyOrdered);
  const set = (patch: Partial<ApproveEdit>) => {
    editing.onChange(item.id, { ...edit, ...patch });
  };
  return (
    <View style={styles.editor} testID="order-item-editor">
      <Field
        label={t('orders.approve.qty', { ordered: formatOrderQty(item.qtyOrdered), unit })}
        error={qtyError}
      >
        <TextInput
          value={edit.qty}
          editable={!editing.disabled}
          keyboardType="decimal-pad"
          onChangeText={(qty) => {
            set({ qty });
          }}
          style={[styles.input, qtyError !== undefined && styles.inputError]}
          accessibilityLabel={t('orders.approve.qty', {
            ordered: formatOrderQty(item.qtyOrdered),
            unit,
          })}
          testID={`approve-qty-${item.id}`}
        />
      </Field>
      {changed && (
        <Field
          label={t('orders.approve.reason')}
          error={message(lineFieldError(editing.check, item.id, 'reason'))}
        >
          <TextInput
            value={edit.reason}
            editable={!editing.disabled}
            maxLength={500}
            placeholder={t('orders.approve.reason_placeholder')}
            placeholderTextColor={colors.textSubtle}
            onChangeText={(reason) => {
              set({ reason });
            }}
            style={styles.input}
            accessibilityLabel={t('orders.approve.reason')}
          />
        </Field>
      )}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Field
            label={t('orders.approve.lot')}
            error={message(lineFieldError(editing.check, item.id, 'lotNo'))}
          >
            <TextInput
              value={edit.lotNo}
              editable={!editing.disabled}
              maxLength={64}
              autoCapitalize="characters"
              onChangeText={(lotNo) => {
                set({ lotNo });
              }}
              style={styles.input}
              accessibilityLabel={t('orders.approve.lot')}
            />
          </Field>
        </View>
        <View style={styles.flex}>
          <Field
            label={t('orders.approve.expiry')}
            error={message(lineFieldError(editing.check, item.id, 'expiryDate'))}
          >
            <TextInput
              value={edit.expiryDate}
              editable={!editing.disabled}
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              placeholder={t('orders.mobile.date_placeholder')}
              placeholderTextColor={colors.textSubtle}
              onChangeText={(expiryDate) => {
                set({ expiryDate: expiryDate.trim() });
              }}
              style={styles.input}
              accessibilityLabel={t('orders.approve.expiry')}
            />
          </Field>
        </View>
      </View>
    </View>
  );
}

function Field({
  label,
  error,
  children,
}: {
  readonly label: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error !== undefined && (
        <Text style={styles.fieldError} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- yan kartlar

export function OrderTotalsCard({ order }: { readonly order: Order }) {
  const { t, i18n } = useTranslation();
  const rows: [string, string][] = [
    [t('orders.totals.subtotal'), order.subtotal],
    [t('orders.totals.discount'), order.discountTotal],
    [t('orders.totals.vat'), order.vatTotal],
  ];
  return (
    <View style={ui.card}>
      <Text style={ui.cardTitle}>{t('orders.totals.title')}</Text>
      {rows.map(([label, amount]) => (
        <View key={label} style={styles.totalRow}>
          <Text style={styles.totalLabel}>{label}</Text>
          <Text style={styles.totalValue}>{money(amount, order.currency, i18n.language)}</Text>
        </View>
      ))}
      <View style={[styles.totalRow, styles.grand]}>
        <Text style={styles.grandLabel}>{t('orders.totals.total')}</Text>
        <Text style={styles.grandValue} testID="order-total">
          {money(order.total, order.currency, i18n.language)}
        </Text>
      </View>
      <Text style={styles.hint}>
        {order.vatIncluded ? t('orders.totals.vat_included') : t('orders.totals.vat_excluded')} ·{' '}
        {t('orders.totals.payment_term', { days: order.paymentTermDays })}
      </Text>
    </View>
  );
}

/** 🔒 Teslim bilgisi (yalnız taraflara; arşivlenen perakendecide iletişim boş). */
export function OrderDeliveryCard({ order }: { readonly order: Order }) {
  const { t } = useTranslation();
  const snapshot = order.deliverySnapshot;
  const contact = [snapshot.contactName, snapshot.contactPhone].filter(Boolean).join(' · ');
  return (
    <View style={ui.card}>
      <Text style={ui.cardTitle}>{t('orders.delivery.title')}</Text>
      <Text style={styles.strong}>{snapshot.branchName}</Text>
      <Text style={styles.body}>{snapshot.addressLine}</Text>
      {contact !== '' && <Text style={styles.body}>{contact}</Text>}
      {order.delivery !== null && (
        <View style={styles.deliveryRow} testID="order-delivery-row">
          {order.delivery.provider === 'manual_carrier' ? (
            // F5.5 K1 = A: dış kargo firması ve takip no (yalnız gösterim; seçilip kopyalanabilir).
            <Text style={styles.hint} selectable testID="order-carrier">
              {t('orders.delivery.carrier_title')}: {order.delivery.carrierName}
              {'\n'}
              {t('orders.delivery.tracking_no')} {order.delivery.trackingNo}
            </Text>
          ) : (
            <Text style={styles.hint}>
              {t('orders.delivery.courier')}:{' '}
              {order.delivery.courierName ?? t('orders.delivery.no_courier')}
            </Text>
          )}
          <Text style={styles.strong}>{t(`deliveries.status.${order.delivery.status}`)}</Text>
        </View>
      )}
    </View>
  );
}

/** Durum geçmişi: en eski üstte; işlemi yapan taraf (kişi adı yok, F4.6a). */
export function OrderHistoryCard({
  order,
  formatAt,
}: {
  readonly order: Order;
  readonly formatAt: (iso: string) => string;
}) {
  const { t } = useTranslation();
  return (
    <View style={ui.card} testID="order-history">
      <Text style={ui.cardTitle}>{t('orders.history.title')}</Text>
      <View style={styles.timeline}>
        {order.history.map((entry) => {
          const status = asOrderStatus(entry.to);
          return (
            <View key={`${entry.to}-${entry.at}`} style={styles.event}>
              <View style={styles.eventDot} />
              <View style={styles.eventBody}>
                <View style={styles.eventHead}>
                  {status !== null && <OrderStatusBadge status={status} />}
                  <Text style={styles.hint}>{t(`orders.history.actor.${entry.actor}`)}</Text>
                </View>
                <Text style={styles.eventAt}>{formatAt(entry.at)}</Text>
                {entry.note !== null && <Text style={styles.body}>{entry.note}</Text>}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Red gerekçesi (US-043 AC3): iki tarafa da görünür. */
export function RejectedBanner({ reason }: { readonly reason: string }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.banner, styles.bannerDanger]} testID="order-rejected">
      <Text style={[styles.bannerTitle, { color: colors.danger }]}>
        {t('orders.rejected.title')}
      </Text>
      <Text style={styles.body}>{reason}</Text>
    </View>
  );
}

/** Kısmi onay özeti (US-043 AC2): "değişti" uyarısı (iki taraf). */
export function ChangedBanner({ count }: { readonly count: number }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.banner, styles.bannerWarning]} testID="order-changed">
      <Text style={[styles.bannerTitle, { color: colors.warningText }]}>
        {t('orders.changed.title', { count })}
      </Text>
      <Text style={styles.body}>{t('orders.changed.body')}</Text>
    </View>
  );
}

// ---------------------------------------------------------------- alttan açılan sayfalar

export function Sheet({
  onClose,
  closeLabel,
  children,
  testID,
}: {
  readonly onClose: () => void;
  readonly closeLabel: string;
  readonly children: ReactNode;
  readonly testID: string;
}) {
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={closeLabel} />
        <View style={styles.sheet} testID={testID}>
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Tam onay geri alınamaz (stok ayrılır, perakendeciye bildirim gider): kısa onay (Mimar, #115). */
export function ApproveSheet({
  busy,
  onClose,
  onConfirm,
}: {
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      onClose={onClose}
      closeLabel={t('orders.approve_confirm.cancel')}
      testID="order-approve-sheet"
    >
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {t('orders.approve_confirm.title')}
      </Text>
      <Text style={styles.body}>{t('orders.approve_confirm.body')}</Text>
      <Primary
        label={t('orders.approve_confirm.confirm')}
        busy={busy}
        onPress={onConfirm}
        testID="order-approve-confirm"
      />
      <Secondary label={t('orders.approve_confirm.cancel')} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}

/** Red (US-043 AC3): gerekçe boşken düğme kapalı. */
export function RejectSheet(props: {
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (reason: string) => void;
}) {
  return <ReasonSheet kind="reject" {...props} />;
}

/** F4.5: iptal gerekçesi (metin tarafa göre: perakendeci / toptancı). */
export function CancelSheet({
  side,
  ...props
}: {
  readonly side: 'seller' | 'buyer';
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (reason: string) => void;
}) {
  return <ReasonSheet kind="cancel" body={`orders.cancel.body_${side}`} {...props} />;
}

function ReasonSheet({
  kind,
  body,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  readonly kind: 'reject' | 'cancel';
  readonly body?: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const close = t(kind === 'reject' ? 'orders.reject.cancel' : 'orders.cancel.close');
  return (
    <Sheet onClose={onClose} closeLabel={close} testID={`order-${kind}-sheet`}>
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {t(`orders.${kind}.title`)}
      </Text>
      <Text style={styles.body}>{t(body ?? 'orders.reject.body')}</Text>
      <Text style={styles.label}>{t(`orders.${kind}.reason`)}</Text>
      <TextInput
        multiline
        autoFocus
        maxLength={500}
        value={reason}
        onChangeText={setReason}
        accessibilityLabel={t(`orders.${kind}.reason`)}
        style={styles.note}
        testID={`order-${kind}-reason`}
      />
      {error !== null && <ErrorLine text={error} />}
      <Primary
        label={t(`orders.${kind}.confirm`)}
        tone="danger"
        busy={busy}
        disabled={reason.trim() === ''}
        onPress={() => {
          onConfirm(reason);
        }}
        testID={`order-${kind}-confirm`}
      />
      <Secondary label={close} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  divider: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  line: { gap: space.xs },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineFacts: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  reason: { fontSize: 12, lineHeight: 17, color: colors.warningText },
  struck: { color: colors.textSubtle, textDecorationLine: 'line-through' },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
    marginTop: space.xs,
  },
  qty: { flex: 1, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  delivered: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warningText,
    fontVariant: ['tabular-nums'],
  },
  qtyStrong: { fontWeight: '700', color: colors.text },
  lineTotal: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  editor: {
    gap: space.md,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
  },
  pair: { flexDirection: 'row', gap: space.md },
  field: { gap: space.xs },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontSize: 15,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  fieldError: { fontSize: 12, lineHeight: 17, color: colors.danger, fontWeight: '500' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  totalLabel: { fontSize: 14, color: colors.textMuted },
  totalValue: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  grand: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  grandLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  grandValue: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  deliveryRow: { marginTop: space.sm, gap: 2 },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  timeline: { gap: space.lg, paddingLeft: space.xs },
  event: { flexDirection: 'row', gap: space.md },
  eventDot: {
    width: 10,
    height: 10,
    marginTop: 6,
    borderRadius: 5,
    backgroundColor: colors.accent,
  },
  eventBody: { flex: 1, gap: 2 },
  eventHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  eventAt: { fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  banner: { gap: space.xs, padding: space.lg, borderRadius: radius.xl },
  bannerDanger: { backgroundColor: colors.dangerSoft },
  bannerWarning: { backgroundColor: colors.warningSoft },
  bannerTitle: { fontSize: 14, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: colors.backdrop },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...softShadow(3),
  },
  sheetContent: { padding: space.xl, paddingBottom: space.xxl, gap: space.md },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  note: {
    minHeight: 110,
    textAlignVertical: 'top',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: space.md,
    fontSize: 15,
    color: colors.text,
  },
});
