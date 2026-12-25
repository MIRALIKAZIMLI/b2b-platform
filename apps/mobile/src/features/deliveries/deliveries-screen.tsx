// Kargocu "Bugün" ekranı — mobil (F5.1c; US-046 AC2–AC3; web F5.1b toptancı listesinin kargocu tarafı).
// UX kararları (ui-guidelines.md mobil):
// - Üstte geri, başlık, açıklama. İki bölüm: "Yola çıkılacak" (assigned) ve "Yolda" (in_transit);
//   bölüm içinde atama zamanına göre en eski önce.
// - Her teslimat bir kart: numara, perakendeci · şube, adres, iletişim adı; altta büyük yazıyla
//   "tahsil edilecek tutar" (S1 = A, sipariş toplamı). Düğmeler ≥44 pt: Ara, Harita, Yola çıktım
//   (yalnız assigned; ana düğme). Basınca opaklık + ölçek.
// - "Yola çıktım" alttan açılan onay sayfasıyla; istek sürerken kilitli (çift dokunuşta tek istek).
//   409 → "durum değişti" ve liste yenilenir; 404 → kart düşer + kısa bilgi.
// - Aşağı çekince yenilenir; "Daha fazla" yalnız nextCursor varsa. Yükleniyor, boş, hata + yeniden
//   dene, çevrimdışı uyarısı. İzin yoksa no_access kartı.
// F5.2b: yoldaki kartta "Teslim et" (teslim ekranına gider). Cihazda bekleyen kaydı olan kartta
//   düğme yerine "gönderilmeyi bekliyor" rozeti; üstte bekleyen sayısı ve "Şimdi gönder".
//   Gönderilemeyen / süresi dolan kayıtlar üstte ayrı kartta, nedeniyle; kargocu "Sil" ile siler.
//   Arama / harita açılamazsa kısa bilgi (#124 notu).
// 🔒 Telefon ve adres log'a, hata metnine ve ekran görüntüsü adına girmez.
import {
  canDepart,
  canMarkDelivery,
  canUseCourierScreen,
  type CourierDeliveryView,
  courierAmountText,
  courierDeliverySections,
  courierLinks,
  departErrorOutcome,
  formatDateTime,
} from '@b2b/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactElement, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import { BackLink, InfoCard, Primary, Secondary, ui } from '../orders/order-ui';
import { OfflineRetry } from '../shell/offline-retry';
import { DeliveryError } from './api';
import type { QueueRecord } from './offline-queue';
import { useDepart, useMyDeliveries } from './queries';
import { deliveryQueue, kickDeliveryQueue, useQueueRecords } from './queue-runtime';

/** Ülke saat dilimi (sipariş ekranı ile aynı). */
const COUNTRY_TIMEZONE = 'Asia/Baku';

type Row =
  | { readonly kind: 'header'; readonly key: 'to_depart' | 'in_transit'; readonly count: number }
  | { readonly kind: 'card'; readonly item: CourierDeliveryView };

