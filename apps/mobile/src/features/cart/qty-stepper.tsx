// F4.1c miktar seçici — mobil (US-040 AC3; web F4.1b karşılığı): "−" / alan / "+". Adım sipariş
// katı; "−" en az miktarın altına inince satır silinir (0). Alana yazılan miktar klavyede "Tamam"
// ya da alandan çıkınca gönderilir; geçersiz metin gönderilmez, alan eski değere döner. Sunucu
// miktarı yine en yakın geçerli kata yuvarlar. Düğmeler 44 pt, basınca küçülür.
import { type CartQtyRule, parseCartQtyInput, stepCartQty } from '@b2b/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, pressed, radius, space, touchTarget } from '../../lib/theme';

export function QtyStepper({
  qty,
  rule,
  unitLabel,
  busy,
  canIncrease = true,
  testID,
  onChange,
}: {
  readonly qty: string;
  readonly rule: CartQtyRule;
  readonly unitLabel: string;
  /** Bu satırın isteği sürüyor: düğmeler kapalı, gösterge görünür. */
  readonly busy: boolean;
  /** Fiyatsız / stoksuz / alınamaz satırda yalnız azaltma ve silme. */
  readonly canIncrease?: boolean;
  readonly testID?: string;
  readonly onChange: (qty: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(qty);
  useEffect(() => {
    setText(qty);
  }, [qty]);

  const commit = () => {
    const parsed = parseCartQtyInput(text);
    if (parsed === null || parsed === qty) {
      setText(qty);
      return;
    }
    onChange(parsed);
  };

  return (
    <View style={styles.wrap} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('cart.qty.decrease')}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => {
          onChange(stepCartQty(qty, rule, -1));
        }}
        style={({ pressed: isPressed }) => [
          styles.button,
          busy && styles.disabled,
          isPressed && pressed,
        ]}
      >
        <Text style={styles.glyph}>−</Text>
      </Pressable>
      <View style={styles.field}>
        {busy ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <TextInput
            value={text}
            onChangeText={setText}
            onEndEditing={commit}
            keyboardType="decimal-pad"
            returnKeyType="done"
            maxLength={15}
            selectTextOnFocus
            accessibilityLabel={t('cart.qty.label', { unit: unitLabel })}
            style={styles.input}
          />
        )}
        {unitLabel !== '' && <Text style={styles.unit}>{unitLabel}</Text>}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('cart.qty.increase')}
        accessibilityState={{ disabled: busy || !canIncrease }}
        disabled={busy || !canIncrease}
        onPress={() => {
          onChange(stepCartQty(qty, rule, 1));
        }}
        style={({ pressed: isPressed }) => [
          styles.button,
          (busy || !canIncrease) && styles.disabled,
          isPressed && pressed,
        ]}
      >
        <Text style={styles.glyph}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  button: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  disabled: { opacity: 0.4 },
  glyph: { fontSize: 20, fontWeight: '600', color: colors.text },
  field: {
    flex: 1,
    minWidth: 72,
    height: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  input: {
    minWidth: 40,
    paddingVertical: 0,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  unit: { fontSize: 13, color: colors.textMuted },
});
