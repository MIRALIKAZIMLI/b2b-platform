// Sipariş ekranlarının küçük ortak parçaları — mobil (F4.6c): bilgi kartı, düğmeler, çip, başlık.
// Kart tabanlı, rounded-2xl/3xl, dokunmada küçülme geri bildirimi (ui-guidelines.md mobil).
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, pressed, radius, softShadow, space, touchTarget } from '../../lib/theme';

export function BackLink({ fallback }: { readonly fallback: '/' | '/orders' | '/ledger' }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace(fallback);
      }}
      style={({ pressed: isPressed }) => [ui.back, isPressed && pressed]}
      testID="orders-back"
    >
      <Text style={ui.backText}>← {t('browse.mobile.back')}</Text>
    </Pressable>
  );
}

export function InfoCard({
  title,
  body,
  tone = 'plain',
  action,
  testID,
}: {
  readonly title?: string | undefined;
  readonly body?: string | undefined;
  readonly tone?: 'plain' | 'error';
  readonly action?: { readonly label: string; readonly onPress: () => void } | undefined;
  readonly testID?: string;
}) {
  return (
    <View
      style={[ui.info, tone === 'error' && ui.infoError]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      testID={testID}
    >
      {tone === 'plain' && (
        <View style={ui.infoIcon}>
          <Text style={ui.infoGlyph}>▤</Text>
        </View>
      )}
      {title !== undefined && <Text style={ui.infoTitle}>{title}</Text>}
      {body !== undefined && (
        <Text style={[ui.infoBody, tone === 'error' && ui.infoBodyError]}>{body}</Text>
      )}
      {action !== undefined && <Secondary label={action.label} onPress={action.onPress} />}
    </View>
  );
}

export function Primary({
  label,
  onPress,
  disabled = false,
  busy = false,
  tone = 'accent',
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly tone?: 'accent' | 'danger';
  readonly testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed: isPressed }) => [
        ui.primary,
        tone === 'danger' && ui.primaryDanger,
        (disabled || busy) && ui.disabled,
        isPressed && pressed,
      ]}
      testID={testID}
    >
      {busy ? (
        <ActivityIndicator color={colors.onAccent} />
      ) : (
        <Text style={ui.primaryText}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Secondary({
  label,
  onPress,
  disabled = false,
  tone = 'plain',
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly tone?: 'plain' | 'danger';
  readonly testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed: isPressed }) => [
        ui.secondary,
        disabled && ui.disabled,
        isPressed && pressed,
      ]}
      testID={testID}
    >
      <Text style={[ui.secondaryText, tone === 'danger' && ui.secondaryDanger]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed: isPressed }) => [ui.chip, selected && ui.chipActive, isPressed && pressed]}
      testID={testID}
    >
      <Text style={[ui.chipText, selected && ui.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorLine({ text }: { readonly text: string }) {
  return (
    <View style={ui.errorBox} accessibilityRole="alert">
      <Text style={ui.errorText}>{text}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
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
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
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
  primary: {
    minHeight: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    ...softShadow(2),
  },
  primaryDanger: { backgroundColor: colors.danger },
  primaryText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
  secondary: {
    minHeight: touchTarget,
    alignSelf: 'stretch',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  secondaryText: { fontSize: 14, fontWeight: '600', color: colors.text },
  secondaryDanger: { color: colors.danger },
  disabled: { opacity: 0.5 },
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
  chips: { gap: space.sm, paddingVertical: 2 },
  errorBox: { borderRadius: radius.md, padding: space.md, backgroundColor: colors.dangerSoft },
  errorText: { fontSize: 13, lineHeight: 18, color: colors.danger, fontWeight: '500' },
});
