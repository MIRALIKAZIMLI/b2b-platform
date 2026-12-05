// F4.1c sepet grubu — mobil (US-040 AC2–AC4; web F4.1b `cart-group.tsx` karşılığı): bir toptancının
// satırları, ara toplam, KDV, ödenecek; en az sipariş tutarı (S5 = A, KDV dahil) ve kredi limiti
// (S4 = A, yalnız uyarı) uyarıları. Satır durumları openapi `CartLine.status`: alınamaz / fiyat yok /
// stokta yok satırı yalnız azaltılır veya silinir. Değişen fiyat (AC4) eski fiyat üstü çizili +
// rozet; kademe (US-037 AC1), stok uyarısı (S2 = A) ve yuvarlama (AC3) satırın altında.
// Tüm tutarlar sunucudan; istemci para hesaplamaz.
import { browseCurrency, formatMoney, type MoneyView } from '@b2b/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';
import type { CartGroup, CartLine } from './api';
import { lineRule } from './cart-state';
import { QtyStepper } from './qty-stepper';

export interface CartLineActions {
  readonly editable: boolean;
  readonly pending: ReadonlySet<string>;
  /** Ambalaj → son başarısız isteğin hata kodu. */
  readonly errors: ReadonlyMap<string, string>;
  readonly onChange: (packagingId: string, qty: string) => void;
}

type Tone = 'neutral' | 'warning' | 'accent' | 'success';

const PILL: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: colors.surfaceMuted, fg: colors.textMuted },
  warning: { bg: colors.warningSoft, fg: colors.warningText },
  accent: { bg: colors.accentSoft, fg: colors.accent },
  success: { bg: colors.successSoft, fg: colors.successText },
};

function Pill({ tone, children }: { readonly tone: Tone; readonly children: ReactNode }) {
  return (
    <View style={[styles.pill, { backgroundColor: PILL[tone].bg }]}>
      <Text style={[styles.pillText, { color: PILL[tone].fg }]}>{children}</Text>
    </View>
  );
}

function useMoney() {
  const { i18n } = useTranslation();
  return (value: MoneyView | null) =>
    value === null ? '—' : formatMoney(value, i18n.language, browseCurrency(value.currency));
}

function CartLineRow({
  line,
  unitLabel,
  actions,
}: {
  readonly line: CartLine;
  readonly unitLabel: string;
  readonly actions: CartLineActions;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  const busy = actions.pending.has(line.packagingId);
  const errorCode = actions.errors.get(line.packagingId) ?? null;
  const muted = line.status === 'unavailable';

  return (
    <View
      style={[styles.line, muted && styles.muted]}
      testID={`cart-line-${line.packagingId}`}
      accessibilityLabel={line.name}
    >
      <View style={styles.lineHead}>
        <Text style={styles.lineName} numberOfLines={2}>
          {line.name}
        </Text>
        <Text style={styles.lineTotal} testID="cart-line-total">
          {money(line.lineTotal)}
        </Text>
      </View>
      <View style={styles.pills}>
        {line.status === 'unavailable' && (
          <Pill tone="neutral">{t('cart.status.unavailable')}</Pill>
        )}
        {line.status === 'no_price' && <Pill tone="warning">{t('cart.status.no_price')}</Pill>}
        {line.status === 'blocked_by_stock' && (
          <Pill tone="warning">{t('cart.status.blocked_by_stock')}</Pill>
        )}
        {line.priceChanged && <Pill tone="accent">{t('cart.price_changed')}</Pill>}
        {line.tierApplied && <Pill tone="success">{t('cart.tier_applied')}</Pill>}
      </View>
      <Text style={styles.lineMeta}>
        {line.sku !== null && <Text style={styles.sku}>{line.sku} · </Text>}
        {line.price.finalUnitPrice !== null && line.status !== 'unavailable' && (
          <Text style={styles.unitPrice}>
            {money(line.price.finalUnitPrice)}
            {unitLabel !== '' && ` / ${unitLabel}`}
            {line.priceChanged && line.previousUnitPrice !== null && (
              <Text style={styles.previous}> {money(line.previousUnitPrice)}</Text>
            )}
            {' · '}
          </Text>
        )}
        {t('cart.added_by', { name: line.addedBy.name })}
      </Text>
      {line.stockWarning !== null && (
        <Text style={styles.stockWarning}>
          {t('cart.stock_warning', { qty: line.stockWarning.availableQty, unit: unitLabel })}
        </Text>
      )}
      {line.qtyRounded && line.requestedQty !== null && (
        <Text style={styles.rounded}>
          {t('cart.rounded', { requested: line.requestedQty, qty: line.qty, unit: unitLabel })}
        </Text>
      )}
      {actions.editable ? (
        <View style={styles.lineActions}>
          <View style={styles.stepper}>
            <QtyStepper
              qty={line.qty}
              rule={lineRule(line)}
              unitLabel={unitLabel}
              busy={busy}
              canIncrease={line.status === 'ok'}
              onChange={(qty) => {
                actions.onChange(line.packagingId, qty);
              }}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cart.remove', { name: line.name })}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => {
              actions.onChange(line.packagingId, '0');
            }}
            style={({ pressed: isPressed }) => [
              styles.remove,
              busy && styles.disabled,
              isPressed && pressed,
            ]}
            testID="cart-line-remove"
          >
            {busy ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Text style={styles.removeGlyph}>✕</Text>
            )}
          </Pressable>
        </View>
      ) : (
        <Text style={styles.readOnlyQty}>
          {line.qty} {unitLabel}
        </Text>
      )}
      {errorCode !== null && (
        <Text style={styles.error} accessibilityRole="alert">
          {t(`errors.${errorCode}`)}
        </Text>
      )}
    </View>
  );
}

