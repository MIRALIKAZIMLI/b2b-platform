// Ürün süzgeçleri sayfası — mobil (F3.12c; US-032 AC2). UX kararları:
// - Alttan açılan sayfa; seçimler önce taslakta tutulur, "Göstər" ile uygulanır (her dokunuşta
//   istek gitmez). "Təmizlə" taslağı boşaltır (arama kutusu korunur).
// - Toptancı: sarmalanan çipler (çok seçim; uzun listede sayfa içinde kaydırılır, Müfettiş #98 N5).
//   Onay kutusu yerine tema renkli çip (N1: tek stil).
// - Kategori: seçili satır + dokununca açılan ağaç listesi ("Üst › Alt", girintili).
// - Marka: arama kutusu + en çok 8 sonuç; seçilen marka "×" ile kaldırılan çip.
// - Fiyat aralığı: iki ondalık kutu; hata kutunun altında (web ile aynı `browsePriceErrors`).
// - Favorilərim (F3.14), stokta olanlar, yeni eklenenler: anahtar (Switch). Tüm satırlar ≥44 pt, basınca geri bildirim.
import {
  type BrowseFilters,
  browsePriceErrors,
  categoryOptions,
  EMPTY_BROWSE_FILTERS,
} from '@b2b/shared';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import type { BrowseOptions } from './api';
import { toggleSellerId } from './browse-state';
import { useBrandOptions, useCategories } from './queries';

export interface FilterDraft {
  readonly filters: BrowseFilters;
  readonly brandName: string;
}

