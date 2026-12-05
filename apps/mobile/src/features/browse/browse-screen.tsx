// Perakendecinin ürün ekranı — mobil (F3.12c; US-032 AC1–AC3; S1 = A, S2 = A; V1, V7; web F3.12b
// karşılığı). UX kararları:
// - Üstte geri, başlık, açıklama; birden çok aktif şube varsa şube çipleri (fiyat ve kapsam şubeye
//   bağlı). Altında arama kutusu (300 ms bekler; Latin/Kiril aynı sonuç, AC3) ve "Süzgəclər (n)"
//   düğmesi + seçili süzgeç varsa "Təmizlə". Arama kapalıysa (503) sarı uyarı, liste aramasız sürer.
// - Her ürün tek kart (tek sütun). Sonraki sayfa yalnız `nextCursor` ile, kaydırdıkça; kart yokken
//   devam varsa "Daha da axtar" düğmesi (kısa/boş sayfa ≠ son sayfa; Müfettiş #95). Aşağı çekince
//   yenilenir; süzgeç değişirken eski liste soluk kalır (yanıp sönme yok).
// - Boş durumlar ayrı: aktif şube yok, bağlı toptancı yok, süzgeçle sonuç yok ("Hamısını təmizlə").
//   Hata kartında "Yenidən cəhd et". "Daha önce aldıklarım" / favoriler F4.6 / F3.14 (V1).
// - F3.13 (US-033 AC1): arama kutusunun yanında "Skan" düğmesi kamerayı açar. Barkod okununca
//   barkod modu: arama ve süzgeç satırı yerine "Barkod: …" şeridi ("Yenidən skan et", "Təmizlə");
//   sorgu yalnız şube + `gtin`, eşleşme yoksa "Məhsul tapılmadı". Şerit kapanınca eski arama ve
//   süzgeçler aynen geri gelir (barkod modu onları silmez).
// - F4.1c: `cart.edit` izninde başlıkta satır sayılı "Səbət" düğmesi (seçili şubeyle sepete gider)
//   ve kartın altında "Səbətə at" / miktar seçici. Onay bekleyen sepette ekleme kapalı; bekleme ve
//   hata yalnız ilgili kartta. Arama 503'te metin sorgudan düşer; şube değişince eski liste kalmaz.
import {
  activeBrowseFilterCount,
  type BrowseFilters,
  browseQueryParams,
  BROWSE_QUERY_MAX,
  EMPTY_BROWSE_FILTERS,
  pickLocalizedText,
} from '@b2b/shared';
import { useRouter } from 'expo-router';
import { type ReactElement, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import { useUnits } from '../inventory/queries';
import { AddToCart } from '../cart/add-to-cart';
import { addBlockReason, canEditCart, cartLineCount, cartQtyByPackaging } from '../cart/cart-state';
import { useCart, useCartEditor } from '../cart/queries';
import { useShell } from '../shell/use-shell';
import { barcodeResultState } from './barcode';
import { BarcodeScanner } from './barcode-scanner';
import {
  browseErrorCode,
  browseFooter,
  browseScreenState,
  effectiveSearch,
  isSearchUnavailable,
  resolveBranch,
  shouldLoadMore,
} from './browse-state';
import { type FilterDraft, FilterSheet } from './filter-sheet';
import { BrowseProductCard } from './product-card';
import {
  useBarcodeProducts,
  useBrowseOptions,
  useBrowseProducts,
  useToggleFavorite,
} from './queries';

function InfoCard({
  title,
  body,
  tone = 'plain',
  action,
}: {
  readonly title?: string;
  readonly body: string;
  readonly tone?: 'plain' | 'error' | 'warning';
  readonly action?: { readonly label: string; readonly onPress: () => void };
}) {
  return (
    <View
      style={[
        styles.info,
        tone === 'error' && styles.infoError,
        tone === 'warning' && styles.infoWarning,
      ]}
      accessibilityRole={tone === 'plain' ? undefined : 'alert'}
    >
      {tone === 'plain' && (
        <View style={styles.infoIcon}>
          <Text style={styles.infoGlyph}>▢</Text>
        </View>
      )}
      {title !== undefined && <Text style={styles.infoTitle}>{title}</Text>}
      <Text
        style={[
          styles.infoBody,
          tone === 'error' && styles.infoBodyError,
          tone === 'warning' && styles.infoBodyWarning,
        ]}
      >
        {body}
      </Text>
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

export function BrowseScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const options = useBrowseOptions(businessId);
  const units = useUnits();
  const [selectedBranch, setSelectedBranch] = useState<string>();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<FilterDraft>({
    filters: EMPTY_BROWSE_FILTERS,
    brandName: '',
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcode, setBarcode] = useState<string | null>(null);
  const [searchOffFor, setSearchOffFor] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search);
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [search]);

  const branches = options.data?.branches ?? [];
  const branchId = resolveBranch(branches, selectedBranch);
  const filters: BrowseFilters = { ...draft.filters, q: effectiveSearch(q, searchOffFor) };
  const params =
    branchId === undefined || barcode !== null ? undefined : browseQueryParams(branchId, filters);
  const browse = useBrowseProducts(businessId, params);
  const scan = useBarcodeProducts(businessId, branchId, barcode);
  const favoriteToggle = useToggleFavorite(businessId);
  // Barkod modunda liste, sayfalama ve hata barkod sorgusundan gelir.
  const products = barcode === null ? browse : scan;
  const items =
    barcode === null
      ? (browse.data?.pages.flatMap((page) => page.items) ?? [])
      : (scan.data?.pages.flatMap((page) => page.page.items) ?? []);
  const count = activeBrowseFilterCount(draft.filters);
  const searchDown = barcode === null && (searchOffFor === q || isSearchUnavailable(browse.error));
  useEffect(() => {
    if (q !== '' && isSearchUnavailable(browse.error)) setSearchOffFor(q);
  }, [browse.error, q]);
  // F4.1c: sepet yalnız `cart.edit` izninde (S7 = A).
  const canEdit = canEditCart(shell.me?.activeBusiness?.permissions ?? []);
  const cart = useCart(canEdit ? businessId : undefined, branchId);
  const cartEditor = useCartEditor(businessId, branchId);
  const inCart = cartQtyByPackaging(cart.data);
  const state = browseScreenState({
    options: options.data,
    optionsError: options.isError,
    branchId,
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

  // Kart `memo`; işleyici sabit kalsın diye mutate'in kendisi (React Query'de kararlı) kullanılır.
  const { mutate: mutateFavorite } = favoriteToggle;
  const toggleFavorite = useCallback(
    (productId: string, favorite: boolean) => {
      mutateFavorite({ productId, favorite });
    },
    [mutateFavorite],
  );

  const clearAll = () => {
    setDraft({ filters: EMPTY_BROWSE_FILTERS, brandName: '' });
    setSearch('');
    setQ('');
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
      <Text style={styles.eyebrow}>{t('browse.eyebrow')}</Text>
      <Text style={styles.title} accessibilityRole="header">
        {t('browse.title')}
      </Text>
      <Text style={styles.meta}>{t('browse.description')}</Text>
      {canEdit && branchId !== undefined && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.push({ pathname: '/cart', params: { branch: branchId } });
          }}
          style={({ pressed: isPressed }) => [styles.cartButton, isPressed && pressed]}
          testID="browse-cart-link"
        >
          <Text style={styles.cartButtonText}>{t('cart.title')}</Text>
          {cartLineCount(cart.data) > 0 && (
            <View style={styles.cartBadge}>
              <Text style={styles.cartBadgeText}>{cartLineCount(cart.data)}</Text>
            </View>
          )}
        </Pressable>
      )}
      {branches.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityLabel={t('browse.branch')}
        >
          {branches.map((branch) => {
            const selected = branch.id === branchId;
            return (
              <Pressable
                key={branch.id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  setSelectedBranch(branch.id);
                }}
                style={({ pressed: isPressed }) => [
                  styles.chip,
                  selected && styles.chipActive,
                  isPressed && pressed,
                ]}
                testID={`browse-branch-${branch.id}`}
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
      {state === 'list' && barcode !== null && (
        <View style={styles.barcodeBar} testID="browse-barcode-bar">
          <Text style={styles.barcodeLabel}>{t('browse.barcode.active', { gtin: barcode })}</Text>
          <View style={styles.barcodeActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setScannerOpen(true);
              }}
              style={({ pressed: isPressed }) => [styles.filterButton, isPressed && pressed]}
              testID="browse-barcode-rescan"
            >
              <Text style={styles.filterText}>{t('browse.barcode.rescan')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setBarcode(null);
              }}
              style={({ pressed: isPressed }) => [styles.link, isPressed && pressed]}
              testID="browse-barcode-clear"
            >
              <Text style={styles.linkText}>{t('browse.clear')}</Text>
            </Pressable>
          </View>
        </View>
      )}
      {state === 'list' && barcode === null && (
        <>
          <View style={styles.searchRow}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('browse.search_placeholder')}
              placeholderTextColor={colors.textSubtle}
              maxLength={BROWSE_QUERY_MAX}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel={t('browse.search_label')}
              style={styles.search}
              testID="browse-search"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('browse.barcode.scan_label')}
              onPress={() => {
                setScannerOpen(true);
              }}
              style={({ pressed: isPressed }) => [styles.scanButton, isPressed && pressed]}
              testID="browse-scan"
            >
              <Text style={styles.scanText}>{t('browse.barcode.scan')}</Text>
            </Pressable>
          </View>
          {searchDown && <InfoCard tone="warning" body={t('browse.search_unavailable')} />}
          <View style={styles.toolbar}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSheetOpen(true);
              }}
              style={({ pressed: isPressed }) => [
                styles.filterButton,
                count > 0 && styles.filterButtonActive,
                isPressed && pressed,
              ]}
              testID="browse-filters"
            >
              <Text style={[styles.filterText, count > 0 && styles.filterTextActive]}>
                {count > 0 ? t('browse.filters_count', { count }) : t('browse.filters')}
              </Text>
            </Pressable>
            {count > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDraft({
                    filters: { ...EMPTY_BROWSE_FILTERS, q: draft.filters.q },
                    brandName: '',
                  });
                }}
                style={({ pressed: isPressed }) => [styles.link, isPressed && pressed]}
                testID="browse-clear"
              >
                <Text style={styles.linkText}>{t('browse.clear')}</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );

  let empty: ReactElement | undefined;
  let loading = false;
  switch (state) {
    case 'loading':
      loading = true;
      break;
    case 'options_error':
      empty = (
        <InfoCard
          tone="error"
          body={t(`errors.${browseErrorCode(options.error)}`)}
          action={{ label: t('browse.mobile.retry'), onPress: () => void options.refetch() }}
        />
      );
      break;
    case 'no_branch':
      empty = (
        <InfoCard title={t('browse.empty.no_branch')} body={t('browse.empty.no_branch_hint')} />
      );
      break;
    case 'no_sellers':
      empty = (
        <InfoCard title={t('browse.empty.no_sellers')} body={t('browse.empty.no_sellers_hint')} />
      );
      break;
    case 'list':
      if (barcode !== null) {
        const result = barcodeResultState({
          loaded: scan.data !== undefined,
          isError: scan.isError,
          itemCount: items.length,
          hasNextPage: scan.hasNextPage,
        });
        if (result === 'loading') loading = true;
        else if (result === 'error')
          empty = (
            <InfoCard
              tone="error"
              body={t(`errors.${browseErrorCode(scan.error)}`)}
              action={{ label: t('browse.mobile.retry'), onPress: () => void scan.refetch() }}
            />
          );
        else if (result === 'not_found')
          empty = (
            <InfoCard
              title={t('browse.barcode.not_found')}
              body={t('browse.barcode.not_found_hint')}
              action={{
                label: t('browse.barcode.rescan'),
                onPress: () => {
                  setScannerOpen(true);
                },
              }}
            />
          );
      } else if (products.isError && products.data === undefined) {
        // Arama kapalıysa uyarı başlıkta; ayrıca hata kartı gösterilmez.
        empty = searchDown ? undefined : (
          <InfoCard
            tone="error"
            body={t(`errors.${browseErrorCode(products.error)}`)}
            action={{ label: t('browse.mobile.retry'), onPress: () => void products.refetch() }}
          />
        );
      } else if (products.data === undefined) {
        loading = true;
      } else if (items.length === 0 && !products.hasNextPage) {
        empty = (
          <InfoCard
            title={t(
              draft.filters.favorites ? 'browse.favorites.empty' : 'browse.empty.no_results',
            )}
            body={t(
              draft.filters.favorites
                ? 'browse.favorites.empty_hint'
                : 'browse.empty.no_results_hint',
            )}
            {...(count > 0 || search !== ''
              ? { action: { label: t('browse.clear_all'), onPress: clearAll } }
              : {})}
          />
        );
      }
      break;
  }

  const footer = browseFooter({
    hasNextPage: products.hasNextPage,
    isFetchingNextPage: products.isFetchingNextPage,
    itemCount: items.length,
    loaded: products.data !== undefined,
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        // Sonraki sayfa hatasında yüklenmiş liste kalır (Müfettiş #98/#99 notu); altta yeniden dene.
        data={state === 'list' && !(products.isError && products.data === undefined) ? items : []}
        keyExtractor={(item) => item.variantId}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? <ActivityIndicator style={styles.loader} /> : empty}
        renderItem={({ item }) => (
          <View style={products.isPlaceholderData ? styles.stale : undefined}>
            <BrowseProductCard
              item={item}
              unitLabel={unitText(item.salesUnit)}
              onToggleFavorite={toggleFavorite}
              {...(canEdit && cart.data !== undefined
                ? {
                    cartAction: (
                      <AddToCart
                        item={item}
                        unitLabel={unitText(item.salesUnit)}
                        qtyInCart={inCart.get(item.packagingId) ?? null}
                        blockReason={addBlockReason(item, cart.data)}
                        busy={cartEditor.pending.has(item.packagingId)}
                        errorCode={cartEditor.errors.get(item.packagingId) ?? null}
                        onChange={cartEditor.change}
                      />
                    ),
                  }
                : {})}
            />
          </View>
        )}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (
            !products.isFetchNextPageError &&
            shouldLoadMore({
              hasNextPage: products.hasNextPage,
              isFetchingNextPage: products.isFetchingNextPage,
              itemCount: items.length,
            })
          ) {
            void products.fetchNextPage();
          }
        }}
        ListFooterComponent={
          products.isFetchNextPageError && items.length > 0 ? (
            <InfoCard
              tone="error"
              body={t(`errors.${browseErrorCode(products.error)}`)}
              action={{
                label: t('browse.mobile.retry'),
                onPress: () => void products.fetchNextPage(),
              }}
            />
          ) : favoriteToggle.isError ? (
            <Text style={styles.favoriteError} accessibilityRole="alert">
              {t('browse.favorites.error')}
            </Text>
          ) : footer === 'loading' ? (
            <ActivityIndicator style={styles.loader} />
          ) : footer === 'search_further' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void products.fetchNextPage()}
              style={({ pressed: isPressed }) => [styles.secondary, isPressed && pressed]}
              testID="browse-search-further"
            >
              <Text style={styles.secondaryText}>{t('browse.search_further')}</Text>
            </Pressable>
          ) : undefined
        }
        refreshing={products.isRefetching && !products.isFetchingNextPage}
        onRefresh={() => {
          void Promise.all([options.refetch(), products.refetch()]);
        }}
        testID="browse-screen"
      />
      {scannerOpen && (
        <BarcodeScanner
          onClose={() => {
            setScannerOpen(false);
          }}
          onScanned={(gtin) => {
            setScannerOpen(false);
            setBarcode(gtin);
          }}
        />
      )}
      {sheetOpen && options.data !== undefined && (
        <FilterSheet
          options={options.data}
          initial={draft}
          onClose={() => {
            setSheetOpen(false);
          }}
          onApply={(next) => {
            setDraft(next);
            setSheetOpen(false);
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
  searchRow: { flexDirection: 'row', alignItems: 'stretch', gap: space.sm },
  search: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.xl,
    fontSize: 16,
    color: colors.text,
    ...softShadow(1),
  },
  scanButton: {
    minHeight: 52,
    minWidth: 64,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.accent,
    ...softShadow(1),
  },
  scanText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
  barcodeBar: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  barcodeLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  barcodeActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterButton: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterButtonActive: { backgroundColor: colors.accentSoft, borderColor: colors.accentBorder },
  filterText: { fontSize: 14, fontWeight: '600', color: colors.text },
  filterTextActive: { color: colors.accent },
  link: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.sm },
  linkText: { fontSize: 15, fontWeight: '600', color: colors.accent },
  stale: { opacity: 0.6 },
  cartButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    ...softShadow(1),
  },
  cartButtonText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
  cartBadge: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  cartBadgeText: { fontSize: 12, fontWeight: '700', color: colors.onAccent },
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
  infoWarning: {
    backgroundColor: colors.warningSoft,
    alignItems: 'stretch',
    paddingVertical: space.md,
    shadowOpacity: 0,
    elevation: 0,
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
  infoBodyWarning: { color: colors.warningText, textAlign: 'left' },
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
  loader: { marginTop: space.xl },
  favoriteError: {
    marginTop: space.md,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
});
