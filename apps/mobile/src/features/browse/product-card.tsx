// Perakendeci ürün kartı — mobil (F3.12c; US-032 AC1; S1 = A en küçük satış birimi; V7).
// Görsel (yoksa sakin yer tutucu) + toptancı etiketi → ad → marka ve özellikler → SKU →
// büyük yazıyla fiyat "/ birim", indirimde eski fiyat üstü çizili → ƏDV notu, en az sipariş, stok.
// Kart dokunulamaz (ayrıntı ekranı yok); F4.1c: `cart.edit` izninde altta "Səbətə at" (`cartAction`). F3.14: görselin sağ üstünde kalp
// düğmesi (44 pt dokunma alanı, basınca küçülür; favori kullanıcıya özel, ürün düzeyinde).
import { browseCurrency, browsePriceDisplay, formatMoney, type MoneyView } from '@b2b/shared';
import { memo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import type { BrowseProduct } from './api';
import { minOrderText, productMeta, type StockTone, stockTone } from './browse-state';

const TONE: Record<StockTone, { bg: string; fg: string; dot: string }> = {
  success: { bg: colors.successSoft, fg: colors.successText, dot: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warningText, dot: colors.warning },
  muted: { bg: colors.surfaceMuted, fg: colors.textMuted, dot: colors.mutedDot },
};

function StockBadge({ stock, unit }: { stock: BrowseProduct['stock']; unit: string }) {
  const { t } = useTranslation();
  const tone = stockTone(stock.state);
  if (tone === null) return null;
  const palette = TONE[tone];
  const label =
    stock.state === 'low'
      ? t('browse.stock.low', { qty: stock.lowQty ?? '', unit })
      : t(stock.state === 'in_stock' ? 'browse.stock.in_stock' : 'browse.stock.out_of_stock');
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]} testID="browse-stock">
      <View style={[styles.dot, { backgroundColor: palette.dot }]} />
      <Text style={[styles.badgeText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

function FavoriteButton({
  active,
  onToggle,
}: {
  readonly active: boolean;
  readonly onToggle: (favorite: boolean) => void;
}) {
  const { t } = useTranslation();
  const label = t(active ? 'browse.favorites.remove' : 'browse.favorites.add');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={8}
      onPress={() => {
        onToggle(!active);
      }}
      style={({ pressed: isPressed }) => [styles.favorite, isPressed && pressed]}
      testID="browse-favorite"
    >
      <Text style={[styles.favoriteGlyph, active && styles.favoriteActive]}>
        {active ? '\u2665' : '\u2661'}
      </Text>
    </Pressable>
  );
}

function BrowseProductCardView({
  item,
  unitLabel,
  onToggleFavorite,
  cartAction,
}: {
  readonly item: BrowseProduct;
  /** Satış biriminin kısa adı (kullanıcının dilinde). */
  readonly unitLabel: string;
  /** F3.14: verilmezse kalp gösterilmez. */
  readonly onToggleFavorite?: (productId: string, favorite: boolean) => void;
  /** F4.1c: "Səbətə at" / miktar seçici; verilmezse gösterilmez. */
  readonly cartAction?: ReactElement;
}) {
  const { t, i18n } = useTranslation();
  const price = browsePriceDisplay(item.price);
  const money = (value: MoneyView) =>
    formatMoney(value, i18n.language, browseCurrency(value.currency));
  const meta = productMeta(item);
  const minOrder = minOrderText(item);
  const vat =
    price.kind === 'price' && price.vatIncluded !== null
      ? t(price.vatIncluded ? 'browse.price.vat_included' : 'browse.price.vat_excluded')
      : null;
  const notes = [
    vat,
    minOrder === null ? null : t('browse.min_order', { qty: minOrder, unit: unitLabel }),
  ]
    .filter((part) => part !== null)
    .join(' · ');

  return (
    <View style={styles.card} testID={`browse-card-${item.variantId}`}>
      <View style={styles.media}>
        {item.imageUrl === null ? (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderGlyph} accessibilityElementsHidden>
              ▢
            </Text>
          </View>
        ) : (
          <Image
            source={{ uri: item.imageUrl }}
            style={styles.image}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        )}
        <View style={styles.seller}>
          <Text style={styles.sellerText} numberOfLines={1}>
            {item.sellerName}
          </Text>
        </View>
        {onToggleFavorite !== undefined && (
          <FavoriteButton
            active={item.isFavorite}
            onToggle={(favorite) => {
              onToggleFavorite(item.productId, favorite);
            }}
          />
        )}
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        {meta !== '' && (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        )}
        <Text style={styles.sku}>{item.sku}</Text>
        <View style={styles.footer}>
          <View testID="browse-price">
            {price.kind === 'none' ? (
              <Text style={styles.noPrice}>{t('browse.price.none')}</Text>
            ) : (
              <View style={styles.priceRow}>
                <Text style={styles.price}>
                  {money(price.final)}
                  <Text style={styles.unit}> / {unitLabel}</Text>
                </Text>
                {price.original !== null && (
                  <Text style={styles.original}>{money(price.original)}</Text>
                )}
              </View>
            )}
          </View>
          <View style={styles.footerRow}>
            <Text style={styles.note} numberOfLines={2}>
              {notes}
            </Text>
            <StockBadge stock={item.stock} unit={unitLabel} />
          </View>
          {cartAction}
        </View>
      </View>
    </View>
  );
}

export const BrowseProductCard = memo(BrowseProductCardView);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...softShadow(1),
  },
  media: { aspectRatio: 16 / 10, backgroundColor: colors.surfaceMuted },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  placeholderGlyph: { fontSize: 36, color: colors.borderStrong },
  seller: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    maxWidth: '70%',
    backgroundColor: colors.overlay,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    ...softShadow(1),
  },
  favorite: {
    position: 'absolute',
    top: space.sm,
    right: space.sm,
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
    ...softShadow(1),
  },
  favoriteGlyph: { fontSize: 22, lineHeight: 26, color: colors.textSubtle },
  favoriteActive: { color: colors.danger },
  sellerText: { fontSize: 12, fontWeight: '600', color: colors.text },
  body: { padding: space.lg, gap: space.xs },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted },
  sku: { fontSize: 11, color: colors.textSubtle, fontVariant: ['tabular-nums'] },
  footer: {
    marginTop: space.sm,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
    gap: space.sm,
  },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space.sm },
  price: { fontSize: 20, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, fontWeight: '400', color: colors.textMuted },
  original: {
    fontSize: 13,
    color: colors.textSubtle,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  noPrice: { fontSize: 15, fontWeight: '500', color: colors.textSubtle },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  note: { flex: 1, fontSize: 12, color: colors.textSubtle },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 12, fontWeight: '600' },
});
