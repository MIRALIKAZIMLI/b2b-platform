// Bir toptancıyla cari hareketleri — mobil (F5.6c; US-050 AC2; web F5.6b `entries-page.tsx`
// karşılığı, yalnız okuma). UX kararları:
// - Üstte geri, toptancı adı + iptal rozeti; para birimi çipleri yalnız birden çok para birimi varsa.
// - Seçili para biriminin üç kutusu (bakiye, gecikmiş, 7 gün).
// - Aralık web'deki gibi son 90 gün (işletmenin günü) + devir satırı; mobilde tarih seçici yok,
//   aralık metin olarak görünür. Aralık içinde eski hareketler "Daha çox" ile imleçle gelir.
// - Hareket kartı: tür + tarih, borç ya da alacak tutarı, yürüyen bakiye, gerekçe; açılışta vade.
//   Siparişe bağlı kart dokununca sipariş detayına gider (F5.6c-AC4); siparişsiz kart düz görünüm.
// - Aşağı çekince yenilenir. Bulunamadı / izin yok / hata ayrı kart.
import { formatDate, ledgerCell, ledgerDefaultRange, type TimeZoneChain } from '@b2b/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, space } from '../../lib/theme';
import { BackLink, Chip, InfoCard, Secondary, ui } from '../orders/order-ui';
import { COUNTRY_TIMEZONE } from '../orders/orders-screen';
import { useShell } from '../shell/use-shell';
import type { LedgerEntryRow } from './api';
import { AmountRow, CancelledBadge, money, parts } from './ledger-parts';
import {
  ledgerAllowed,
  ledgerCarry,
  ledgerCurrencies,
  ledgerDetailState,
  ledgerEntryHref,
  ledgerErrorCode,
  ledgerRows,
} from './ledger-state';
import { useCounterpartyBalance, useLedgerEntries } from './queries';

export function LedgerDetailScreen() {
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<{ counterpartyId?: string }>();
  const counterpartyId = typeof params.counterpartyId === 'string' ? params.counterpartyId : '';
  const shell = useShell();
  const allowed = ledgerAllowed(shell.me);
  const businessId = allowed ? shell.activeBusinessId : undefined;
  const zone = shell.me?.activeBusiness?.timezone ?? COUNTRY_TIMEZONE;
  const chain: TimeZoneChain = {
    user: shell.me?.timezone ?? null,
    business: zone,
    country: COUNTRY_TIMEZONE,
  };
  const balance = useCounterpartyBalance(businessId, counterpartyId);
  const lines = balance.data ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const { currencies, currency } = ledgerCurrencies(lines, picked);
  // Aralık ekran açılışında bir kez (işletmenin bugünü); mobilde süzgeç yok (kart madde 3).
  const [range] = useState(() => ledgerDefaultRange(new Date(), zone));
  const entries = useLedgerEntries(balance.data === undefined ? undefined : businessId, {
    counterpartyId,
    currency,
    from: range.from,
    to: range.to,
  });
  const rows = ledgerRows(entries.data?.pages);
  const carry = ledgerCarry(entries.data?.pages[0], currency, range.from);
  const line = lines.find((item) => item.currency === currency);
  const name = lines[0]?.counterpartyName ?? null;
  const state = ledgerDetailState({
    meLoaded: shell.me !== undefined,
    allowed,
    balanceError: balance.error,
    entriesError: entries.error,
    entriesLoaded: entries.data !== undefined,
  });

  const header = (
    <View style={styles.header}>
      <BackLink fallback="/ledger" />
      <Text style={ui.eyebrow}>{t('ledger.page.title_buyer')}</Text>
      <Text style={ui.title} accessibilityRole="header" numberOfLines={3}>
        {name ?? t('ledger.detail.title_unknown_buyer')}
      </Text>
      {lines[0]?.connectionStatus === 'cancelled' && (
        <View style={styles.badgeRow}>
          <CancelledBadge />
        </View>
      )}
      {currencies.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={ui.chips}
          accessibilityLabel={t('ledger.detail.currency')}
        >
          {currencies.map((code) => (
            <Chip
              key={code}
              label={code}
              selected={code === currency}
              onPress={() => {
                setPicked(code);
              }}
              testID={`ledger-currency-${code}`}
            />
          ))}
        </ScrollView>
      )}
      {state === 'ready' && line !== undefined && (
        <AmountRow
          balance={line.balance}
          overdue={line.overdue}
          dueNext7Days={line.dueNext7Days}
          currency={line.currency}
          testID="ledger-detail-summary"
        />
      )}
      {state === 'ready' && (
        <Text style={ui.meta}>
          {`${t('ledger.detail.from')}: ${range.from} · ${t('ledger.detail.to')}: ${range.to}`}
        </Text>
      )}
      {state === 'ready' && carry !== null && (
        <View style={styles.carry} testID="ledger-carry">
          <Text style={styles.carryLabel}>{t('ledger.detail.carry')}</Text>
          <Text style={styles.carryValue}>{money(carry, currency, i18n.language)}</Text>
        </View>
      )}
    </View>
  );

  const empty =
    state === 'no_access' ? (
      <InfoCard body={t('ledger.page.no_access')} testID="ledger-no-access" />
    ) : state === 'not_found' ? (
      <InfoCard body={t('ledger.detail.not_found')} />
    ) : state === 'error' ? (
      <InfoCard
        tone="error"
        body={t(
          `errors.${ledgerErrorCode(entries.error) ?? ledgerErrorCode(balance.error) ?? 'INTERNAL_ERROR'}`,
        )}
        action={{
          label: t('customers.retry'),
          onPress: () => {
            void balance.refetch();
            void entries.refetch();
          },
        }}
      />
    ) : state === 'loading' ? (
      <ActivityIndicator style={styles.loader} color={colors.accent} />
    ) : (
      <InfoCard body={t('ledger.detail.empty')} testID="ledger-entries-empty" />
    );

  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={state === 'ready' ? rows : []}
        keyExtractor={(row) => row.id}
        renderItem={({ item }) => (
          <EntryCard row={item} date={formatDate(item.postedAt, i18n.language, chain)} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          state === 'ready' && entries.hasNextPage ? (
            <Secondary
              label={entries.isFetchingNextPage ? t('ledger.loading') : t('ledger.load_more')}
              disabled={entries.isFetchingNextPage}
              onPress={() => void entries.fetchNextPage()}
              testID="ledger-load-more"
            />
          ) : undefined
        }
        contentContainerStyle={styles.list}
        refreshing={(balance.isRefetching || entries.isRefetching) && !entries.isFetchingNextPage}
        onRefresh={
          allowed
            ? () => {
                void balance.refetch();
                void entries.refetch();
              }
            : undefined
        }
      />
    </SafeAreaView>
  );
}

