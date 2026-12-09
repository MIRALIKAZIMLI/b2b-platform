// Sepet gönderimi ve şube onayı — mobil (F4.2b; US-041 AC1–AC4, US-042 AC3–AC4, US-006 AC4; V6;
// web `cart-submit.tsx` karşılığı). UX kararları:
// - Gönderim kartı özetin altında; tek birincil düğme (≥48 pt), metin kurala göre "Sifarişi
//   göndər" / "Təsdiqə göndər" (K1 = A). Sipariş olmayacak gruplar düğmenin üstünde amber satır.
// - Onay bekleyen sepet: başlıkta indigo şerit (kim, ne zaman). Onaylayıcıya "Təsdiqlə və göndər" ve
//   "Geri göndər" (alttan açılan not sayfası, not zorunlu); çalışana yalnız şerit.
// - Geri gönderilen sepet: amber şeritte not. Sonuç kartı listenin üstünde (sepet boşalsa da).
// - F4.6c: sonuçtaki sipariş satırı sipariş detayını açar (web F4.6b ile aynı).
// - Hata kartta; VÖEN / şube adresi eksikse çözüm ekranına giden ikincil düğme.
// - Kararlar `@b2b/shared` `cart-submit.ts` (web ile aynı). Mobilde ICU çoğulu yok.
import {
  browseCurrency,
  CART_RETURN_NOTE_MAX,
  type CartResultView,
  type CartSubmitMode,
  cartHeldGroupCount,
  cartReturnNoteValid,
  cartSubmitFix,
  formatMoney,
} from '@b2b/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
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
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import type { Cart } from './api';
import { cartErrorCode } from './cart-state';

function SubmitError({ error }: { readonly error: unknown }) {
  const { t } = useTranslation();
  const router = useRouter();
  const code = cartErrorCode(error);
  const fix = cartSubmitFix(code);
  return (
    <View style={styles.errorBox} accessibilityRole="alert" testID="cart-submit-error">
      <Text style={styles.errorText}>{t(`errors.${code}`)}</Text>
      {fix !== null && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.push(fix === 'business_profile' ? '/business-profile' : '/branches');
          }}
          style={({ pressed: isPressed }) => [styles.fix, isPressed && pressed]}
        >
          <Text style={styles.fixText}>{t(`cart.submit.fix.${fix}`)} →</Text>
        </Pressable>
      )}
    </View>
  );
}

function Primary({
  label,
  disabled,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed: isPressed }) => [
        styles.primary,
        disabled && styles.disabled,
        isPressed && pressed,
      ]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

function Secondary({
  label,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed: isPressed }) => [
        styles.secondary,
        disabled && styles.disabled,
        isPressed && pressed,
      ]}
    >
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

export function SubmitPanel({
  cart,
  mode,
  busy,
  error,
  onSubmit,
  onApprove,
  onReturn,
}: {
  readonly cart: Cart;
  readonly mode: CartSubmitMode;
  readonly busy: boolean;
  readonly error: unknown;
  readonly onSubmit: () => void;
  readonly onApprove: () => void;
  readonly onReturn: () => void;
}) {
  const { t } = useTranslation();
  if (mode === 'none' || mode === 'waiting') return null;
  const held = cartHeldGroupCount(cart.groups);
  const hint =
    mode === 'request_approval'
      ? t('cart.submit.hint_approval')
      : mode === 'approve'
        ? t('cart.approval.hint')
        : t('cart.submit.hint_send');
  return (
    <View style={styles.panel} testID="cart-submit-panel">
      <Text style={styles.hint}>{hint}</Text>
      {held > 0 && (
        <View style={styles.held}>
          <Text style={styles.heldText}>{t('cart.submit.held', { count: held })}</Text>
        </View>
      )}
      {error !== null && error !== undefined && <SubmitError error={error} />}
      {mode === 'approve' ? (
        <>
          <Primary
            label={busy ? t('cart.submit.sending') : t('cart.approval.approve')}
            disabled={busy}
            onPress={onApprove}
            testID="cart-approve"
          />
          <Secondary label={t('cart.approval.return')} disabled={busy} onPress={onReturn} />
        </>
      ) : (
        <Primary
          label={
            busy
              ? t('cart.submit.sending')
              : mode === 'request_approval'
                ? t('cart.submit.request_approval')
                : t('cart.submit.send')
          }
          disabled={busy}
          onPress={onSubmit}
          testID="cart-submit"
        />
      )}
    </View>
  );
}

export function PendingBanner({
  cart,
  approver,
  formatAt,
}: {
  readonly cart: Cart;
  readonly approver: boolean;
  readonly formatAt: (iso: string) => string;
}) {
  const { t } = useTranslation();
  const by = cart.submittedBy;
  const at = cart.submittedAt;
  const text =
    by === null || at === null
      ? t('cart.pending_approval')
      : t(approver ? 'cart.approval.review' : 'cart.approval.waiting', {
          name: by.name,
          at: formatAt(at),
        });
  return (
    <View style={styles.pending} accessibilityRole="alert" testID="cart-pending-approval">
      <Text style={styles.pendingText}>{text}</Text>
    </View>
  );
}

export function ReturnedBanner({ note }: { readonly note: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.returned} accessibilityRole="alert" testID="cart-returned">
      <Text style={styles.returnedTitle}>{t('cart.returned.title')}</Text>
      <Text style={styles.returnedNote}>{note}</Text>
    </View>
  );
}

