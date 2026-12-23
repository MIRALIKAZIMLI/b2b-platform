// Tekrar sipariş düğmesi — mobil (F4.8, US-045 AC1; web `reorder-button.tsx` karşılığı). Yalnız
// perakendecide ve `cart.edit` izniyle görünür (`reorderVisible`; kapsam sunucuda). Dokununca
// siparişin kalemleri şubesinin sepetine yazılır; düğmenin altında sonuç kartı: eklenen sayısı,
// yuvarlanan miktarlar, eklenemeyenler gerekçesiyle, "Səbətə keç". Hata tek satır.
// Not: mobil i18next ICU çoğulu çözmez; metinler yalnız `{count}` yer tutucusu kullanır.
import { reorderSummary } from '@b2b/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../../lib/theme';
import type { ReorderResult } from './api';
import { ErrorLine, Primary, Secondary, ui } from './order-ui';
import { orderErrorCode } from './order-state';
import { useReorder } from './queries';

export function ReorderButton({
  businessId,
  orderId,
}: {
  readonly businessId: string | undefined;
  readonly orderId: string;
}) {
  const { t } = useTranslation();
  const reorder = useReorder(businessId, orderId);
  const [result, setResult] = useState<ReorderResult | null>(null);

  return (
    <View style={styles.wrap}>
      <Secondary
        label={reorder.isPending ? t('orders.reorder.busy') : t('orders.reorder.button')}
        disabled={reorder.isPending}
        onPress={() => {
          setResult(null);
          reorder.mutate(undefined, { onSuccess: setResult });
        }}
        testID="order-reorder"
      />
      {reorder.error !== null && <ErrorLine text={t(`errors.${orderErrorCode(reorder.error)}`)} />}
      {result !== null && (
        <ReorderResultCard
          result={result}
          onClose={() => {
            setResult(null);
          }}
        />
      )}
    </View>
  );
}

function ReorderResultCard({
  result,
  onClose,
}: {
  readonly result: ReorderResult;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const summary = reorderSummary(result);
  return (
    <View style={ui.card} testID="order-reorder-result" accessibilityLiveRegion="polite">
      <Text style={ui.cardTitle}>{t('orders.reorder.title')}</Text>
      <Text style={ui.meta}>
        {summary.addedCount > 0
          ? t('orders.reorder.added', { count: summary.addedCount })
          : t('orders.reorder.none_added')}
      </Text>
      {summary.roundedCount > 0 && (
        <Text style={ui.meta}>{t('orders.reorder.rounded', { count: summary.roundedCount })}</Text>
      )}
      {summary.skipped.length > 0 && (
        <View style={styles.skipped}>
          <Text style={styles.skippedTitle}>{t('orders.reorder.skipped_title')}</Text>
          {summary.skipped.map((line, index) => (
            <View key={`${line.name}-${String(index)}`} style={styles.row}>
              <Text style={styles.name} numberOfLines={1}>
                {line.name}
              </Text>
              <Text style={styles.reason}>{t(line.messageKey)}</Text>
            </View>
          ))}
        </View>
      )}
      {summary.addedCount > 0 && (
        <Primary
          label={t('orders.reorder.go_to_cart')}
          onPress={() => {
            router.push({ pathname: '/cart', params: { branch: result.branchId } });
          }}
          testID="order-reorder-cart"
        />
      )}
      <Secondary label={t('orders.reorder.close')} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  skipped: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.xs,
  },
  skippedTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, minHeight: 28 },
  name: { flex: 1, fontSize: 14, color: colors.text },
  reason: { fontSize: 12, color: colors.warningText },
});