function EntryCard({ row, date }: { readonly row: LedgerEntryRow; readonly date: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const href = ledgerEntryHref(row);
  const debit = ledgerCell(row.debit);
  const credit = ledgerCell(row.credit);
  const body = (
    <>
      <View style={styles.entryHead}>
        <Text style={styles.entryType}>{t(`ledger.type.${row.type}`)}</Text>
        <Text style={styles.entryDate}>{date}</Text>
      </View>
      <View style={styles.entryAmounts}>
        <View style={styles.entryAmount}>
          <Text style={styles.entryLabel}>
            {debit !== null ? t('ledger.col.debit') : t('ledger.col.credit')}
          </Text>
          <Text style={[styles.entryValue, credit !== null && styles.creditValue]}>
            {money(debit ?? credit ?? '0.00', row.currency, i18n.language)}
          </Text>
        </View>
        <View style={[styles.entryAmount, styles.alignEnd]}>
          <Text style={styles.entryLabel}>{t('ledger.col.balance')}</Text>
          <Text style={styles.entryValue}>
            {money(row.runningBalance, row.currency, i18n.language)}
          </Text>
        </View>
      </View>
      {row.note !== null && row.note !== '' && (
        <Text style={ui.meta} numberOfLines={3}>
          {row.note}
        </Text>
      )}
      {row.type === 'opening_balance' && row.dueDate !== null && (
        <Text style={styles.entryDate}>{t('ledger.detail.due', { date: row.dueDate })}</Text>
      )}
      {href !== undefined && <Text style={styles.link}>{t('ledger.detail.order_link')} ›</Text>}
    </>
  );
  if (href === undefined) {
    return (
      <View style={parts.card} testID="ledger-entry">
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        router.push(href);
      }}
      style={({ pressed: isPressed }) => [parts.card, isPressed && pressed]}
      testID="ledger-entry-order"
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  badgeRow: { flexDirection: 'row' },
  loader: { marginTop: space.xl },
  carry: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
  },
  carryLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  carryValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  entryHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  entryType: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  entryDate: { fontSize: 13, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  entryAmounts: { flexDirection: 'row', gap: space.md },
  entryAmount: { flex: 1, gap: 2 },
  alignEnd: { alignItems: 'flex-end' },
  entryLabel: { fontSize: 12, color: colors.textMuted },
  entryValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  creditValue: { color: colors.successText },
  link: { fontSize: 14, fontWeight: '600', color: colors.accent },
});
