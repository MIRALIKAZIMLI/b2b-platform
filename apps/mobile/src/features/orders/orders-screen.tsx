// Sipariş listesi — mobil (F4.6c; US-043, US-048 liste kısmı; web F4.6b `orders-page.tsx`
// karşılığı). Toptancı ve perakendeci aynı ekran, `side` seçili işletmenin yeteneğinden. UX kararları:
// - Üstte geri, başlık, açıklama; altında yatay kayan durum sekmeleri (Yeni / İşlənir / Çatdırılıb /
//   Bağlanıb / Hamısı). Toptancıda açılış "Yeni", perakendecide "Hamısı".
// - Süzgeçler çip satırları: karşı taraf (toptancı → müşteri, perakendeci → toptancı), perakendecide
//   birden çok şube varsa şube, "Yalnız mənim sifarişlərim" anahtarı. Tarih aralığı mobilde yok
//   (kapalı paket listesinde tarih seçici yok; web'de var). Süzgeç değişince liste baştan.
// - Her sipariş bir kart: numara + durum rozeti, karşı taraf · şube; altta toplam ve zaman, kalem
//   sayısı. Dokununca detay; basılı geri bildirim. Aşağı çekince yenilenir; "Daha çox" yalnız
//   `nextCursor` varsa.
// - Boş (sekmeye göre), yükleniyor, hata (yeniden dene). Alanla uyuşmayan satır gösterilmez (#114).
import {
  browseCurrency,
  formatDateTime,
  formatMoney,
  ORDER_LIST_TAB_KEYS,
  type OrderListTab,
} from '@b2b/shared';
import { useRouter } from 'expo-router';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import { useBrowseOptions } from '../browse/queries';
import { useShell } from '../shell/use-shell';
import type { OrderSummary } from './api';
import {
  canLoadFilterOptions,
  defaultOrderTab,
  hasActiveFilter,
  type OrderSide,
  orderErrorCode,
  orderFilters,
  ordersListState,
  visibleOrders,
} from './order-state';
import { BackLink, Chip, InfoCard, Secondary, ui } from './order-ui';
import { useCustomerOptions, useOrders } from './queries';
import { OrderStatusBadge } from './status-badge';

/** Ülke saat dilimi (sepet ekranı ve web `DEFAULT_TIMEZONE` ile aynı). */
export const COUNTRY_TIMEZONE = 'Asia/Baku';

