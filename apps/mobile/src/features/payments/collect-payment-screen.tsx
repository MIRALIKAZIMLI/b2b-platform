// Temsilci "Tahsilat gir" — mobil (F5.7b; US-051 AC4; `POST /payments`, `GET /payments`). UX kararları
// (ui-guidelines.md mobil):
// - Kart tabanlı form: müşteri (çip listesi; Mimar E1 `/ledger/balances` yalnız kendi müşterileri),
//   tutar + para birimi, yöntem çipleri (nakit, havale, kart), tarih metni `YYYY-AA-GG` (mobilde tarih
//   seçici paketi yok; varsayılan bugün), not (isteğe bağlı, ≤500).
// - Temsilcide amber bilgi "muhasebe onayına gider". Kaydet düğmesi istek sürerken kilitli; anahtar
//   bir kez üretilir, alan değişince yenilenir (çift dokunuş tek kayıt).
// - Altta "Girdiğim tahsilatlar": durum rozetleri (onay bekliyor kehribar, kaydedildi zümrüt, reddedildi gül).
// 🔒 Not log'a ve hata metnine girmez.
import {
  browseCurrency,
  checkPaymentForm,
  createIdempotencyKey,
  formatDate,
  formatMoney,
  LEDGER_NOTE_MAX,
  PAYMENT_METHODS,
  type PaymentFormErrors,
  type PaymentMethod,
  paymentStatusTone,
  paymentToday,
} from '@b2b/shared';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, softShadow, space } from '../../lib/theme';
import { useLedgerBalances } from '../ledger/queries';
import { BackLink, Chip, ErrorLine, InfoCard, Primary, ui } from '../orders/order-ui';
import { useShell } from '../shell/use-shell';
import { PaymentError } from './api';
import { collectAllowed, collectScope, customerOptions } from './payment-state';
import { useMyPayments, usePostPayment } from './queries';

const DEFAULT_TIMEZONE = 'Asia/Baku';

