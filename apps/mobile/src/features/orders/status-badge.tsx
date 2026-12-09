// Sipariş durum rozeti — mobil (F4.6c). Renk kararı `@b2b/shared` `orderStatusTone` (web ile aynı);
// renkler yalnız tema değerleri (hex yok).
import { type OrderStatus, type OrderStatusTone, orderStatusTone } from '@b2b/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../../lib/theme';

const TONES: Readonly<Record<OrderStatusTone, { readonly bg: string; readonly fg: string }>> = {
  amber: { bg: colors.warningSoft, fg: colors.warningText },
  indigo: { bg: colors.accentSoft, fg: colors.accent },
  violet: { bg: colors.accentAltSoft, fg: colors.accentAlt },
  emerald: { bg: colors.successSoft, fg: colors.successText },
  rose: { bg: colors.dangerSoft, fg: colors.danger },
  slate: { bg: colors.surfaceMuted, fg: colors.textMuted },
};

export function OrderStatusBadge({ status }: { readonly status: OrderStatus }) {
  const { t } = useTranslation();
  const tone = TONES[orderStatusTone(status)];
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]} testID={`order-status-${status}`}>
      <View style={[styles.dot, { backgroundColor: tone.fg }]} />
      <Text style={[styles.text, { color: tone.fg }]}>{t(`orders.status.${status}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 12, fontWeight: '600' },
});
