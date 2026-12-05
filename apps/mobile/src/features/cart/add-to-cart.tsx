// F4.1c ürün kartındaki "Səbətə at" — mobil (US-040 AC1, AC3; web F4.1b karşılığı). Sepette yoksa
// tek düğme (en az sipariş miktarını ekler); sepetteyse miktar seçici. Fiyatı olmayan (S1 = B),
// stokta olmayan ürün ve onay bekleyen sepet (Müfettiş #107 notu) için düğme kapalı, nedeni altında.
// Sunucu hatası yalnız bu kartın altında (`errors.<KOD>`).
import { stepCartQty } from '@b2b/shared';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import type { BrowseProduct } from '../browse/api';
import type { AddBlockReason } from './cart-state';
import { QtyStepper } from './qty-stepper';

const REASON_KEY: Record<AddBlockReason, string> = {
  pending_approval: 'cart.add.pending_approval',
  no_price: 'cart.add.no_price',
  out_of_stock: 'cart.add.out_of_stock',
};

export function AddToCart({
  item,
  unitLabel,
  qtyInCart,
  blockReason,
  busy,
  errorCode,
  onChange,
}: {
  readonly item: BrowseProduct;
  readonly unitLabel: string;
  /** Sepetteki miktar; yoksa null. */
  readonly qtyInCart: string | null;
  readonly blockReason: AddBlockReason | null;
  readonly busy: boolean;
  /** Bu kartın son isteğinin hata kodu. */
  readonly errorCode: string | null;
  readonly onChange: (packagingId: string, qty: string) => void;
}) {
  const { t } = useTranslation();
  const rule = { minOrderQty: item.minOrderQty, orderMultiple: item.orderMultiple };
  const readOnly = blockReason === 'pending_approval';

  let control: ReactElement;
  if (qtyInCart === null) {
    const disabled = busy || blockReason !== null;
    control = (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => {
          onChange(item.packagingId, stepCartQty('0', rule, 1));
        }}
        style={({ pressed: isPressed }) => [
          styles.add,
          disabled && styles.addDisabled,
          isPressed && pressed,
        ]}
        testID="add-to-cart"
      >
        {busy ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={[styles.addText, disabled && styles.addTextDisabled]}>
            {t('cart.add.button')}
          </Text>
        )}
      </Pressable>
    );
  } else if (readOnly) {
    control = (
      <Text style={styles.inCartText} testID="add-to-cart-readonly">
        {t('cart.add.in_cart')}: {qtyInCart} {unitLabel}
      </Text>
    );
  } else {
    control = (
      <View style={styles.inCart}>
        <Text style={styles.inCartLabel}>{t('cart.add.in_cart')}</Text>
        <QtyStepper
          qty={qtyInCart}
          rule={rule}
          unitLabel={unitLabel}
          busy={busy}
          canIncrease={blockReason === null}
          testID="add-to-cart-qty"
          onChange={(qty) => {
            onChange(item.packagingId, qty);
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {control}
      {blockReason !== null && (qtyInCart === null || readOnly) && (
        <Text style={styles.reason}>{t(REASON_KEY[blockReason])}</Text>
      )}
      {errorCode !== null && (
        <Text style={styles.error} accessibilityRole="alert">
          {t(`errors.${errorCode}`)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs, marginTop: space.sm },
  add: {
    minHeight: touchTarget + 4,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
    ...softShadow(1),
  },
  addDisabled: { backgroundColor: colors.surfaceMuted, shadowOpacity: 0, elevation: 0 },
  addText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
  addTextDisabled: { color: colors.textSubtle },
  inCart: { gap: space.xs },
  inCartLabel: { fontSize: 12, fontWeight: '600', color: colors.accent },
  inCartText: { fontSize: 14, fontWeight: '600', color: colors.accent },
  reason: { fontSize: 12, color: colors.textSubtle, textAlign: 'center' },
  error: { fontSize: 12, fontWeight: '600', color: colors.danger },
});