export function FilterSheet({
  options,
  initial,
  onApply,
  onClose,
}: {
  readonly options: BrowseOptions;
  readonly initial: FilterDraft;
  readonly onApply: (draft: FilterDraft) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState(initial.filters);
  const [brandName, setBrandName] = useState(initial.brandName);
  const edit = (patch: Partial<BrowseFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
  };
  const priceErrors = browsePriceErrors(filters);
  const priceError = priceErrors.priceMax ?? priceErrors.priceMin;
  const selected = new Set(filters.sellerIds);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t('browse.mobile.close')}
        />
        <View style={styles.sheet} testID="browse-filter-sheet">
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">
              {t('browse.filters')}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setFilters({ ...EMPTY_BROWSE_FILTERS, q: filters.q });
                setBrandName('');
              }}
              style={({ pressed: isPressed }) => [styles.link, isPressed && pressed]}
              testID="browse-filter-clear"
            >
              <Text style={styles.linkText}>{t('browse.clear')}</Text>
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            <Section title={t('browse.filter.sellers')}>
              <ScrollView style={styles.sellerBox} nestedScrollEnabled>
                <View style={styles.chips}>
                  {options.sellers.map((seller) => {
                    const on = selected.has(seller.id);
                    return (
                      <Pressable
                        key={seller.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        onPress={() => {
                          edit({
                            sellerIds: toggleSellerId(
                              options.sellers,
                              filters.sellerIds,
                              seller.id,
                            ),
                          });
                        }}
                        style={({ pressed: isPressed }) => [
                          styles.chip,
                          on && styles.chipActive,
                          isPressed && pressed,
                        ]}
                        testID={`browse-seller-${seller.id}`}
                      >
                        <Text
                          style={[styles.chipText, on && styles.chipTextActive]}
                          numberOfLines={1}
                        >
                          {on ? `✓ ${seller.name}` : seller.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </Section>

            <Section title={t('browse.filter.category')}>
              <CategoryPicker
                value={filters.categoryId}
                onChange={(categoryId) => {
                  edit({ categoryId });
                }}
              />
            </Section>

            <Section title={t('browse.filter.brand')}>
              <BrandPicker
                brandId={filters.brandId}
                brandName={brandName}
                onPick={(id, name) => {
                  edit({ brandId: id });
                  setBrandName(name);
                }}
              />
            </Section>

            <Section title={t('browse.filter.price')}>
              <View style={styles.priceRow}>
                <PriceInput
                  label={t('browse.filter.price_min')}
                  value={filters.priceMin}
                  invalid={priceErrors.priceMin !== undefined}
                  onChange={(priceMin) => {
                    edit({ priceMin });
                  }}
                  testID="browse-price-min"
                />
                <PriceInput
                  label={t('browse.filter.price_max')}
                  value={filters.priceMax}
                  invalid={priceErrors.priceMax !== undefined}
                  onChange={(priceMax) => {
                    edit({ priceMax });
                  }}
                  testID="browse-price-max"
                />
              </View>
              {priceError !== undefined && (
                <Text style={styles.error} accessibilityRole="alert">
                  {t(`browse.filter.price_error.${priceError}`)}
                </Text>
              )}
            </Section>

            <Section title={t('browse.filter.more')}>
              <Toggle
                label={t('browse.favorites.filter')}
                value={filters.favorites}
                onChange={(favorites) => {
                  edit({ favorites });
                }}
              />
              <Toggle
                label={t('browse.filter.in_stock')}
                value={filters.inStock}
                onChange={(inStock) => {
                  edit({ inStock });
                }}
              />
              <Toggle
                label={t('browse.filter.is_new')}
                value={filters.isNew}
                onChange={(isNew) => {
                  edit({ isNew });
                }}
              />
            </Section>
          </ScrollView>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onApply({ filters, brandName });
              }}
              style={({ pressed: isPressed }) => [styles.primary, isPressed && pressed]}
              testID="browse-filter-apply"
            >
              <Text style={styles.primaryText}>{t('browse.mobile.apply')}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Toggle({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => {
        onChange(!value);
      }}
      style={({ pressed: isPressed }) => [styles.toggle, isPressed && pressed]}
    >
      <Text style={styles.toggleText}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: colors.borderStrong }}
        thumbColor={colors.surface}
        accessibilityLabel={label}
      />
    </Pressable>
  );
}

function PriceInput({
  label,
  value,
  invalid,
  onChange,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly testID: string;
}) {
  return (
    <View style={styles.flex}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        maxLength={15}
        accessibilityLabel={label}
        placeholderTextColor={colors.textSubtle}
        style={[styles.input, invalid && styles.inputInvalid]}
        testID={testID}
      />
    </View>
  );
}

function CategoryPicker({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const [open, setOpen] = useState(false);
  const list = useMemo(
    () => categoryOptions(categories.data ?? [], i18n.language, undefined),
    [categories.data, i18n.language],
  );
  const current = list.find((option) => option.id === value);
  const row = (id: string, label: string, depth: number) => {
    const on = id === value;
    return (
      <Pressable
        key={id === '' ? 'all' : id}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        onPress={() => {
          onChange(id);
          setOpen(false);
        }}
        style={({ pressed: isPressed }) => [
          styles.option,
          { paddingLeft: space.md + (depth - 1) * space.lg },
          on && styles.optionActive,
          isPressed && pressed,
        ]}
      >
        <Text style={[styles.optionText, on && styles.optionTextActive]} numberOfLines={2}>
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={styles.pickerBox}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen((prev) => !prev);
        }}
        style={({ pressed: isPressed }) => [styles.select, isPressed && pressed]}
        testID="browse-category"
      >
        <Text style={styles.selectText} numberOfLines={1}>
          {current?.label ?? t('browse.filter.category_all')}
        </Text>
        <Text style={styles.chevron}>{open ? '▴' : '▾'}</Text>
      </Pressable>
      {open && (
        <ScrollView style={styles.optionList} nestedScrollEnabled>
          {row('', t('browse.filter.category_all'), 1)}
          {list.map((option) => row(option.id, option.label, option.depth))}
        </ScrollView>
      )}
    </View>
  );
}

function BrandPicker({
  brandId,
  brandName,
  onPick,
}: {
  readonly brandId: string;
  readonly brandName: string;
  readonly onPick: (id: string, name: string) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim().slice(0, 80));
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [search]);
  const brands = useBrandOptions(query, query !== '' && brandId === '');

  if (brandId !== '') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('browse.filter.brand_remove', { name: brandName })}
        onPress={() => {
          onPick('', '');
        }}
        style={({ pressed: isPressed }) => [
          styles.chip,
          styles.chipActive,
          styles.brandChip,
          isPressed && pressed,
        ]}
        testID="browse-brand-selected"
      >
        <Text style={[styles.chipText, styles.chipTextActive]} numberOfLines={1}>
          {brandName} ×
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.pickerBox}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={t('browse.filter.brand_search')}
        placeholderTextColor={colors.textSubtle}
        accessibilityLabel={t('browse.filter.brand_search')}
        autoCorrect={false}
        style={styles.input}
        testID="browse-brand-search"
      />
      {query !== '' &&
        (brands.data ?? []).slice(0, 8).map((brand) => (
          <Pressable
            key={brand.id}
            accessibilityRole="button"
            onPress={() => {
              onPick(brand.id, brand.name);
              setSearch('');
            }}
            style={({ pressed: isPressed }) => [styles.option, isPressed && pressed]}
          >
            <Text style={styles.optionText} numberOfLines={1}>
              {brand.name}
            </Text>
          </Pressable>
        ))}
      {query !== '' && brands.data?.length === 0 && (
        <Text style={styles.hint}>{t('browse.filter.brand_none')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.backdrop },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...softShadow(3),
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
    marginTop: space.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingTop: space.md,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  link: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.sm },
  linkText: { fontSize: 15, fontWeight: '600', color: colors.accent },
  content: { padding: space.xl, paddingTop: space.md, gap: space.xl },
  section: { gap: space.sm },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  sellerBox: { maxHeight: 176 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touchTarget,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.accentSoft, borderColor: colors.accentBorder },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.accent },
  brandChip: { alignSelf: 'flex-start' },
  pickerBox: { gap: space.xs },
  select: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
  },
  selectText: { flex: 1, fontSize: 15, color: colors.text },
  chevron: { fontSize: 14, color: colors.textMuted },
  optionList: {
    maxHeight: 260,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  option: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.md,
  },
  optionActive: { backgroundColor: colors.accentSoft },
  optionText: { fontSize: 15, color: colors.text },
  optionTextActive: { color: colors.accent, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.textSubtle, paddingHorizontal: space.md },
  priceRow: { flexDirection: 'row', gap: space.md },
  inputLabel: { fontSize: 12, color: colors.textMuted, marginBottom: space.xs },
  input: {
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  inputInvalid: { borderColor: colors.danger },
  error: { fontSize: 13, fontWeight: '500', color: colors.danger },
  toggle: {
    minHeight: touchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
  },
  toggleText: { flex: 1, fontSize: 15, color: colors.text },
  actions: {
    padding: space.xl,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  primary: {
    minHeight: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...softShadow(2),
  },
  primaryText: { fontSize: 16, fontWeight: '700', color: colors.onAccent },
});