function Notice({
  tone,
  children,
}: {
  readonly tone: 'warning' | 'neutral';
  readonly children: string;
}) {
  return (
    <View style={[styles.notice, tone === 'warning' ? styles.noticeWarning : styles.noticeNeutral]}>
      <Text style={tone === 'warning' ? styles.noticeWarningText : styles.noticeNeutralText}>
        {children}
      </Text>
    </View>
  );
}

function TotalRow({
  label,
  value,
  strong = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
}) {
  return (
    <View style={styles.totalRow}>
      <Text style={strong ? styles.totalLabelStrong : styles.totalLabel}>{label}</Text>
      <Text style={strong ? styles.totalValueStrong : styles.totalValue}>{value}</Text>
    </View>
  );
}

export function CartGroupCard({
  group,
  unitText,
  actions,
}: {
  readonly group: CartGroup;
  /** Birim kodu → kullanıcının dilinde kısa ad. */
  readonly unitText: (code: string) => string;
  readonly actions: CartLineActions;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  return (
    <View style={styles.card} testID={`cart-group-${group.sellerId}`}>
      <View style={styles.cardHead}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{group.sellerName.slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={styles.seller} numberOfLines={1} accessibilityRole="header">
          {group.sellerName}
        </Text>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{group.items.length}</Text>
        </View>
      </View>
      {group.items.map((line, index) => (
        <View key={line.packagingId} style={index > 0 ? styles.divider : undefined}>
          <CartLineRow
            line={line}
            unitLabel={line.salesUnit === null ? '' : unitText(line.salesUnit)}
            actions={actions}
          />
        </View>
      ))}
      <View style={styles.footer}>
        {!group.connectionActive && <Notice tone="neutral">{t('cart.connection_inactive')}</Notice>}
        {group.belowMinimum && (
          <Notice tone="warning">
            {t('cart.below_minimum', { amount: money(group.minOrderAmount) })}
          </Notice>
        )}
        {group.creditLimitWarning && (
          <Notice tone="warning">
            {t('cart.credit_limit_warning', { amount: money(group.creditLimit) })}
          </Notice>
        )}
        <View style={styles.totals} testID="cart-group-totals">
          <TotalRow label={t('cart.subtotal')} value={money(group.subtotal)} />
          <TotalRow label={t('cart.vat')} value={money(group.vatTotal)} />
          <TotalRow label={t('cart.total')} value={money(group.total)} strong />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...softShadow(1),
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
    backgroundColor: colors.background,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  avatarText: { fontSize: 13, fontWeight: '700', color: colors.onAccent },
  seller: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  countBadge: {
    minWidth: 24,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
  },
  countText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  divider: { borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  line: { padding: space.lg, gap: space.sm },
  muted: { opacity: 0.7 },
  lineHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  lineName: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.text },
  lineTotal: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: 11, fontWeight: '600' },
  lineMeta: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  sku: { color: colors.textSubtle, fontVariant: ['tabular-nums'] },
  unitPrice: { color: colors.text, fontVariant: ['tabular-nums'] },
  previous: { color: colors.textSubtle, textDecorationLine: 'line-through' },
  stockWarning: { fontSize: 12, lineHeight: 17, color: colors.warningText },
  rounded: { fontSize: 12, lineHeight: 17, color: colors.accent },
  lineActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepper: { flex: 1 },
  remove: {
    width: touchTarget + 8,
    height: touchTarget + 8,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerSoft,
  },
  disabled: { opacity: 0.4 },
  removeGlyph: { fontSize: 16, fontWeight: '700', color: colors.danger },
  readOnlyQty: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  error: { fontSize: 12, fontWeight: '600', color: colors.danger },
  footer: {
    gap: space.sm,
    padding: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
    backgroundColor: colors.background,
  },
  notice: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  noticeWarning: { backgroundColor: colors.warningSoft, borderColor: colors.warningSoft },
  noticeNeutral: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
  noticeWarningText: { fontSize: 12, lineHeight: 17, color: colors.warningText },
  noticeNeutralText: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  totals: { gap: space.xs, marginTop: space.xs },
  totalRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  totalLabel: { fontSize: 13, color: colors.textMuted },
  totalValue: { fontSize: 13, color: colors.text, fontVariant: ['tabular-nums'] },
  totalLabelStrong: { fontSize: 14, fontWeight: '700', color: colors.text },
  totalValueStrong: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
});
