// Kargocu teslim ekranı — mobil (F5.2b; US-047 AC1, AC2, AC4; SF-06). UX kararları
// (ui-guidelines.md mobil):
// - Ayrı rota (`/deliveries/[id]`): üstte geri, sipariş numarası, perakendeci · şube, adres ve tahsil
//   edilecek tutar kartı. Altında konum durumu satırı (okunuyor / alındı / izin yok + "Ayarları aç").
// - Fotoğraf kartı: toptancı istiyorsa "zorunlu" etiketi; çekilen fotoğraf küçük önizlemeyle,
//   "Yeniden çek" ve "Kaldır". Fotoğraf zorunluyken "Teslim ettim" fotoğrafsız kapalı.
// - Ana düğme "Teslim ettim"; ikincil "Teslim edilemedi" alttan açılan sayfada 5 neden (çip) ve not
//   (`other`'da zorunlu, ≤500, sayaçlı).
// - Her dokunuş önce cihaza yazılır, sonra gönderilir. Sonuç kartı: gönderildi / internet yok, telefonda
//   bekliyor / gönderilemedi (neden). Düğmeler istek sürerken kilitli; çift dokunuşta tek kayıt.
// - F5.7b (US-051 AC2): "Kapıda nakit aldım" anahtarı (yalnız `ledger.payment.create` ile) açılınca
//   tutar alanı; para birimi siparişinki ve kilitli (M1). Nakit kuyruğa gövdeyle ve aynı anahtarla
//   yazılır (R66). Sunucu nakdi reddederse (`422`) sonuç kartında nakit uyarısı. Dış kargo yolu mobilde
//   yok (kargocu yalnız kendi teslimatlarını görür; C2).
// 🔒 Konum, fotoğraf yolu ve iletişim bilgisi log'a ve hata metnine girmez.
import {
  canMarkDelivery,
  canSubmitDelivered,
  checkCashCollected,
  type CourierDeliveryView,
  courierAmountText,
  createIdempotencyKey,
  DELIVERY_FAILURE_NOTE_MAX,
  DELIVERY_FAILURE_REASONS,
  type DeliveryFailureReason,
  type FailureFormError,
  type PaymentFormError,
  validateFailureForm,
} from '@b2b/shared';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, softShadow, space } from '../../lib/theme';
import { BackLink, Chip, InfoCard, Primary, Secondary, ui } from '../orders/order-ui';
import { type LocationFix, readDeliveryLocation } from './delivery-location';
import { DeliveryPhotoCamera } from './delivery-photo';
import { DuplicateDeliveryError, type QueueRecord } from './offline-queue';
import { useMyDeliveries } from './queries';
import { deliveryQueue, kickDeliveryQueue, useQueueRecords } from './queue-runtime';
import { adoptPhoto, discardPhoto } from './queue-storage';

type Result =
  | { readonly kind: 'sent'; readonly action: 'delivered' | 'failed' }
  | { readonly kind: 'queued' }
  | { readonly kind: 'rejected'; readonly code: string; readonly cash?: boolean };

type LocationState = { readonly kind: 'reading' } | ({ readonly kind: 'done' } & LocationFix);

/** Fotoğraf dosya adı: yalnız rastgele kimlik (adda kişisel veri yok). */
function photoId(): string {
  return createIdempotencyKey('p');
}

/** Kuyruk kaydının gönderimden sonraki durumu → ekran sonucu. */
function resultOf(
  record: QueueRecord,
  sent: readonly { readonly deliveryId: string; readonly kind: string }[],
  remaining: readonly QueueRecord[],
): Result {
  if (sent.some((s) => s.deliveryId === record.deliveryId && s.kind === record.kind)) {
    return { kind: 'sent', action: record.kind };
  }
  const now = remaining.find((r) => r.id === record.id);
  if (now !== undefined && now.state !== 'pending') {
    return {
      kind: 'rejected',
      code: now.errorCode ?? 'DELIVERY_TIMESTAMP_TOO_OLD',
      cash: record.cashCollected !== undefined,
    };
  }
  return { kind: 'queued' };
}

