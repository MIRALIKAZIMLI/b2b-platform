// Perakendecinin şube sepeti — mobil (F4.1c; US-040 AC1–AC4; S1 = B, S2 = A, S4 = A, S5 = A,
// S7 = A; web F4.1b karşılığı). UX kararları:
// - Üstte geri, başlık, açıklama; birden çok aktif şube varsa şube çipleri (ürün ekranından gelince
//   aynı şube seçili, `?branch=`).
// - Her toptancı ayrı kart (her toptancı ayrı sipariş olur, ADR-0015): satırlar, uyarılar, ara
//   toplam / KDV / ödenecek. Altta özet kartı: toptancı başına ödenecek ve uyarılı grup sayısı.
//   Toptancılar toplanmaz (para birimleri karışabilir). Tutarlar yalnız sunucudan.
// - Satır miktarı "−/+" veya elle; istek sürerken yalnız o satır kilitli (satır bazlı gösterge),
//   hata o satırın altında. Aşağı çekince yenilenir (güncel fiyat).
// - F4.2b: gönderim kartı özetin altında; onay bekleyen sepet çalışana salt okunur, onaylayıcıya
//   düzenlenebilir (K2) ve "Təsdiqlə və göndər" / "Geri göndər". Sonuç kartı başlıkta, sepet
//   boşalsa da görünür (ayrıntı `cart-submit.tsx`).
// - İzin yok / şube kapsam dışı: genel hata değil, "erişim yok" kartı (Müfettiş #107 notu).
import {
  browseCurrency,
  type CartResultView,
  cartEditable,
  cartResultView,
  cartSubmitMode,
  cartSubmitPermissions,
  formatDateTime,
  formatMoney,
  pickLocalizedText,
} from '@b2b/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactElement, useMemo, useState } from 'react';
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
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import { resolveBranch } from '../browse/browse-state';
import { useBrowseOptions } from '../browse/queries';
import { useUnits } from '../inventory/queries';
import { useShell } from '../shell/use-shell';
import type { Cart } from './api';
import { CartGroupCard } from './cart-group';
import { PendingBanner, ResultCard, ReturnedBanner, ReturnSheet, SubmitPanel } from './cart-submit';
import {
  canEditCart,
  cartErrorCode,
  cartLineCount,
  cartScreenState,
  cartWarningCount,
} from './cart-state';
import { useCart, useCartEditor, useCartSubmit } from './queries';

/** Ülke saat dilimi (web `admin-sellers/form` DEFAULT_TIMEZONE ile aynı). */
const COUNTRY_TIMEZONE = 'Asia/Baku';

