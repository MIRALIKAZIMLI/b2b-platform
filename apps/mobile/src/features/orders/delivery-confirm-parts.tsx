// Teslim onayı ve itiraz parçaları — mobil (F5.3b; US-048 AC1, AC2, AC5; web `delivery-confirm-parts.tsx`
// karşılığı). Kural ve gövde `@b2b/shared` `order-view.ts`'te; burada yalnız görünüm.
// UX kararları: "Teslimat onayı" kartı en üstte (kalan süre dakika düzeyinde metin + otomatik onay
// bilgisi); "Qəbul etdim" ana düğme (alttan açılan onay sayfası, geri alınamaz), "Etiraz et" sessiz
// tehlike. İtiraz sayfası: tür (üç seçenek), açıklama (1–1000), isteğe bağlı fotoğraf (kamera,
// F5.2b bileşeni). Çevrimdışıyken düğmeler kapalı + bilgi (kuyruk yok). 🔒 Açıklama log'a girmez.
import {
  checkDisputeForm,
  confirmTimeLeft,
  createSingleFlight,
  DISPUTE_DESCRIPTION_MAX,
  DISPUTE_TYPES,
  type DisputeForm,
  EMPTY_DISPUTE_FORM,
} from '@b2b/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, pressed, radius, space, touchTarget } from '../../lib/theme';
import { DeliveryPhotoCamera } from '../deliveries/delivery-photo';
import { discardPhoto } from '../deliveries/queue-storage';
import type { Order } from './api';
import { Sheet } from './order-parts';
import { ErrorLine, Primary, Secondary, ui } from './order-ui';

/** Dakikada bir yenilenen "şimdi" (kalan süre metni için; geri sayım yok). */
export function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}

export function DeliveryConfirmCard({
  order,
  now,
  canAct,
  busy,
  offline,
  conflict,
  error,
  onConfirm,
  onDispute,
}: {
  readonly order: Order;
  readonly now: Date;
  readonly canAct: boolean;
  readonly busy: boolean;
  readonly offline: boolean;
  readonly conflict: boolean;
  readonly error: string | null;
  readonly onConfirm: () => void;
  readonly onDispute: () => void;
}) {
  const { t } = useTranslation();
  const left = confirmTimeLeft(order.autoConfirmAt ?? null, now);
  return (
    <View style={ui.card} testID="order-confirm-card">
      <Text style={ui.cardTitle}>{t('orders.confirm.title')}</Text>
      {left !== null && (
        <Text style={styles.left} testID="order-confirm-left">
          {left.totalMinutes === 0
            ? t('orders.confirm.expired')
            : t('orders.confirm.time_left', { hours: left.hours, minutes: left.minutes })}
        </Text>
      )}
      <Text style={styles.hint} testID="order-confirm-auto-note">
        {t('orders.confirm.auto_note')}
      </Text>
      {conflict && (
        <View style={styles.warning} accessibilityRole="alert" testID="order-confirm-conflict">
          <Text style={styles.warningText}>{t('orders.confirm.conflict')}</Text>
        </View>
      )}
      {offline && (
        <View style={styles.warning} accessibilityRole="alert" testID="order-confirm-offline">
          <Text style={styles.warningText}>{t('orders.confirm.offline')}</Text>
        </View>
      )}
      {error !== null && <ErrorLine text={error} />}
      {canAct && (
        <View style={styles.actions}>
          <Primary
            label={t('orders.confirm.action')}
            disabled={busy || offline}
            onPress={onConfirm}
            testID="order-confirm"
          />
          <Secondary
            label={t('orders.dispute.action')}
            tone="danger"
            disabled={busy || offline}
            onPress={onDispute}
            testID="order-dispute"
          />
        </View>
      )}
    </View>
  );
}

