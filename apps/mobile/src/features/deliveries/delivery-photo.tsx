// Teslim fotoğrafı — tam ekran kamera (F5.2b; US-047 AC2). Barkod tarayıcı (F3.13) kalıbı:
// izin sorulur; reddedilirse açıklama + "İcazə ver" ya da kalıcı redde "Ayarları aç".
// Çekim JPEG, kalite 0,5 (dosya `files.image_max_mb` altında kalsın), EXIF verisi istenmez ve
// `additionalExif` verilmez: fotoğrafa konum yazılmaz. Fotoğraf önce önbellekte durur; "Teslim
// ettim"de kuyruk klasörüne taşınır.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, space, touchTarget } from '../../lib/theme';
import { cameraAccess } from '../browse/barcode';

/** Sıkıştırma kalitesi (0–1). */
export const DELIVERY_PHOTO_QUALITY = 0.5;

export function DeliveryPhotoCamera({
  onTaken,
  onClose,
}: {
  readonly onTaken: (uri: string) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const camera = useRef<CameraView>(null);
  const access = cameraAccess(permission);

  const asked = useRef(false);
  useEffect(() => {
    if (access !== 'ask' || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [access, requestPermission]);

  const shoot = async () => {
    if (busy || camera.current === null) return;
    setBusy(true);
    setFailed(false);
    try {
      const picture = await camera.current.takePictureAsync({
        quality: DELIVERY_PHOTO_QUALITY,
        exif: false,
      });
      onTaken(picture.uri);
    } catch {
      // Çekim başarısız: kısa uyarı, yeniden denenebilir (ayrıntı loglanmaz).
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root} testID="delivery-photo-camera">
        {access === 'granted' && (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />
        )}
        <SafeAreaView style={styles.layer} edges={['top', 'bottom']}>
          <View style={styles.topBar}>
            <Text style={styles.title} accessibilityRole="header">
              {t('deliveries.action.photo_title')}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed: isPressed }) => [styles.ghost, isPressed && pressed]}
              testID="delivery-photo-close"
            >
              <Text style={styles.ghostText}>{t('browse.mobile.close')}</Text>
            </Pressable>
          </View>
          <View style={styles.flex} />
          {access === 'granted' ? (
            <View style={styles.bottom}>
              {failed && (
                <View style={styles.toast} accessibilityRole="alert">
                  <Text style={styles.toastText}>{t('deliveries.action.photo_failed')}</Text>
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('deliveries.action.photo_shoot')}
                accessibilityState={{ busy, disabled: busy }}
                disabled={busy}
                onPress={() => {
                  void shoot();
                }}
                style={({ pressed: isPressed }) => [styles.shutter, isPressed && pressed]}
                testID="delivery-photo-shoot"
              >
                {busy ? <ActivityIndicator color={colors.text} /> : <View style={styles.dot} />}
              </Pressable>
            </View>
          ) : access === 'checking' ? null : (
            <View style={styles.card} accessibilityRole="alert">
              <Text style={styles.cardTitle}>{t('deliveries.action.camera_permission_title')}</Text>
              <Text style={styles.cardBody}>
                {access === 'blocked'
                  ? t('browse.barcode.permission_blocked')
                  : t('deliveries.action.camera_permission_body')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (access === 'blocked') void Linking.openSettings();
                  else void requestPermission();
                }}
                style={({ pressed: isPressed }) => [styles.primary, isPressed && pressed]}
                testID="delivery-photo-permission"
              >
                <Text style={styles.primaryText}>
                  {access === 'blocked'
                    ? t('browse.barcode.open_settings')
                    : t('browse.barcode.allow')}
                </Text>
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cameraBackground },
  layer: { flex: 1, padding: space.xl, gap: space.xl },
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '700', color: colors.onCamera },
  ghost: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.cameraScrim,
  },
  ghostText: { fontSize: 15, fontWeight: '600', color: colors.onCamera },
  bottom: { alignItems: 'center', gap: space.lg },
  toast: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.warningSoft,
  },
  toastText: { fontSize: 14, fontWeight: '600', color: colors.warningText, textAlign: 'center' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: radius.pill,
    borderWidth: 4,
    borderColor: colors.onCamera,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cameraScrim,
  },
  dot: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.onCamera },
  card: {
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
  },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  cardBody: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  primary: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
  },
  primaryText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
});