function ActionButton({
  label,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed: isPressed }) => [styles.action, isPressed && pressed]}
      testID={testID}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function DeliveryCard({
  item,
  permissions,
  busy,
  at,
  queued,
  onDepart,
  onDeliver,
  onLinkFailed,
}: {
  readonly item: CourierDeliveryView;
  readonly permissions: readonly { readonly code: string }[];
  readonly busy: boolean;
  readonly at: string;
  readonly queued: boolean;
  readonly onDepart: () => void;
  readonly onDeliver: () => void;
  readonly onLinkFailed: () => void;
}) {
  const { t, i18n } = useTranslation();
  const links = courierLinks(item, Platform.OS === 'ios' ? 'ios' : 'android');
  const open = (url: string) => {
    // Bağlantı açılamazsa (telefon uygulaması / harita yok) kısa bilgi; ayrıntı log'a girmez.
    Linking.openURL(url).catch(() => {
      onLinkFailed();
    });
  };
  return (
    <View style={styles.card} testID={`delivery-card-${item.id}`}>
      <View style={styles.cardTop}>
        <Text style={styles.number}>
          {t('deliveries.mobile.order_number', { number: item.orderNumber })}
        </Text>
        <Text style={styles.at}>{at}</Text>
      </View>
      <Text style={styles.party} numberOfLines={2}>
        {item.buyerName ?? t('deliveries.mobile.closed_business')}
        <Text style={styles.branch}> · {item.branchName}</Text>
      </Text>
      <Text style={styles.address}>{item.addressLine}</Text>
      {item.contactName !== null && (
        <Text style={styles.contact}>
          {t('deliveries.mobile.contact')}: {item.contactName}
        </Text>
      )}
      <View style={styles.amountBox}>
        <Text style={styles.amountLabel}>{t('deliveries.mobile.amount_to_collect')}</Text>
        <Text style={styles.amount} testID={`delivery-amount-${item.id}`}>
          {courierAmountText(item, i18n.language)}
        </Text>
      </View>
      {(links.phoneUrl !== null || links.mapUrl !== null) && (
        <View style={styles.actions}>
          {links.phoneUrl !== null && (
            <ActionButton
              label={t('deliveries.mobile.call')}
              onPress={() => {
                open(links.phoneUrl ?? '');
              }}
              testID={`delivery-call-${item.id}`}
            />
          )}
          {links.mapUrl !== null && (
            <ActionButton
              label={t('deliveries.mobile.map')}
              onPress={() => {
                open(links.mapUrl ?? '');
              }}
              testID={`delivery-map-${item.id}`}
            />
          )}
        </View>
      )}
      {queued ? (
        <View style={styles.queued} testID={`delivery-queued-${item.id}`}>
          <Text style={styles.queuedText}>{t('deliveries.mobile.queued_badge')}</Text>
        </View>
      ) : (
        <>
          {canDepart(item, permissions) && (
            <Primary
              label={t('deliveries.mobile.depart')}
              busy={busy}
              onPress={onDepart}
              testID={`delivery-depart-${item.id}`}
            />
          )}
          {canMarkDelivery(item, permissions) && (
            <Primary
              label={t('deliveries.mobile.deliver')}
              onPress={onDeliver}
              testID={`delivery-deliver-${item.id}`}
            />
          )}
        </>
      )}
    </View>
  );
}

/** F5.2b-AC4: gönderilemeyen / süresi dolan kayıt; neden ve "Sil". */
function RejectedRecord({ record }: { readonly record: QueueRecord }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.rejected} testID={`delivery-rejected-${record.id}`}>
      <Text style={styles.rejectedTitle}>
        {t(
          record.kind === 'delivered'
            ? 'deliveries.mobile.rejected_delivered'
            : 'deliveries.mobile.rejected_failed',
          { number: record.orderNumber },
        )}
      </Text>
      <Text style={ui.meta}>
        {record.state === 'expired'
          ? t('deliveries.mobile.rejected_expired')
          : t(`errors.${record.errorCode ?? 'INTERNAL_ERROR'}`)}
      </Text>
      <Secondary
        label={t('deliveries.mobile.rejected_remove')}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          // Silinemezse düğme yeniden açılır; kargocu tekrar dener.
          deliveryQueue()
            .discard(record)
            .then(
              () => {
                setBusy(false);
              },
              () => {
                setBusy(false);
              },
            );
        }}
      />
    </View>
  );
}