/** Onay sayfası (geri alınamaz). Çift dokunuş tek istek (F5.3b-AC2). */
export function ConfirmDeliverySheet({
  busy,
  error,
  onClose,
  onConfirm,
}: {
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const flight = useRef(createSingleFlight());
  useEffect(() => {
    if (!busy) flight.current.release();
  }, [busy]);
  return (
    <Sheet onClose={onClose} closeLabel={t('orders.confirm.cancel')} testID="order-confirm-sheet">
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {t('orders.confirm.dialog_title')}
      </Text>
      <Text style={styles.body}>{t('orders.confirm.dialog_body')}</Text>
      {error !== null && <ErrorLine text={error} />}
      <Primary
        label={t('orders.confirm.confirm')}
        busy={busy}
        onPress={() => {
          flight.current.run(onConfirm);
        }}
        testID="order-confirm-confirm"
      />
      <Secondary label={t('orders.confirm.cancel')} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}

/** İtiraz sayfası: tür + açıklama + isteğe bağlı fotoğraf. */
export function DisputeSheet({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (form: DisputeForm, photoUri: string | null) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<DisputeForm>(EMPTY_DISPUTE_FORM);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [shooting, setShooting] = useState(false);
  const [touched, setTouched] = useState(false);
  const flight = useRef(createSingleFlight());
  useEffect(() => {
    if (!busy) flight.current.release();
  }, [busy]);
  // Gönderilmeden kapanan sayfanın fotoğrafı cihazda kalmasın.
  const photoRef = useRef<string | null>(null);
  photoRef.current = photoUri;
  useEffect(
    () => () => {
      if (photoRef.current !== null) discardPhoto(photoRef.current);
    },
    [],
  );
  const problem = touched ? checkDisputeForm(form) : null;
  return (
    <Sheet onClose={onClose} closeLabel={t('orders.dispute.cancel')} testID="order-dispute-sheet">
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {t('orders.dispute.title')}
      </Text>
      <Text style={styles.body}>{t('orders.dispute.body')}</Text>
      <Text style={styles.label}>{t('orders.dispute.type_label')}</Text>
      <View style={styles.types}>
        {DISPUTE_TYPES.map((type) => {
          const selected = form.type === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: busy }}
              disabled={busy}
              onPress={() => {
                setForm((current) => ({ ...current, type }));
              }}
              style={({ pressed: isPressed }) => [
                styles.type,
                selected && styles.typeSelected,
                isPressed && pressed,
              ]}
              testID={`order-dispute-type-${type}`}
            >
              <Text style={[styles.typeText, selected && styles.typeTextSelected]}>
                {t(`orders.dispute.type.${type}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {problem === 'type_required' && (
        <Text style={styles.fieldError} accessibilityRole="alert">
          {t('orders.dispute.error.type_required')}
        </Text>
      )}
      <Text style={styles.label}>{t('orders.dispute.description_label')}</Text>
      <TextInput
        multiline
        maxLength={DISPUTE_DESCRIPTION_MAX}
        value={form.description}
        editable={!busy}
        onChangeText={(description) => {
          setForm((current) => ({ ...current, description }));
        }}
        accessibilityLabel={t('orders.dispute.description_label')}
        style={[
          styles.note,
          (problem === 'description_required' || problem === 'description_too_long') &&
            styles.noteError,
        ]}
        testID="order-dispute-description"
      />
      {(problem === 'description_required' || problem === 'description_too_long') && (
        <Text style={styles.fieldError} accessibilityRole="alert">
          {t(`orders.dispute.error.${problem}`)}
        </Text>
      )}
      <Text style={styles.label}>{t('orders.dispute.photo_label')}</Text>
      {photoUri !== null && (
        <Image
          source={{ uri: photoUri }}
          style={styles.thumb}
          accessibilityLabel={t('orders.dispute_card.photo_alt')}
          testID="order-dispute-photo"
        />
      )}
      <View style={styles.photoRow}>
        <View style={styles.flex}>
          <Secondary
            label={
              photoUri === null ? t('orders.dispute.photo_take') : t('orders.dispute.photo_replace')
            }
            disabled={busy}
            onPress={() => {
              setShooting(true);
            }}
            testID="order-dispute-photo-take"
          />
        </View>
        {photoUri !== null && (
          <View style={styles.flex}>
            <Secondary
              label={t('orders.dispute.photo_remove')}
              tone="danger"
              disabled={busy}
              onPress={() => {
                discardPhoto(photoUri);
                setPhotoUri(null);
              }}
            />
          </View>
        )}
      </View>
      {error !== null && <ErrorLine text={error} />}
      <Primary
        label={t('orders.dispute.submit')}
        tone="danger"
        busy={busy}
        onPress={() => {
          setTouched(true);
          if (checkDisputeForm(form) !== null) return;
          flight.current.run(() => {
            onSubmit(form, photoUri);
          });
        }}
        testID="order-dispute-submit"
      />
      <Secondary label={t('orders.dispute.cancel')} disabled={busy} onPress={onClose} />
      {shooting && (
        <DeliveryPhotoCamera
          onTaken={(uri) => {
            if (photoUri !== null) discardPhoto(photoUri);
            setPhotoUri(uri);
            setShooting(false);
          }}
          onClose={() => {
            setShooting(false);
          }}
        />
      )}
    </Sheet>
  );
}

/**
 * Teslim kanıtı: fotoğraf ve teslim anı iki tarafa; konum uyuşmazlığı ve mesafe yalnız toptancıya
 * (V7, F5.3b-AC3). Teslim anı yoksa kart yok.
 */
export function OrderProofCard({
  order,
  side,
  formatAt,
}: {
  readonly order: Order;
  readonly side: 'seller' | 'buyer';
  readonly formatAt: (iso: string) => string;
}) {
  const { t } = useTranslation();
  const delivery = order.delivery;
  const deliveredAt = delivery?.deliveredAt ?? null;
  if (delivery === null || deliveredAt === null) return null;
  const photoUrl = delivery.photoUrl ?? null;
  const sellerView = side === 'seller';
  const distance = delivery.distanceM ?? null;
  return (
    <View style={ui.card} testID="order-proof">
      <Text style={ui.cardTitle}>{t('orders.proof.title')}</Text>
      {photoUrl !== null ? (
        <Image
          source={{ uri: photoUrl }}
          style={styles.photo}
          accessibilityLabel={t('orders.proof.photo_alt')}
          testID="order-proof-photo"
        />
      ) : (
        <Text style={styles.hint}>{t('orders.proof.no_photo')}</Text>
      )}
      <View style={styles.row}>
        <Text style={styles.hint}>{t('orders.proof.delivered_at')}</Text>
        <Text style={styles.value}>{formatAt(deliveredAt)}</Text>
      </View>
      {sellerView && distance !== null && (
        <View style={styles.row} testID="order-proof-distance">
          <Text style={styles.hint}>{t('orders.proof.distance')}</Text>
          <Text style={styles.value}>{t('orders.proof.meters', { meters: distance })}</Text>
        </View>
      )}
      {sellerView && delivery.locationMismatch === true && (
        <View style={styles.warning} testID="order-proof-mismatch">
          <Text style={styles.warningText}>{t('orders.proof.location_mismatch')}</Text>
        </View>
      )}
    </View>
  );
}

/** İtiraz kartı: tür, açıklama, fotoğraf, açılış zamanı (iki taraf). Çözüm düğmesi yok (F5.4). */
export function OrderDisputeCard({
  order,
  formatAt,
}: {
  readonly order: Order;
  readonly formatAt: (iso: string) => string;
}) {
  const { t } = useTranslation();
  const dispute = order.dispute;
  if (dispute === null) return null;
  const resolved = dispute.status !== 'open';
  return (
    <View style={[ui.card, !resolved && styles.disputeCard]} testID="order-dispute-card">
      <View style={styles.row}>
        <Text style={ui.cardTitle}>{t('orders.dispute_card.title')}</Text>
        <Text
          style={[
            styles.statusText,
            dispute.status === 'accepted' && styles.statusAccepted,
            dispute.status === 'rejected' && styles.statusRejected,
          ]}
          testID="order-dispute-status"
        >
          {t(`orders.dispute_card.status.${dispute.status}`)}
        </Text>
      </View>
      <Text style={styles.strong} testID="order-dispute-type">
        {t(`orders.dispute.type.${dispute.type}`)}
      </Text>
      <Text style={styles.body} testID="order-dispute-text">
        {dispute.description}
      </Text>
      {dispute.photoUrl !== null && (
        <Image
          source={{ uri: dispute.photoUrl }}
          style={styles.photo}
          accessibilityLabel={t('orders.dispute_card.photo_alt')}
        />
      )}
      <Text style={styles.hint}>
        {t('orders.dispute_card.opened_at')} {formatAt(dispute.openedAt)}
      </Text>
      {/* F5.4: toptancının kararı ve notu (yalnız gösterim; çözüm web'de). */}
      {resolved && dispute.resolutionNote !== null && (
        <View style={styles.resolution} testID="order-dispute-resolution">
          <Text style={styles.hint}>{t('orders.resolve.note_title')}</Text>
          <Text style={styles.body}>{dispute.resolutionNote}</Text>
          {dispute.resolvedAt !== null && (
            <Text style={styles.hint}>
              {t('orders.resolve.resolved_at')} {formatAt(dispute.resolvedAt)}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/** Otomatik onay çipi (sistem süre dolunca onayladı). */
export function AutoConfirmedChip() {
  const { t } = useTranslation();
  return (
    <View style={styles.chip} testID="order-auto-confirmed">
      <Text style={styles.chipText}>{t('orders.confirm.auto_confirmed')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  left: { fontSize: 16, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  value: { fontSize: 13, color: colors.text, fontVariant: ['tabular-nums'] },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
  },
  actions: { gap: space.sm },
  warning: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.warningSoft,
  },
  warningText: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.warningText },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  types: { gap: space.sm },
  type: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  typeText: { fontSize: 14, color: colors.text },
  typeTextSelected: { fontWeight: '700', color: colors.accent },
  fieldError: { fontSize: 12, lineHeight: 17, color: colors.danger, fontWeight: '500' },
  note: {
    minHeight: 110,
    textAlignVertical: 'top',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: space.md,
    fontSize: 15,
    color: colors.text,
  },
  noteError: { borderColor: colors.danger },
  photoRow: { flexDirection: 'row', gap: space.md },
  thumb: {
    width: '100%',
    height: 160,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
  },
  photo: {
    width: '100%',
    height: 200,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
  },
  disputeCard: { borderColor: colors.danger },
  statusText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  statusAccepted: { color: colors.successText },
  statusRejected: { color: colors.textMuted },
  resolution: {
    gap: space.xs,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
});
