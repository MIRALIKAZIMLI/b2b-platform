// "Borcum" ekranlarının ortak parçaları — mobil (F5.6c): tutar biçimi, özet kutusu, toptancı kartı.
// Tutar metni `formatMoney` ile biçimlenir (`number`'a çevrilmez, R65); işaret yerine etiket
// (`ledgerBalanceLabel`: "Borcum" / "Avansım" / "Hesab bağlıdır").
import {
  browseCurrency,
  formatMoney,
  type LedgerCounterpartyGroup,
  ledgerAbs,
  ledgerBalanceLabel,
  ledgerSign,
} from '@b2b/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, pressed, radius, softShadow, space } from '../../lib/theme';

export function money(amount: string, currency: string, language: string): string {
  return formatMoney({ amount, currency }, language, browseCurrency(currency));
}

type Tone = 'plain' | 'danger' | 'warning';

/** Özet kutusu: etiket + tutar; gecikmiş artıysa gül, 7 gün artıysa kehribar. */
export function AmountTile({
  label,
  value,
  tone = 'plain',
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: Tone;
  readonly testID?: string;
}) {
  return (
    <View
      style={[
        parts.tile,
        tone === 'danger' && parts.tileDanger,
        tone === 'warning' && parts.tileWarning,
      ]}
    >
      <Text style={parts.tileLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[
          parts.tileValue,
          tone === 'danger' && parts.dangerText,
          tone === 'warning' && parts.warningText,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        testID={testID}
      >
        {value}
      </Text>
    </View>
  );
}

export const overdueTone = (amount: string): Tone =>
  ledgerSign(amount) === 'positive' ? 'danger' : 'plain';
export const dueTone = (amount: string): Tone =>
  ledgerSign(amount) === 'positive' ? 'warning' : 'plain';

/** Üç kutu (bakiye, gecikmiş, 7 gün) tek para birimi için. */
export function AmountRow({
  balance,
  overdue,
  dueNext7Days,
  currency,
  testID,
}: {
  readonly balance: string;
  readonly overdue: string;
  readonly dueNext7Days: string;
  readonly currency: string;
  readonly testID?: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <View style={parts.row} testID={testID}>
      <AmountTile
        label={t(`ledger.balance_label.${ledgerBalanceLabel('buyer', balance)}`)}
        value={money(ledgerAbs(balance), currency, i18n.language)}
      />
      <AmountTile
        label={t('ledger.overdue')}
        value={money(overdue, currency, i18n.language)}
        tone={overdueTone(overdue)}
      />
      <AmountTile
        label={t('ledger.due_next_7_days')}
        value={money(dueNext7Days, currency, i18n.language)}
        tone={dueTone(dueNext7Days)}
      />
    </View>
  );
}

export function CancelledBadge() {
  const { t } = useTranslation();
  return (
    <View style={parts.badge}>
      <Text style={parts.badgeText}>{t('ledger.connection_cancelled')}</Text>
    </View>
  );
}

/** Toptancı kartı (US-050 AC3): ad, iptal rozeti, para birimi başına üç kutu; dokununca detay. */
export function SupplierBalanceCard({
  group,
  onOpen,
}: {
  readonly group: LedgerCounterpartyGroup;
  readonly onOpen: (counterpartyId: string) => void;
}) {
  const { t } = useTranslation();
  const multi = group.lines.length > 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('ledger.detail.description_buyer')}
      onPress={() => {
        onOpen(group.counterpartyId);
      }}
      style={({ pressed: isPressed }) => [parts.card, isPressed && pressed]}
      testID={`ledger-supplier-${group.counterpartyId}`}
    >
      <View style={parts.head}>
        <Text style={parts.name} numberOfLines={2}>
          {group.counterpartyName}
        </Text>
        {group.connectionStatus === 'cancelled' && <CancelledBadge />}
        <Text style={parts.chevron}>›</Text>
      </View>
      {group.lines.map((line) => (
        <View key={line.currency} style={parts.currencyBlock}>
          {multi && <Text style={parts.currency}>{line.currency}</Text>}
          <AmountRow
            balance={line.balance}
            overdue={line.overdue}
            dueNext7Days={line.dueNext7Days}
            currency={line.currency}
          />
        </View>
      ))}
    </Pressable>
  );
}

export const parts = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  chevron: { fontSize: 22, color: colors.textSubtle },
  currencyBlock: { gap: space.xs },
  currency: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.textMuted },
  row: { flexDirection: 'row', gap: space.sm },
  tile: {
    flex: 1,
    gap: 2,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  tileDanger: { backgroundColor: colors.dangerSoft },
  tileWarning: { backgroundColor: colors.warningSoft },
  tileLabel: { fontSize: 12, color: colors.textMuted },
  tileValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  dangerText: { color: colors.danger },
  warningText: { color: colors.warningText },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    backgroundColor: colors.surfaceMuted,
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
});