export function CollectPaymentScreen() {
  const { t, i18n } = useTranslation();
  const shell = useShell();
  const allowed = collectAllowed(shell.me);
  const scope = collectScope(shell.me);
  const businessId = allowed ? shell.activeBusinessId : undefined;
  const zone = shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE;
  const chain = { user: shell.me?.timezone ?? null, business: zone, country: DEFAULT_TIMEZONE };
  const balances = useLedgerBalances(businessId);
  const options = useMemo(
    () => customerOptions((balances.data?.pages ?? []).flatMap((page) => page.items)),
    [balances.data],
  );
  const names = new Map(options.map((option) => [option.id, option.name] as const));
  const payments = useMyPayments(businessId);
  const post = usePostPayment(businessId);
  const mine = (payments.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((payment) => payment.enteredByUserId === shell.me?.id);

  const [buyerId, setBuyerId] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('AZN');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [date, setDate] = useState(() => paymentToday(new Date(), zone));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [saved, setSaved] = useState<'posted' | 'pending_review' | undefined>();
  const key = useRef<string | undefined>(undefined);
  const submitting = useRef(false);
  const customer = options.find((option) => option.id === buyerId);
  const error = post.error instanceof PaymentError ? post.error : null;

  /** Alan değişince yeni anahtar (düzeltilmiş gövde eski anahtarla gitmez). */
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      key.current = undefined;
      setSaved(undefined);
      post.reset();
      set(value);
    };

  const submit = () => {
    if (submitting.current || post.isPending || businessId === undefined) return;
    const check = checkPaymentForm(
      { buyerId, amount, method, date, note },
      { currency, now: new Date(), timeZone: zone },
    );
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    key.current ??= createIdempotencyKey('pay');
    submitting.current = true;
    post.mutate(
      { body: check.body, idempotencyKey: key.current },
      {
        onSuccess: (payment) => {
          key.current = undefined;
          setSaved(payment.status === 'posted' ? 'posted' : 'pending_review');
          setAmount('');
          setNote('');
          setMethod('');
        },
        onSettled: () => {
          submitting.current = false;
        },
      },
    );
  };

  const fieldError = (code: string | undefined) =>
    code === undefined ? undefined : t(`payments.form.error.${code}`);
  const money = (value: string, code: string) =>
    formatMoney({ amount: value, currency: code }, i18n.language, browseCurrency(code));

  let body;
  if (shell.me === undefined) body = <ActivityIndicator style={styles.loader} />;
  else if (!allowed)
    body = <InfoCard body={t('payments.page.no_access')} testID="collect-no-access" />;
  else
    body = (
      <>
        {scope === 'assigned' && (
          <Text style={styles.notice} testID="collect-needs-review">
            {t('payments.form.needs_review')}
          </Text>
        )}
        <View style={styles.card}>
          <Text style={styles.label}>{t('payments.column.customer')}</Text>
          {balances.isLoading ? (
            <ActivityIndicator />
          ) : options.length === 0 ? (
            <Text style={ui.meta}>{t('payments.collect.no_customers')}</Text>
          ) : (
            <View style={styles.chips}>
              {options.map((option) => (
                <Chip
                  key={option.id}
                  label={option.name}
                  selected={option.id === buyerId}
                  onPress={() => {
                    edit(setBuyerId)(option.id);
                    setCurrency(option.currencies[0] ?? 'AZN');
                  }}
                  testID="collect-customer"
                />
              ))}
            </View>
          )}
          {errors.buyerId !== undefined && (
            <Text style={styles.error}>{fieldError(errors.buyerId)}</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>{t('payments.form.amount')}</Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.flex, errors.amount !== undefined && styles.inputError]}
              value={amount}
              onChangeText={edit(setAmount)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              accessibilityLabel={t('payments.form.amount')}
              testID="collect-amount"
            />
            <Text style={styles.currency}>{currency}</Text>
          </View>
          {(customer?.currencies.length ?? 0) > 1 && (
            <View style={styles.chips}>
              {customer?.currencies.map((code) => (
                <Chip
                  key={code}
                  label={code}
                  selected={code === currency}
                  onPress={() => {
                    edit(setCurrency)(code);
                  }}
                />
              ))}
            </View>
          )}
          {errors.amount !== undefined && (
            <Text style={styles.error}>{fieldError(errors.amount)}</Text>
          )}

          <Text style={styles.label}>{t('payments.form.method')}</Text>
          <View style={styles.chips}>
            {PAYMENT_METHODS.map((value) => (
              <Chip
                key={value}
                label={t(`payments.method.${value}`)}
                selected={value === method}
                onPress={() => {
                  edit(setMethod)(value);
                }}
                testID={`collect-method-${value}`}
              />
            ))}
          </View>
          {errors.method !== undefined && (
            <Text style={styles.error}>{fieldError(errors.method)}</Text>
          )}

          <Text style={styles.label}>{t('payments.form.date')}</Text>
          <TextInput
            style={[styles.input, errors.date !== undefined && styles.inputError]}
            value={date}
            onChangeText={edit(setDate)}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            accessibilityLabel={t('payments.form.date')}
            testID="collect-date"
          />
          {errors.date !== undefined ? (
            <Text style={styles.error}>{fieldError(errors.date)}</Text>
          ) : (
            <Text style={ui.meta}>{t('payments.collect.date_hint')}</Text>
          )}

          <Text style={styles.label}>{t('payments.form.note')}</Text>
          <TextInput
            style={[styles.input, styles.note, errors.note !== undefined && styles.inputError]}
            value={note}
            onChangeText={edit(setNote)}
            multiline
            maxLength={LEDGER_NOTE_MAX}
            accessibilityLabel={t('payments.form.note')}
            testID="collect-note"
          />
          {errors.note !== undefined && <Text style={styles.error}>{fieldError(errors.note)}</Text>}
        </View>

        {error !== null && <ErrorLine text={t(`errors.${error.code}`)} />}
        {saved !== undefined && (
          <View style={styles.saved} accessibilityLiveRegion="polite" testID="collect-saved">
            <Text style={styles.savedText}>{t(`payments.collect.saved_${saved}`)}</Text>
          </View>
        )}
        <Primary
          label={t('payments.form.submit')}
          busy={post.isPending}
          onPress={submit}
          testID="collect-submit"
        />

        <Text style={[ui.cardTitle, styles.section]}>{t('payments.collect.mine_title')}</Text>
        {payments.isLoading ? (
          <ActivityIndicator />
        ) : mine.length === 0 ? (
          <InfoCard body={t('payments.collect.mine_empty')} />
        ) : (
          mine.map((payment) => (
            <View key={payment.id} style={styles.card} testID="collect-mine-row">
              <View style={styles.row}>
                <Text style={[styles.flex, styles.party]} numberOfLines={1}>
                  {names.get(payment.counterpartyId) ?? t('payments.customer_unknown')}
                </Text>
                <Text style={[styles.tag, TAG[paymentStatusTone(payment.status)]]}>
                  {t(`payments.status.${payment.status}`)}
                </Text>
              </View>
              <Text style={styles.amount}>{money(payment.amount, payment.currency)}</Text>
              <Text style={ui.meta}>
                {t(`payments.method.${payment.method}`)} ·{' '}
                {formatDate(payment.receivedAt, i18n.language, chain)}
              </Text>
            </View>
          ))
        )}
      </>
    );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="collect-payment-screen">
        <BackLink fallback="/" />
        <Text style={ui.eyebrow}>{t('payments.page.eyebrow')}</Text>
        <Text style={ui.title} accessibilityRole="header">
          {t('payments.collect.title')}
        </Text>
        <Text style={ui.meta}>{t('payments.collect.description')}</Text>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  loader: { marginTop: space.xxl },
  section: { marginTop: space.lg },
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  notice: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.warningSoft,
    color: colors.warningText,
    fontSize: 14,
    overflow: 'hidden',
  },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    fontSize: 16,
    color: colors.text,
  },
  note: { minHeight: 80, paddingVertical: space.sm, textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  currency: { fontSize: 16, fontWeight: '700', color: colors.textMuted },
  error: { fontSize: 13, color: colors.danger },
  saved: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.successSoft },
  savedText: { fontSize: 14, fontWeight: '600', color: colors.successText },
  party: { fontSize: 15, fontWeight: '600', color: colors.text },
  amount: { fontSize: 18, fontWeight: '700', color: colors.text },
  tag: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
});

const TAG = StyleSheet.create({
  amber: { color: colors.warningText, backgroundColor: colors.warningSoft },
  emerald: { color: colors.successText, backgroundColor: colors.successSoft },
  rose: { color: colors.danger, backgroundColor: colors.dangerSoft },
});