export function DeliveryActionScreen({
  deliveryId,
  businessId,
  userId,
  permissions,
}: {
  readonly deliveryId: string;
  readonly businessId: string | undefined;
  readonly userId: string;
  readonly permissions: readonly { readonly code: string }[];
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const list = useMyDeliveries(businessId, true);
  const records = useQueueRecords(userId);
  const item: CourierDeliveryView | undefined = list.data?.pages
    .flatMap((page) => page.items)
    .find((delivery) => delivery.id === deliveryId);

  const [location, setLocation] = useState<LocationState>({ kind: 'reading' });
  const locating = useRef<Promise<LocationFix> | undefined>(undefined);
  const [photo, setPhoto] = useState<string | undefined>();
  const [camera, setCamera] = useState(false);
  const [failOpen, setFailOpen] = useState(false);
  const [reason, setReason] = useState<DeliveryFailureReason | undefined>();
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<FailureFormError | undefined>();
  const [cashOn, setCashOn] = useState(false);
  const [cashText, setCashText] = useState('');
  const [cashError, setCashError] = useState<PaymentFormError | undefined>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | undefined>();
  const photoRef = useRef<string | undefined>(undefined);
  // Eşzamanlı kilit (Müfettiş #126 M1): `busy` state'i aynı çerçevedeki ikinci dokunuşu görmez.
  const submitting = useRef(false);
  photoRef.current = photo;

  const locate = () => {
    setLocation({ kind: 'reading' });
    // Okunamazsa konumsuz gönderilir.
    const pending = readDeliveryLocation().catch((): LocationFix => ({ access: 'granted' }));
    locating.current = pending;
    void pending.then((fix) => {
      if (locating.current === pending) setLocation({ kind: 'done', ...fix });
    });
  };

  useEffect(() => {
    locate();
    return () => {
      // Gönderilmeden çıkılırsa önbellekteki fotoğraf silinir.
      if (photoRef.current !== undefined) discardPhoto(photoRef.current);
    };
  }, []);

  const pendingHere = records.some(
    (record) => record.deliveryId === deliveryId && record.state === 'pending',
  );
  const requirePhoto = item?.requireDeliveryPhoto === true;
  const allowed = item !== undefined && canMarkDelivery(item, permissions);
  // Kapıda tahsilat izni (kargocu şablonunda `ledger.payment.create` assigned; F5.7a-AC10).
  const canCollectCash = permissions.some((p) => p.code === 'ledger.payment.create');

  const replacePhoto = (uri: string | undefined) => {
    if (photo !== undefined && photo !== uri) discardPhoto(photo);
    setPhoto(uri);
  };

  const finish = async (record: QueueRecord) => {
    const flushed = await kickDeliveryQueue();
    const remaining = await deliveryQueue().records(userId);
    setResult(resultOf(record, flushed.sentRecords, remaining));
  };

  const submitDelivered = async () => {
    if (item === undefined || businessId === undefined) return;
    if (submitting.current) return;
    if (busy || !canSubmitDelivered({ requirePhoto, hasPhoto: photo !== undefined, busy })) return;
    const cash = checkCashCollected(canCollectCash && cashOn, cashText, item.currency);
    if (!cash.ok) {
      setCashError(cash.error);
      return;
    }
    setCashError(undefined);
    submitting.current = true;
    setBusy(true);
    let adopted: { readonly path: string; readonly sizeBytes: number } | undefined;
    try {
      const fix = await (locating.current ?? readDeliveryLocation());
      adopted = photo === undefined ? undefined : await adoptPhoto(photo, photoId());
      setPhoto(undefined);
      const record = await deliveryQueue().enqueue({
        kind: 'delivered',
        deliveryId: item.id,
        orderNumber: item.orderNumber,
        userId,
        businessId,
        location: fix.point,
        photo: adopted,
        cashCollected: cash.cash,
      });
      adopted = undefined;
      await finish(record);
    } catch (error) {
      // Kayda girmeyen fotoğraf cihazda bırakılmaz.
      if (adopted !== undefined) discardPhoto(adopted.path);
      setResult(
        error instanceof DuplicateDeliveryError
          ? { kind: 'queued' }
          : { kind: 'rejected', code: 'INTERNAL_ERROR' },
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const submitFailed = async () => {
    if (item === undefined || businessId === undefined || busy || submitting.current) return;
    const invalid = validateFailureForm(reason, note);
    setFormError(invalid ?? undefined);
    if (invalid !== null || reason === undefined) return;
    submitting.current = true;
    setBusy(true);
    try {
      const fix = await (locating.current ?? readDeliveryLocation());
      const record = await deliveryQueue().enqueue({
        kind: 'failed',
        deliveryId: item.id,
        orderNumber: item.orderNumber,
        userId,
        businessId,
        location: fix.point,
        reason,
        note,
      });
      setFailOpen(false);
      await finish(record);
    } catch (error) {
      setFailOpen(false);
      setResult(
        error instanceof DuplicateDeliveryError
          ? { kind: 'queued' }
          : { kind: 'rejected', code: 'INTERNAL_ERROR' },
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/deliveries');
  };

  let body;
  if (result !== undefined) {
    const title =
      result.kind === 'sent'
        ? t(
            result.action === 'delivered'
              ? 'deliveries.action.sent_delivered'
              : 'deliveries.action.sent_failed',
          )
        : result.kind === 'queued'
          ? t('deliveries.action.queued_title')
          : t('deliveries.action.rejected_title');
    const text =
      result.kind === 'sent'
        ? undefined
        : result.kind === 'queued'
          ? t('deliveries.action.queued_body')
          : result.cash === true && result.code === 'VALIDATION_FAILED'
            ? t('deliveries.cash.rejected')
            : t(`errors.${result.code}`);
    body = (
      <View
        style={[styles.result, result.kind === 'rejected' && styles.resultError]}
        accessibilityLiveRegion="polite"
        testID={`delivery-result-${result.kind}`}
      >
        <Text style={styles.resultTitle}>{title}</Text>
        {text !== undefined && <Text style={ui.meta}>{text}</Text>}
        <Primary label={t('deliveries.action.back_to_list')} onPress={back} />
      </View>
    );
  } else if (list.isLoading) {
    body = <ActivityIndicator style={styles.loader} />;
  } else if (item === undefined || !allowed) {
    body = (
      <InfoCard
        title={t('deliveries.action.unavailable_title')}
        body={t('deliveries.action.unavailable_body')}
        action={{ label: t('deliveries.action.back_to_list'), onPress: back }}
        testID="delivery-unavailable"
      />
    );
  } else if (pendingHere && !busy) {
    body = (
      <InfoCard
        title={t('deliveries.action.queued_title')}
        body={t('deliveries.action.queued_body')}
        action={{ label: t('deliveries.action.back_to_list'), onPress: back }}
        testID="delivery-pending"
      />
    );
  } else {
    const locationText =
      location.kind === 'reading'
        ? t('deliveries.action.location_reading')
        : location.point !== undefined
          ? t('deliveries.action.location_ok')
          : location.access === 'granted'
            ? t('deliveries.action.location_none')
            : t('deliveries.action.location_denied');
    body = (
      <>
        <View style={styles.card}>
          <Text style={styles.number}>
            {t('deliveries.mobile.order_number', { number: item.orderNumber })}
          </Text>
          <Text style={styles.party} numberOfLines={2}>
            {item.buyerName ?? t('deliveries.mobile.closed_business')}
            <Text style={styles.branch}> · {item.branchName}</Text>
          </Text>
          <Text style={styles.address}>{item.addressLine}</Text>
          <View style={styles.amountBox}>
            <Text style={styles.label}>{t('deliveries.mobile.amount_to_collect')}</Text>
            <Text style={styles.amount}>{courierAmountText(item, i18n.language)}</Text>
          </View>
        </View>

        <View style={styles.card} testID="delivery-location">
          <Text style={styles.label}>{t('deliveries.action.location_title')}</Text>
          <View style={styles.row}>
            {location.kind === 'reading' && <ActivityIndicator />}
            <Text style={styles.rowText}>{locationText}</Text>
          </View>
          {location.kind === 'done' && location.access === 'blocked' && (
            <Secondary
              label={t('browse.barcode.open_settings')}
              onPress={() => {
                void Linking.openSettings();
              }}
            />
          )}
          {location.kind === 'done' && location.point === undefined && (
            <Secondary label={t('deliveries.action.location_retry')} onPress={locate} />
          )}
        </View>

        <View style={styles.card} testID="delivery-photo">
          <View style={styles.row}>
            <Text style={[styles.label, styles.flex]}>{t('deliveries.action.photo_label')}</Text>
            <Text style={[styles.tag, requirePhoto && styles.tagRequired]}>
              {requirePhoto
                ? t('deliveries.action.photo_required')
                : t('deliveries.action.photo_optional')}
            </Text>
          </View>
          {photo !== undefined && (
            <Image
              source={{ uri: photo }}
              style={styles.preview}
              accessibilityIgnoresInvertColors
              accessibilityLabel={t('deliveries.action.photo_label')}
            />
          )}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Secondary
                label={
                  photo === undefined
                    ? t('deliveries.action.photo_take')
                    : t('deliveries.action.photo_retake')
                }
                disabled={busy}
                onPress={() => {
                  setCamera(true);
                }}
                testID="delivery-photo-take"
              />
            </View>
            {photo !== undefined && (
              <View style={styles.flex}>
                <Secondary
                  label={t('deliveries.action.photo_remove')}
                  disabled={busy}
                  onPress={() => {
                    replacePhoto(undefined);
                  }}
                />
              </View>
            )}
          </View>
        </View>

        {canCollectCash && (
          <View style={styles.card} testID="delivery-cash">
            <View style={styles.row}>
              <Text style={[styles.rowText, styles.cashLabel]}>{t('deliveries.cash.toggle')}</Text>
              <Switch
                value={cashOn}
                disabled={busy}
                onValueChange={(value) => {
                  setCashOn(value);
                  setCashError(undefined);
                }}
                accessibilityLabel={t('deliveries.cash.toggle')}
                testID="delivery-cash-toggle"
              />
            </View>
            {cashOn && (
              <>
                <Text style={styles.label}>{t('deliveries.cash.amount_label')}</Text>
                <View style={styles.row}>
                  <TextInput
                    style={[styles.cashInput, cashError !== undefined && styles.inputError]}
                    value={cashText}
                    onChangeText={(text) => {
                      setCashText(text);
                      setCashError(undefined);
                    }}
                    keyboardType="decimal-pad"
                    editable={!busy}
                    placeholder="0.00"
                    accessibilityLabel={t('deliveries.cash.amount_label')}
                    testID="delivery-cash-amount"
                  />
                  <Text style={styles.currency}>{item.currency}</Text>
                </View>
                {cashError !== undefined ? (
                  <Text style={styles.error} accessibilityLiveRegion="polite">
                    {t(`payments.form.error.${cashError}`)}
                  </Text>
                ) : (
                  <Text style={ui.meta}>{t('deliveries.cash.hint')}</Text>
                )}
              </>
            )}
          </View>
        )}

        {requirePhoto && photo === undefined && (
          <Text style={ui.meta}>{t('deliveries.action.photo_required_hint')}</Text>
        )}
        <Primary
          label={t('deliveries.action.delivered')}
          busy={busy}
          disabled={!canSubmitDelivered({ requirePhoto, hasPhoto: photo !== undefined, busy })}
          onPress={() => {
            void submitDelivered();
          }}
          testID="delivery-delivered"
        />
        <Secondary
          label={t('deliveries.action.failed')}
          tone="danger"
          disabled={busy}
          onPress={() => {
            setFormError(undefined);
            setFailOpen(true);
          }}
          testID="delivery-failed"
        />
      </>
    );
  }

  const noteError =
    formError === 'note_required'
      ? t('deliveries.action.note_required')
      : formError === 'note_too_long'
        ? t('deliveries.action.note_too_long', { max: DELIVERY_FAILURE_NOTE_MAX })
        : formError === 'reason_required'
          ? t('deliveries.action.reason_required')
          : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="delivery-action-screen">
        <BackLink fallback="/" />
        <Text style={ui.eyebrow}>{t('deliveries.mobile.eyebrow')}</Text>
        <Text style={ui.title} accessibilityRole="header">
          {t('deliveries.action.title')}
        </Text>
        {body}
      </ScrollView>
      {camera && (
        <DeliveryPhotoCamera
          onTaken={(uri) => {
            replacePhoto(uri);
            setCamera(false);
          }}
          onClose={() => {
            setCamera(false);
          }}
        />
      )}
      {failOpen && (
        <Modal
          visible
          animationType="slide"
          transparent
          onRequestClose={() => {
            if (!busy) setFailOpen(false);
          }}
        >
          <View style={styles.flex}>
            <Pressable
              style={styles.backdrop}
              accessibilityLabel={t('deliveries.mobile.confirm_cancel')}
              onPress={() => {
                if (!busy) setFailOpen(false);
              }}
            />
            <View style={styles.sheet} testID="delivery-failed-sheet">
              <Text style={styles.sheetTitle} accessibilityRole="header">
                {t('deliveries.action.failed_title')}
              </Text>
              <View style={styles.chips}>
                {DELIVERY_FAILURE_REASONS.map((code) => (
                  <Chip
                    key={code}
                    label={t(`deliveries.action.reason.${code}`)}
                    selected={reason === code}
                    onPress={() => {
                      setReason(code);
                      setFormError(undefined);
                    }}
                    testID={`delivery-reason-${code}`}
                  />
                ))}
              </View>
              <TextInput
                value={note}
                onChangeText={(value) => {
                  setNote(value);
                  setFormError(undefined);
                }}
                placeholder={
                  reason === 'other'
                    ? t('deliveries.action.note_placeholder_required')
                    : t('deliveries.action.note_placeholder')
                }
                placeholderTextColor={colors.textSubtle}
                multiline
                maxLength={DELIVERY_FAILURE_NOTE_MAX + 50}
                style={[styles.input, noteError !== undefined && styles.inputError]}
                accessibilityLabel={t('deliveries.action.note_label')}
                testID="delivery-failed-note"
              />
              <Text style={styles.counter}>
                {note.trim().length}/{DELIVERY_FAILURE_NOTE_MAX}
              </Text>
              {noteError !== undefined && (
                <View style={ui.errorBox} accessibilityRole="alert">
                  <Text style={ui.errorText}>{noteError}</Text>
                </View>
              )}
              <Primary
                label={t('deliveries.action.failed_submit')}
                tone="danger"
                busy={busy}
                onPress={() => {
                  void submitFailed();
                }}
                testID="delivery-failed-submit"
              />
              <Secondary
                label={t('deliveries.mobile.confirm_cancel')}
                disabled={busy}
                onPress={() => {
                  setFailOpen(false);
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
  content: { padding: space.xl, gap: space.md, paddingBottom: space.xxl * 2 },
  loader: { marginTop: space.xxl },
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...softShadow(1),
  },
  number: { fontSize: 16, fontWeight: '700', color: colors.text },
  party: { fontSize: 15, fontWeight: '600', color: colors.text },
  branch: { fontWeight: '400', color: colors.textMuted },
  address: { fontSize: 14, lineHeight: 20, color: colors.text },
  amountBox: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
  },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  amount: { fontSize: 24, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowText: { flex: 1, fontSize: 14, color: colors.text },
  tag: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  tagRequired: { color: colors.warningText, backgroundColor: colors.warningSoft },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg },
  result: {
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.successSoft,
  },
  resultError: { backgroundColor: colors.dangerSoft },
  resultTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minHeight: 96,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  inputError: { borderColor: colors.danger },
  cashLabel: { fontWeight: '600' },
  cashInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  currency: { fontSize: 16, fontWeight: '700', color: colors.textMuted },
  error: { fontSize: 13, color: colors.danger },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: colors.textMuted },
});