export function OrdersScreen({ side }: { readonly side: OrderSide }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const [tab, setTab] = useState<OrderListTab>(defaultOrderTab(side));
  const [counterpartyId, setCounterpartyId] = useState<string | undefined>();
  const [branchId, setBranchId] = useState<string | undefined>();
  const [mine, setMine] = useState(false);

  const optionsAllowed = canLoadFilterOptions(side, permissions);
  const customers = useCustomerOptions(businessId, side === 'seller' && optionsAllowed);
  const browse = useBrowseOptions(side === 'buyer' && optionsAllowed ? businessId : undefined);
  const counterparties = side === 'seller' ? (customers.data ?? []) : (browse.data?.sellers ?? []);
  const branches = side === 'buyer' ? (browse.data?.branches ?? []) : [];

  const input = { tab, counterpartyId, branchId, mine };
  const orders = useOrders(businessId, orderFilters(side, input));
  const rows = visibleOrders(orders.data?.pages, businessId, side);
  const state = ordersListState({
    loaded: orders.data !== undefined,
    error: orders.error,
    rows: rows.length,
  });
  const formatAt = (iso: string) =>
    formatDateTime(iso, i18n.language, {
      user: shell.me?.timezone ?? null,
      business: null,
      country: COUNTRY_TIMEZONE,
    });

  const header = (
    <View style={styles.header}>
      <BackLink fallback="/" />
      <Text style={ui.eyebrow}>{t(`orders.${side}.eyebrow`)}</Text>
      <Text style={ui.title} accessibilityRole="header">
        {t(`orders.${side}.title`)}
      </Text>
      <Text style={ui.meta}>{t(`orders.${side}.description`)}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={ui.chips}
        accessibilityLabel={t('orders.tabs_label')}
      >
        {ORDER_LIST_TAB_KEYS.map((key) => (
          <Chip
            key={key}
            label={t(`orders.tab.${key}`)}
            selected={key === tab}
            onPress={() => {
              setTab(key);
            }}
            testID={`orders-tab-${key}`}
          />
        ))}
      </ScrollView>
      {(counterparties.length > 0 || branches.length > 1 || side === 'buyer') && (
        <View style={styles.filters}>
          {counterparties.length > 0 && (
            <FilterRow
              label={t(`orders.${side}.counterparty`)}
              options={counterparties}
              value={counterpartyId}
              onChange={setCounterpartyId}
              testID="orders-counterparty"
            />
          )}
          {branches.length > 1 && (
            <FilterRow
              label={t('orders.filter.branch')}
              options={branches}
              value={branchId}
              onChange={setBranchId}
              testID="orders-branch"
            />
          )}
          {side === 'buyer' && (
            <View style={styles.mineRow}>
              <Text style={styles.mineText}>{t('orders.filter.mine')}</Text>
              <Switch
                value={mine}
                onValueChange={setMine}
                trackColor={{ true: colors.accent, false: colors.borderStrong }}
                accessibilityLabel={t('orders.filter.mine')}
                testID="orders-mine"
              />
            </View>
          )}
        </View>
      )}
    </View>
  );

  let empty: ReactElement | undefined;
  switch (state) {
    case 'loading':
      empty = <ActivityIndicator style={styles.loader} />;
      break;
    case 'error':
      empty = (
        <InfoCard
          tone="error"
          body={t(`errors.${orderErrorCode(orders.error)}`)}
          action={{
            label: t('browse.mobile.retry'),
            onPress: () => {
              void orders.refetch();
            },
          }}
        />
      );
      break;
    case 'empty':
      empty = (
        <InfoCard
          title={
            hasActiveFilter(input) ? t('orders.empty.filtered_title') : t(`orders.empty.${tab}`)
          }
          body={t(`orders.${side}.empty_hint`)}
          testID="orders-empty"
        />
      );
      break;
    case 'list':
      break;
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={state === 'list' ? rows : []}
        keyExtractor={(order) => order.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item }) => (
          <OrderCard
            order={item}
            side={side}
            at={formatAt(item.submittedAt)}
            onPress={() => {
              router.push({ pathname: '/orders/[id]', params: { id: item.id } });
            }}
          />
        )}
        ListFooterComponent={
          state === 'list' && orders.hasNextPage ? (
            <Secondary
              label={orders.isFetchingNextPage ? t('orders.loading') : t('orders.load_more')}
              disabled={orders.isFetchingNextPage}
              onPress={() => {
                void orders.fetchNextPage();
              }}
              testID="orders-load-more"
            />
          ) : undefined
        }
        refreshing={orders.isRefetching && !orders.isFetchingNextPage}
        onRefresh={() => {
          void orders.refetch();
        }}
        testID="orders-screen"
      />
    </SafeAreaView>
  );
}

function FilterRow({
  label,
  options,
  value,
  onChange,
  testID,
}: {
  readonly label: string;
  readonly options: readonly { readonly id: string; readonly name: string }[];
  readonly value: string | undefined;
  readonly onChange: (id: string | undefined) => void;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.filterRow}>
      <Text style={styles.filterLabel}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={ui.chips}
        accessibilityLabel={label}
      >
        <Chip
          label={t('orders.filter.any')}
          selected={value === undefined}
          onPress={() => {
            onChange(undefined);
          }}
          testID={`${testID}-any`}
        />
        {options.map((option) => (
          <Chip
            key={option.id}
            label={option.name}
            selected={value === option.id}
            onPress={() => {
              onChange(option.id);
            }}
            testID={`${testID}-${option.id}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function OrderCard({
  order,
  side,
  at,
  onPress,
}: {
  readonly order: OrderSummary;
  readonly side: OrderSide;
  readonly at: string;
  readonly onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const counterparty = side === 'seller' ? order.buyerName : order.sellerName;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed: isPressed }) => [styles.row, isPressed && pressed]}
      testID="orders-row"
    >
      <View style={styles.rowTop}>
        <Text style={styles.number}>{t('orders.number', { number: order.number })}</Text>
        <OrderStatusBadge status={order.status} />
      </View>
      <Text style={styles.party} numberOfLines={1}>
        {counterparty ?? t('orders.closed_business')}
        <Text style={styles.branch}> · {order.branchName}</Text>
      </Text>
      <View style={styles.rowBottom}>
        <Text style={styles.at}>
          {at} · {t('orders.item_count', { count: order.itemCount })}
        </Text>
        <Text style={styles.total}>
          {formatMoney(
            { amount: order.total, currency: order.currency },
            i18n.language,
            browseCurrency(order.currency),
          )}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  filters: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  filterRow: { gap: space.xs },
  filterLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  mineRow: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  mineText: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.text },
  loader: { marginTop: space.xl },
  row: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  number: { fontSize: 16, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  party: { fontSize: 14, color: colors.text },
  branch: { color: colors.textMuted },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  at: { flex: 1, fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  total: { fontSize: 16, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
});