export function ResultCard({
  result,
  onClose,
}: {
  readonly result: CartResultView;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const created = result.orders.length > 0;
  return (
    <View style={[styles.result, created && styles.resultCreated]} testID="cart-result">
      <Text style={styles.resultTitle} accessibilityRole="header">
        {created ? t('cart.result.title') : t('cart.result.none_title')}
      </Text>
      {!created && <Text style={styles.hint}>{t('cart.result.none_body')}</Text>}
      {result.orders.map((order) => (
        <Pressable
          key={order.id}
          accessibilityRole="link"
          onPress={() => {
            router.push({ pathname: '/orders/[id]', params: { id: order.id } });
          }}
          style={({ pressed: isPressed }) => [styles.order, isPressed && pressed]}
          testID="cart-result-order"
        >
          <View style={styles.flex}>
            <Text style={styles.orderSeller} numberOfLines={1}>
              {order.sellerName}
            </Text>
            <Text style={styles.orderNumber}>
              {t('cart.result.order', { number: order.number })}
            </Text>
          </View>
          <Text style={styles.orderTotal}>
            {formatMoney(order.total, i18n.language, browseCurrency(order.total.currency))}
          </Text>
          <Text style={styles.orderChevron}>›</Text>
        </Pressable>
      ))}
      {result.skippedGroups.length > 0 && (
        <ResultList title={t('cart.result.skipped_groups')}>
          {result.skippedGroups.map(
            (group) => `${group.sellerName} — ${t(`errors.${group.reason}`)}`,
          )}
        </ResultList>
      )}
      {result.skippedItems.length > 0 && (
        <ResultList title={t('cart.result.skipped_items')}>
          {result.skippedItems.map((item) => `${item.name} — ${t(`cart.status.${item.status}`)}`)}
        </ResultList>
      )}
      {result.priceChanged.length > 0 && (
        <ResultList title={t('cart.result.price_changed')}>{result.priceChanged}</ResultList>
      )}
      <Secondary label={t('cart.result.close')} onPress={onClose} />
    </View>
  );
}

function ResultList({
  title,
  children,
}: {
  readonly title: string;
  readonly children: readonly string[];
}) {
  return (
    <View style={styles.resultList}>
      <Text style={styles.resultListTitle}>{title}</Text>
      {children.map((text, index) => (
        <Text key={`${String(index)}-${text}`} style={styles.resultItem}>
          • {text}
        </Text>
      ))}
    </View>
  );
}

/** Notla geri gönderme sayfası (US-041 AC3); not boşken düğme kapalı. */
export function ReturnSheet({
  busy,
  error,
  onClose,
  onConfirm,
}: {
  readonly busy: boolean;
  readonly error: unknown;
  readonly onClose: () => void;
  readonly onConfirm: (note: string) => void;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const disabled = busy || !cartReturnNoteValid(note);
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t('cart.approval.cancel')}
        />
        <View style={styles.sheet}>
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {t('cart.approval.return_title')}
            </Text>
            <Text style={styles.hint}>{t('cart.approval.return_body')}</Text>
            <Text style={styles.label}>{t('cart.approval.note_label')}</Text>
            <TextInput
              multiline
              autoFocus
              maxLength={CART_RETURN_NOTE_MAX}
              value={note}
              onChangeText={setNote}
              accessibilityLabel={t('cart.approval.note_label')}
              style={styles.note}
              testID="cart-return-note"
            />
            {error !== null && error !== undefined && <SubmitError error={error} />}
            <Primary
              label={t('cart.approval.return')}
              disabled={disabled}
              onPress={() => {
                onConfirm(note);
              }}
              testID="cart-return-confirm"
            />
            <Secondary label={t('cart.approval.cancel')} disabled={busy} onPress={onClose} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  hint: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
  held: {
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.warningSoft,
  },
  heldText: { fontSize: 12, lineHeight: 17, color: colors.warningText },
  errorBox: {
    gap: space.xs,
    borderRadius: radius.md,
    padding: space.md,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { fontSize: 13, lineHeight: 18, color: colors.danger, fontWeight: '500' },
  fix: { minHeight: touchTarget, justifyContent: 'center' },
  fixText: { fontSize: 14, fontWeight: '700', color: colors.accent },
  primary: {
    minHeight: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    ...softShadow(2),
  },
  primaryText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
  secondary: {
    minHeight: touchTarget,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  secondaryText: { fontSize: 14, fontWeight: '600', color: colors.text },
  disabled: { opacity: 0.5 },
  pending: {
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  pendingText: { fontSize: 14, lineHeight: 20, color: colors.accent, fontWeight: '500' },
  returned: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.warningSoft,
  },
  returnedTitle: { fontSize: 14, fontWeight: '700', color: colors.warningText },
  returnedNote: { fontSize: 14, lineHeight: 20, color: colors.text },
  result: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  resultCreated: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
  resultTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  order: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  orderSeller: { fontSize: 15, fontWeight: '600', color: colors.text },
  orderNumber: { fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  orderTotal: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.successText,
    fontVariant: ['tabular-nums'],
  },
  orderChevron: { fontSize: 20, color: colors.textSubtle },
  resultList: { gap: space.xs },
  resultListTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  resultItem: { fontSize: 14, lineHeight: 20, color: colors.text },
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
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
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