function InfoCard({
  title,
  body,
  tone = 'plain',
  action,
}: {
  readonly title?: string;
  readonly body: string;
  readonly tone?: 'plain' | 'error';
  readonly action?: { readonly label: string; readonly onPress: () => void };
}) {
  return (
    <View
      style={[styles.info, tone === 'error' && styles.infoError]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
    >
      {tone === 'plain' && (
        <View style={styles.infoIcon}>
          <Text style={styles.infoGlyph}>▢</Text>
        </View>
      )}
      {title !== undefined && <Text style={styles.infoTitle}>{title}</Text>}
      <Text style={[styles.infoBody, tone === 'error' && styles.infoBodyError]}>{body}</Text>
      {action !== undefined && (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed: isPressed }) => [styles.secondary, isPressed && pressed]}
        >
          <Text style={styles.secondaryText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Summary({ cart }: { readonly cart: Cart }) {
  const { t, i18n } = useTranslation();
  const warnings = cartWarningCount(cart);
  return (
    <View style={styles.summary} testID="cart-summary">
      <Text style={styles.summaryTitle}>{t('cart.summary.title')}</Text>
      <Text style={styles.summaryCounts}>
        {t('cart.summary.counts', { sellers: cart.groups.length, lines: cartLineCount(cart) })}
      </Text>
      <View style={styles.summaryList}>
        {cart.groups.map((group) => (
          <View key={group.sellerId} style={styles.summaryRow}>
            <Text style={styles.summarySeller} numberOfLines={1}>
              {group.sellerName}
            </Text>
            <Text style={styles.summaryAmount}>
              {group.total === null
                ? '—'
                : formatMoney(group.total, i18n.language, browseCurrency(group.total.currency))}
            </Text>
          </View>
        ))}
      </View>
      {warnings > 0 && (
        <View style={styles.summaryWarning}>
          <Text style={styles.summaryWarningText}>
            {t('cart.summary.warnings', { count: warnings })}
          </Text>
        </View>
      )}
      <Text style={styles.summaryNote}>{t('cart.summary.note')}</Text>
    </View>
  );
}

export function CartScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ branch?: string }>();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const canEdit = canEditCart(shell.me?.activeBusiness?.permissions ?? []);
  const options = useBrowseOptions(canEdit ? businessId : undefined);
  const units = useUnits();
  const [selectedBranch, setSelectedBranch] = useState<string | undefined>(params.branch);

  const branches = options.data?.branches ?? [];
  const branchId = resolveBranch(branches, selectedBranch);
  const cart = useCart(canEdit ? businessId : undefined, branchId);
  const editor = useCartEditor(businessId, branchId);
  const run = useCartSubmit(businessId, branchId);
  const [result, setResult] = useState<CartResultView | null>(null);
  const [returning, setReturning] = useState(false);
  const access = cartSubmitPermissions(shell.me?.activeBusiness?.permissions ?? []);
  const formatAt = (iso: string) =>
    formatDateTime(iso, i18n.language, {
      user: shell.me?.timezone ?? null,
      business: null,
      country: COUNTRY_TIMEZONE,
    });

  const unitText = useMemo(() => {
    const map = new Map(
      (units.data ?? []).map((unit) => [
        unit.code,
        pickLocalizedText(unit.abbreviation, i18n.language) ?? unit.code,
      ]),
    );
    return (code: string) => map.get(code) ?? code;
  }, [units.data, i18n.language]);

  const state = cartScreenState({
    canEdit,
    optionsLoaded: options.data !== undefined,
    optionsError: options.isError,
    branchId,
    cart: cart.data,
    cartError: cart.error,
  });
  const mode = cart.data === undefined ? 'none' : cartSubmitMode(cart.data, access);
  const editable = cart.data !== undefined && cartEditable(cart.data, access);
  const busy = run.submit.isPending || run.approve.isPending || run.giveBack.isPending;
  const resetActions = () => {
    setResult(null);
    run.submit.reset();
    run.approve.reset();
    run.giveBack.reset();
  };
  const onSubmit = () => {
    const before = cart.data;
    if (before === undefined || busy) return;
    setResult(null);
    run.approve.reset();
    run.submit.mutate(undefined, {
      onSuccess: (outcome) => {
        if (outcome.kind === 'sent') setResult(cartResultView(outcome.result, before));
      },
    });
  };
  const onApprove = () => {
    const before = cart.data;
    if (before === undefined || busy) return;
    setResult(null);
    run.submit.reset();
    run.approve.mutate(undefined, {
      onSuccess: (sent) => {
        setResult(cartResultView(sent, before));
      },
    });
  };

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          router.back();
        }}
        style={({ pressed: isPressed }) => [styles.back, isPressed && pressed]}
      >
        <Text style={styles.backText}>← {t('browse.mobile.back')}</Text>
      </Pressable>
      <Text style={styles.eyebrow}>{t('cart.eyebrow')}</Text>
      <Text style={styles.title} accessibilityRole="header">
        {t('cart.title')}
      </Text>
      <Text style={styles.meta}>{t('cart.description')}</Text>
      {branches.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityLabel={t('cart.branch')}
        >
          {branches.map((branch) => {
            const selected = branch.id === branchId;
            return (
              <Pressable
                key={branch.id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  resetActions();
                  setSelectedBranch(branch.id);
                }}
                style={({ pressed: isPressed }) => [
                  styles.chip,
                  selected && styles.chipActive,
                  isPressed && pressed,
                ]}
                testID={`cart-branch-${branch.id}`}
              >
                <Text
                  style={[styles.chipText, selected && styles.chipTextActive]}
                  numberOfLines={1}
                >
                  {branch.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {result !== null && (
        <ResultCard
          result={result}
          onClose={() => {
            setResult(null);
          }}
        />
      )}
      {state === 'list' && cart.data?.status === 'pending_approval' && (
        <PendingBanner cart={cart.data} approver={mode === 'approve'} formatAt={formatAt} />
      )}
      {state === 'list' && cart.data?.status === 'open' && cart.data.returnNote !== null && (
        <ReturnedBanner note={cart.data.returnNote} />
      )}
    </View>
  );

  const toProducts = () => {
    router.push('/products');
  };

  let empty: ReactElement | undefined;
  switch (state) {
    case 'loading':
      empty = <ActivityIndicator style={styles.loader} />;
      break;
    case 'no_access':
      empty = <InfoCard title={t('cart.no_access')} body={t('cart.no_access_hint')} />;
      break;
    case 'error':
      empty = (
        <InfoCard
          tone="error"
          body={t(`errors.${cartErrorCode(options.isError ? options.error : cart.error)}`)}
          action={{
            label: t('browse.mobile.retry'),
            onPress: () => {
              void options.refetch();
              void cart.refetch();
            },
          }}
        />
      );
      break;
    case 'no_branch':
      empty = <InfoCard title={t('cart.empty.no_branch')} body={t('cart.empty.no_branch_hint')} />;
      break;
    case 'empty':
      empty = (
        <InfoCard
          title={t('cart.empty.title')}
          body={t('cart.empty.body')}
          action={{ label: t('cart.empty.action'), onPress: toProducts }}
        />
      );
      break;
    case 'list':
      break;
  }

  const groups = state === 'list' ? (cart.data?.groups ?? []) : [];
  const actions = {
    editable,
    pending: editor.pending,
    errors: editor.errors,
    onChange: editor.change,
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={groups}
        keyExtractor={(group) => group.sellerId}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item }) => (
          <CartGroupCard group={item} unitText={unitText} actions={actions} />
        )}
        ListFooterComponent={
          state === 'list' && cart.data !== undefined ? (
            <View style={styles.footer}>
              <Summary cart={cart.data} />
              <SubmitPanel
                cart={cart.data}
                mode={mode}
                busy={busy}
                error={run.submit.error ?? run.approve.error}
                onSubmit={onSubmit}
                onApprove={onApprove}
                onReturn={() => {
                  run.giveBack.reset();
                  setReturning(true);
                }}
              />
              <Pressable
                accessibilityRole="button"
                onPress={toProducts}
                style={({ pressed: isPressed }) => [styles.secondary, isPressed && pressed]}
                testID="cart-back-to-products"
              >
                <Text style={styles.secondaryText}>{t('cart.back_to_products')}</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        refreshing={cart.isRefetching}
        onRefresh={() => {
          void Promise.all([options.refetch(), cart.refetch()]);
        }}
        testID="cart-screen"
      />
      {returning && (
        <ReturnSheet
          busy={run.giveBack.isPending}
          error={run.giveBack.error}
          onClose={() => {
            setReturning(false);
          }}
          onConfirm={(note) => {
            run.giveBack.mutate(note, {
              onSuccess: () => {
                setReturning(false);
              },
            });
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl * 2 },
  header: { gap: space.md, marginBottom: space.sm },
  back: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center' },
  backText: { fontSize: 15, fontWeight: '600', color: colors.accent },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  chips: { gap: space.sm, paddingVertical: 2 },
  chip: {
    minHeight: touchTarget,
    maxWidth: 220,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.onAccent },
  loader: { marginTop: space.xl },
  footer: { gap: space.md },
  summary: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  summaryTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  summaryCounts: { fontSize: 12, color: colors.textMuted },
  summaryList: {
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  summarySeller: { flex: 1, fontSize: 14, color: colors.textMuted },
  summaryAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  summaryWarning: {
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.warningSoft,
  },
  summaryWarningText: { fontSize: 12, color: colors.warningText },
  summaryNote: { fontSize: 12, lineHeight: 17, color: colors.textSubtle },
  info: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: space.xxl,
    paddingHorizontal: space.xl,
    ...softShadow(1),
  },
  infoError: {
    backgroundColor: colors.dangerSoft,
    alignItems: 'stretch',
    paddingVertical: space.xl,
  },
  infoIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  infoGlyph: { fontSize: 22, color: colors.accent },
  infoTitle: { fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' },
  infoBody: { fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'center' },
  infoBodyError: { color: colors.danger, fontWeight: '500', textAlign: 'left' },
  secondary: {
    alignSelf: 'stretch',
    minHeight: touchTarget,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    marginTop: space.sm,
  },
  secondaryText: { fontSize: 14, fontWeight: '600', color: colors.text },
});