export function DeliveriesScreen({
  businessId,
  userId,
  permissions,
  timezone,
}: {
  readonly businessId: string | undefined;
  readonly userId: string;
  readonly permissions: readonly { readonly code: string }[];
  readonly timezone: string | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const allowed = canUseCourierScreen(permissions);
  const records = useQueueRecords(userId);
  const pending = records.filter((record) => record.state === 'pending');
  const rejected = records.filter((record) => record.state !== 'pending');
  const queuedIds = new Set(pending.map((record) => record.deliveryId));
  const [sending, setSending] = useState(false);

  // Ekran odağında bekleyen kayıtlar gönderilmeye çalışılır.
  useFocusEffect(
    useCallback(() => {
      void kickDeliveryQueue();
    }, []),
  );
  const list = useMyDeliveries(businessId, allowed);
  const depart = useDepart(businessId);
  const [confirming, setConfirming] = useState<CourierDeliveryView | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const [departError, setDepartError] = useState<string | undefined>();

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const sections = courierDeliverySections(items);
  const rows: Row[] = [];
  if (sections.toDepart.length > 0) {
    rows.push({ kind: 'header', key: 'to_depart', count: sections.toDepart.length });
    rows.push(...sections.toDepart.map((item): Row => ({ kind: 'card', item })));
  }
  if (sections.inTransit.length > 0) {
    rows.push({ kind: 'header', key: 'in_transit', count: sections.inTransit.length });
    rows.push(...sections.inTransit.map((item): Row => ({ kind: 'card', item })));
  }

  const formatAt = (iso: string) =>
    formatDateTime(iso, i18n.language, {
      user: timezone,
      business: null,
      country: COUNTRY_TIMEZONE,
    });

  const confirmDepart = () => {
    // Çift dokunuşta tek istek: sürerken ikinci çağrı yok sayılır.
    if (confirming === undefined || depart.isPending) return;
    const target = confirming;
    setDepartError(undefined);
    depart.mutate(target.id, {
      onSuccess: () => {
        setConfirming(undefined);
        setNotice(t('deliveries.mobile.departed'));
      },
      onError: (error) => {
        const status = error instanceof DeliveryError ? error.status : 0;
        const outcome = departErrorOutcome(status);
        if (outcome === 'changed') {
          setConfirming(undefined);
          setNotice(t('deliveries.mobile.changed'));
        } else if (outcome === 'gone') {
          setConfirming(undefined);
          setNotice(t('deliveries.mobile.gone'));
        } else if (outcome === 'no_access') {
          setConfirming(undefined);
          setNotice(t('deliveries.mobile.no_access'));
        } else {
          setDepartError(
            error instanceof DeliveryError
              ? t(`errors.${error.code}`)
              : t('deliveries.mobile.offline_action'),
          );
        }
      },
    });
  };

  const header = (
    <View style={styles.header}>
      <BackLink fallback="/" />
      <Text style={ui.eyebrow}>{t('deliveries.mobile.eyebrow')}</Text>
      <Text style={ui.title} accessibilityRole="header">
        {t('deliveries.mobile.title')}
      </Text>
      <Text style={ui.meta}>{t('deliveries.mobile.description')}</Text>
      {notice !== undefined && (
        <View style={styles.notice} accessibilityLiveRegion="polite" testID="deliveries-notice">
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}
      {pending.length > 0 && (
        <View style={styles.pending} testID="deliveries-pending">
          <Text style={styles.pendingText}>
            {t('deliveries.mobile.pending_count', { count: pending.length })}
          </Text>
          <Secondary
            label={sending ? t('deliveries.mobile.loading') : t('deliveries.mobile.send_now')}
            disabled={sending}
            onPress={() => {
              setSending(true);
              void kickDeliveryQueue().finally(() => {
                setSending(false);
              });
            }}
            testID="deliveries-send-now"
          />
        </View>
      )}
      {allowed && rejected.map((record) => <RejectedRecord key={record.id} record={record} />)}
    </View>
  );

  let empty: ReactElement | undefined;
  if (!allowed) {
    empty = (
      <InfoCard
        title={t('deliveries.mobile.no_access_title')}
        body={t('deliveries.mobile.no_access_body')}
        testID="deliveries-no-access"
      />
    );
  } else if (list.isError) {
    // Ağ yoksa istek hiç yanıt almaz (DeliveryError değil): çevrimdışı uyarısı.
    empty =
      list.error instanceof DeliveryError ? (
        <InfoCard
          tone="error"
          body={t(`errors.${list.error.code}`)}
          action={{
            label: t('browse.mobile.retry'),
            onPress: () => {
              void list.refetch();
            },
          }}
        />
      ) : (
        <OfflineRetry
          busy={list.isRefetching}
          onRetry={() => {
            void list.refetch();
          }}
        />
      );
  } else if (list.isLoading) {
    empty = <ActivityIndicator style={styles.loader} />;
  } else if (rows.length === 0) {
    empty = (
      <InfoCard
        title={t('deliveries.mobile.empty_title')}
        body={t('deliveries.mobile.empty_hint')}
        testID="deliveries-empty"
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={empty === undefined ? rows : []}
        keyExtractor={(row) => (row.kind === 'header' ? `h-${row.key}` : row.item.id)}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item: row }) =>
          row.kind === 'header' ? (
            <Text style={styles.section} accessibilityRole="header">
              {t(`deliveries.mobile.section.${row.key}`)} · {row.count}
            </Text>
          ) : (
            <DeliveryCard
              item={row.item}
              permissions={permissions}
              busy={depart.isPending && confirming?.id === row.item.id}
              at={formatAt(row.item.assignedAt)}
              queued={queuedIds.has(row.item.id)}
              onDeliver={() => {
                setNotice(undefined);
                router.push(`/deliveries/${row.item.id}`);
              }}
              onLinkFailed={() => {
                setNotice(t('deliveries.mobile.link_failed'));
              }}
              onDepart={() => {
                setNotice(undefined);
                setDepartError(undefined);
                setConfirming(row.item);
              }}
            />
          )
        }
        ListFooterComponent={
          empty === undefined && list.hasNextPage ? (
            <Secondary
              label={
                list.isFetchingNextPage
                  ? t('deliveries.mobile.loading')
                  : t('deliveries.mobile.load_more')
              }
              disabled={list.isFetchingNextPage}
              onPress={() => {
                void list.fetchNextPage();
              }}
              testID="deliveries-load-more"
            />
          ) : undefined
        }
        refreshing={list.isRefetching && !list.isFetchingNextPage}
        onRefresh={() => {
          setNotice(undefined);
          void list.refetch();
        }}
        testID="deliveries-screen"
      />
      {confirming !== undefined && (
        <Modal
          visible
          animationType="slide"
          transparent
          onRequestClose={() => {
            if (!depart.isPending) setConfirming(undefined);
          }}
        >
          <View style={styles.flex}>
            <Pressable
              style={styles.backdrop}
              accessibilityLabel={t('deliveries.mobile.confirm_cancel')}
              onPress={() => {
                if (!depart.isPending) setConfirming(undefined);
              }}
            />
            <View style={styles.sheet} testID="delivery-depart-sheet">
              <Text style={styles.sheetTitle} accessibilityRole="header">
                {t('deliveries.mobile.confirm_title')}
              </Text>
              <Text style={ui.meta}>
                {t('deliveries.mobile.confirm_body', { number: confirming.orderNumber })}
              </Text>
              {departError !== undefined && (
                <View style={ui.errorBox} accessibilityRole="alert">
                  <Text style={ui.errorText}>{departError}</Text>
                </View>
              )}
              <Primary
                label={t('deliveries.mobile.confirm_ok')}
                busy={depart.isPending}
                onPress={confirmDepart}
                testID="delivery-depart-confirm"
              />
              <Secondary
                label={t('deliveries.mobile.confirm_cancel')}
                disabled={depart.isPending}
                onPress={() => {
                  setConfirming(undefined);
                }}
              />
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  list: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  loader: { marginTop: space.xxl },
  section: {
    marginTop: space.md,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  notice: {
    borderRadius: radius.md,
    padding: space.md,
    backgroundColor: colors.successSoft,
  },
  noticeText: { fontSize: 14, fontWeight: '600', color: colors.successText },
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  number: { fontSize: 16, fontWeight: '700', color: colors.text },
  at: { fontSize: 12, color: colors.textMuted },
  party: { fontSize: 15, fontWeight: '600', color: colors.text },
  branch: { fontWeight: '400', color: colors.textMuted },
  address: { fontSize: 14, lineHeight: 20, color: colors.text },
  contact: { fontSize: 13, color: colors.textMuted },
  amountBox: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
  },
  amountLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  amount: { fontSize: 24, fontWeight: '700', color: colors.text },
  actions: { flexDirection: 'row', gap: space.sm },
  action: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  actionText: { fontSize: 14, fontWeight: '600', color: colors.text },
  backdrop: { flex: 1, backgroundColor: colors.backdrop },
  sheet: {
    gap: space.md,
    padding: space.xl,
    paddingBottom: space.xxl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.surface,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  queued: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    backgroundColor: colors.warningSoft,
  },
  queuedText: { fontSize: 14, fontWeight: '700', color: colors.warningText },
  pending: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
  },
  pendingText: { fontSize: 14, fontWeight: '600', color: colors.warningText },
  rejected: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.dangerSoft,
  },
  rejectedTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
});
