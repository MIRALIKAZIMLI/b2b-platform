// Kargocu "Üzerimdeki nakit" — mobil (F5.7b; US-051 AC2, AC3; `GET /courier-cash/mine`). UX kararları
// (ui-guidelines.md mobil):
// - Üstte geri, başlık, kısa açıklama; para birimi başına toplam kartı (bekleyen nakit, kehribar).
// - İki çip: "Üzerimde" (held) ve "Teslim ettiklerim" (handed_over). Satır kartı: tarih, tutar, durum.
// - Salt okunur: yazma düğmesi yok; teslim almayı muhasebe web'de onaylar. Aşağı çekince yenilenir.
import {
  browseCurrency,
  type CourierCashStatus,
  COURIER_CASH_STATUSES,
  formatDate,
  formatMoney,
} from '@b2b/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, softShadow, space } from '../../lib/theme';
import { BackLink, Chip, InfoCard, ui } from '../orders/order-ui';
import { useShell } from '../shell/use-shell';
import { PaymentError } from './api';
import { myCashAllowed, screenState } from './payment-state';
import { useMyCash } from './queries';

const DEFAULT_TIMEZONE = 'Asia/Baku';

export function MyCashScreen() {
  const { t, i18n } = useTranslation();
  const shell = useShell();
  const allowed = myCashAllowed(shell.me);
  const [status, setStatus] = useState<CourierCashStatus>('held');
  const list = useMyCash(allowed ? shell.activeBusinessId : undefined, status);
  const pages = list.data?.pages ?? [];
  const rows = pages.flatMap((page) => page.items);
  const totals = pages[0]?.totals ?? [];
  const chain = {
    user: shell.me?.timezone ?? null,
    business: shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE,
    country: DEFAULT_TIMEZONE,
  };
  const state = screenState({
    meLoaded: shell.me !== undefined,
    allowed,
    loaded: list.data !== undefined,
    error: list.error,
    rows: rows.length,
  });
  const money = (amount: string, currency: string) =>
    formatMoney({ amount, currency }, i18n.language, browseCurrency(currency));

  const header = (
    <View style={styles.header}>
      <BackLink fallback="/" />
      <Text style={ui.eyebrow}>{t('deliveries.mobile.eyebrow')}</Text>
      <Text style={ui.title} accessibilityRole="header">
        {t('payments.my_cash.title')}
      </Text>
      <Text style={ui.meta}>{t('payments.my_cash.description')}</Text>
      {state !== 'no_access' && (
        <>
          <View style={[styles.card, status === 'held' && styles.totalHeld]} testID="my-cash-total">
            <Text style={styles.label}>{t(`payments.my_cash.total_${status}`)}</Text>
            {totals.length === 0 ? (
              <Text style={styles.total}>{money('0', 'AZN')}</Text>
            ) : (
              totals.map((total) => (
                <Text key={total.currency} style={styles.total}>
                  {money(total.amount, total.currency)}
                </Text>
              ))
            )}
          </View>
          <View style={styles.chips}>
            {COURIER_CASH_STATUSES.map((value) => (
              <Chip
                key={value}
                label={t(`payments.my_cash.tab_${value}`)}
                selected={value === status}
                onPress={() => {
                  setStatus(value);
                }}
                testID={`my-cash-tab-${value}`}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );

  let empty;
  if (state === 'loading') empty = <ActivityIndicator style={styles.loader} />;
  else if (state === 'no_access')
    empty = <InfoCard body={t('payments.page.no_access')} testID="my-cash-no-access" />;
  else if (state === 'error')
    empty = (
      <InfoCard
        tone="error"
        body={t(
          `errors.${list.error instanceof PaymentError ? list.error.code : 'INTERNAL_ERROR'}`,
        )}
        action={{
          label: t('customers.retry'),
          onPress: () => {
            void list.refetch();
          },
        }}
      />
    );
  else if (state === 'empty')
    empty = <InfoCard body={t(`payments.my_cash.empty_${status}`)} testID="my-cash-empty" />;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={state === 'ready' ? rows : []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        refreshing={list.isRefetching}
        onRefresh={() => {
          void list.refetch();
        }}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        testID="my-cash-screen"
        renderItem={({ item }) => (
          <View style={styles.card} testID="my-cash-row">
            <View style={styles.row}>
              <Text style={styles.amount}>{money(item.amount, item.currency)}</Text>
              <Text style={[styles.tag, item.status === 'held' ? styles.tagHeld : styles.tagDone]}>
                {t(`payments.cash.status.${item.status}`)}
              </Text>
            </View>
            <Text style={ui.meta}>
              {formatDate(item.handedOverAt ?? item.createdAt, i18n.language, chain)}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  loader: { marginTop: space.xxl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  totalHeld: { backgroundColor: colors.warningSoft, borderColor: colors.warningSoft },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  total: { fontSize: 26, fontWeight: '700', color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  amount: { fontSize: 18, fontWeight: '700', color: colors.text },
  tag: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  tagHeld: { color: colors.warningText, backgroundColor: colors.warningSoft },
  tagDone: { color: colors.successText, backgroundColor: colors.successSoft },
});
