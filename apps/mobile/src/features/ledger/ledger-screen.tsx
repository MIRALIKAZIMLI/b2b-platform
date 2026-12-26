// Perakendeci "Borcum" — mobil liste (F5.6c; US-050 AC3; web F5.6b `balances-page.tsx` karşılığı).
// UX kararları:
// - Üstte geri, başlık "Borcum", kısa açıklama; altında para birimi başına özet kartı (toplam
//   bakiye, gecikmiş, 7 gün içinde; `ledgerTotalsByCurrency`, yüklenen sayfalar üzerinden).
// - Her toptancı bir kart: ad, iptal edilmiş bağlantıda gri rozet, para birimi başına üç kutu
//   (gecikmiş artıysa gül, 7 gün artıysa kehribar). Dokununca hareketler açılır.
// - Salt okunur: yazma düğmesi yok (F5.6c-AC2). Sonsuz kaydırma imleçle, aşağı çekince yenilenir.
// - Boş, izin yok ve hata için kart.
import { groupLedgerBalances, ledgerTotalsByCurrency } from '@b2b/shared';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../../lib/theme';
import { BackLink, InfoCard, ui } from '../orders/order-ui';
import { useShell } from '../shell/use-shell';
import { AmountRow, parts, SupplierBalanceCard } from './ledger-parts';
import { ledgerAllowed, ledgerErrorCode, ledgerListState } from './ledger-state';
import { useLedgerBalances } from './queries';

export function LedgerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const shell = useShell();
  const allowed = ledgerAllowed(shell.me);
  const list = useLedgerBalances(allowed ? shell.activeBusinessId : undefined);
  const rows = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data]);
  const groups = useMemo(() => groupLedgerBalances(rows), [rows]);
  const totals = useMemo(() => ledgerTotalsByCurrency(rows), [rows]);
  const state = ledgerListState({
    meLoaded: shell.me !== undefined,
    allowed,
    loaded: list.data !== undefined,
    error: list.error,
    rows: groups.length,
  });

  const header = (
    <View style={styles.header}>
      <BackLink fallback="/" />
      <Text style={ui.eyebrow}>{t('ledger.page.eyebrow')}</Text>
      <Text style={ui.title} accessibilityRole="header">
        {t('ledger.page.title_buyer')}
      </Text>
      <Text style={ui.meta}>{t('ledger.page.description_buyer')}</Text>
      {state === 'ready' && totals.length > 0 && (
        <View
          style={parts.card}
          accessibilityLabel={t('ledger.summary.label')}
          testID="ledger-summary"
        >
          <Text style={ui.cardTitle}>{t('ledger.summary.label')}</Text>
          {totals.map((total) => (
            <View key={total.currency} style={parts.currencyBlock}>
              {totals.length > 1 && <Text style={parts.currency}>{total.currency}</Text>}
              <AmountRow
                balance={total.balance}
                overdue={total.overdue}
                dueNext7Days={total.dueNext7Days}
                currency={total.currency}
                testID={`ledger-summary-${total.currency}`}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const empty =
    state === 'no_access' ? (
      <InfoCard body={t('ledger.page.no_access')} testID="ledger-no-access" />
    ) : state === 'error' ? (
      <InfoCard
        tone="error"
        body={t(`errors.${ledgerErrorCode(list.error) ?? 'INTERNAL_ERROR'}`)}
        action={{ label: t('customers.retry'), onPress: () => void list.refetch() }}
      />
    ) : state === 'loading' ? (
      <ActivityIndicator style={styles.loader} color={colors.accent} />
    ) : (
      <InfoCard
        title={t('ledger.empty.title_buyer')}
        body={t('ledger.empty.hint_buyer')}
        testID="ledger-empty"
      />
    );

  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={state === 'ready' ? groups : []}
        keyExtractor={(group) => group.counterpartyId}
        renderItem={({ item }) => (
          <SupplierBalanceCard
            group={item}
            onOpen={(counterpartyId) => {
              router.push({ pathname: '/ledger/[counterpartyId]', params: { counterpartyId } });
            }}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator style={styles.loader} color={colors.accent} />
          ) : undefined
        }
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        refreshing={list.isRefetching && !list.isFetchingNextPage}
        onRefresh={allowed ? () => void list.refetch() : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  loader: { marginTop: space.xl },
});
