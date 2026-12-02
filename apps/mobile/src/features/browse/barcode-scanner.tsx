// Kamerayla barkod okuma — tam ekran (F3.13; US-033 AC1). UX kararları:
// - Açılınca kamera izni sorulur; reddedilirse açıklama + "İcazə ver" ya da kalıcı redde
//   "Ayarları aç" (telefon ayarları). Kamera yalnız bu pencere açıkken çalışır.
// - Ortada çerçeve, altında "Barkodu çərçivəyə tutun". İlk geçerli barkodda okuma durur ve
//   pencere kapanır; geçersiz (QR, kontrol hanesi yanlış) okunursa kısa uyarı, okuma sürer.
// - Karanlık rafta fener düğmesi; "Bağla" ile çıkılır (Android geri tuşu da kapatır).
// Okunan metin → GTIN ve aday biçimler `barcode.ts`'de (saf, test edilir).
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, pressed, radius, space, touchTarget } from '../../lib/theme';
import { cameraAccess, SCANNABLE_BARCODE_TYPES, scannedGtin } from './barcode';

const INVALID_HINT_MS = 2000;

export function BarcodeScanner({
  onScanned,
  onClose,
}: {
  readonly onScanned: (gtin: string) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const done = useRef(false);
  const access = cameraAccess(permission);

  const asked = useRef(false);
  useEffect(() => {
    // Yalnız ilk açılışta kendiliğinden sorulur; sonra kullanıcı "İcazə ver"e basar.
    if (access !== 'ask' || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [access, requestPermission]);

  useEffect(() => {
    if (!invalid) return undefined;
    const timer = setTimeout(() => {
      setInvalid(false);
    }, INVALID_HINT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [invalid]);

  const handle = (data: string) => {
    if (done.current) return;
    const gtin = scannedGtin(data);
    if (gtin === null) {
      setInvalid(true);
      return;
    }
    done.current = true;
    onScanned(gtin);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root} testID="barcode-scanner">
        {access === 'granted' && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: [...SCANNABLE_BARCODE_TYPES] }}
            onBarcodeScanned={(result) => {
              handle(result.data);
            }}
          />
        )}
        <SafeAreaView style={styles.layer} edges={['top', 'bottom']}>
          <View style={styles.topBar}>
            <Text style={styles.title} accessibilityRole="header">
              {t('browse.barcode.title')}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed: isPressed }) => [styles.ghost, isPressed && pressed]}
              testID="barcode-close"
            >
              <Text style={styles.ghostText}>{t('browse.mobile.close')}</Text>
            </Pressable>
          </View>

          {access === 'granted' ? (
            <>
              <View style={styles.frameArea} pointerEvents="none">
                <View style={styles.frame} />
                <Text style={styles.hint}>{t('browse.barcode.hint')}</Text>
                {invalid && (
                  <View style={styles.toast} accessibilityRole="alert">
                    <Text style={styles.toastText}>{t('browse.barcode.invalid')}</Text>
                  </View>
                )}
              </View>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: torch }}
                onPress={() => {
                  setTorch((value) => !value);
                }}
                style={({ pressed: isPressed }) => [
                  styles.torch,
                  torch && styles.torchActive,
                  isPressed && pressed,
                ]}
                testID="barcode-torch"
              >
                <Text style={[styles.torchText, torch && styles.torchTextActive]}>
                  {torch ? t('browse.barcode.torch_off') : t('browse.barcode.torch_on')}
                </Text>
              </Pressable>
            </>
          ) : access === 'checking' ? null : (
            <View style={styles.card} accessibilityRole="alert">
              <Text style={styles.cardTitle}>{t('browse.barcode.permission_title')}</Text>
              <Text style={styles.cardBody}>
                {access === 'blocked'
                  ? t('browse.barcode.permission_blocked')
                  : t('browse.barcode.permission_body')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (access === 'blocked') void Linking.openSettings();
                  else void requestPermission();
                }}
                style={({ pressed: isPressed }) => [styles.primary, isPressed && pressed]}
                testID="barcode-permission"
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
  frameArea: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  frame: {
    width: '86%',
    aspectRatio: 1.8,
    borderRadius: radius.xl,
    borderWidth: 3,
    borderColor: colors.onCamera,
  },
  hint: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onCamera,
    textAlign: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.cameraScrim,
    overflow: 'hidden',
  },
  toast: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.warningSoft,
  },
  toastText: { fontSize: 14, fontWeight: '600', color: colors.warningText, textAlign: 'center' },
  torch: {
    alignSelf: 'center',
    minHeight: touchTarget + 8,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.cameraScrim,
  },
  torchActive: { backgroundColor: colors.onCamera },
  torchText: { fontSize: 15, fontWeight: '600', color: colors.onCamera },
  torchTextActive: { color: colors.text },
  card: {
    marginTop: 'auto',
    marginBottom: 'auto',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
  },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  cardBody: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  primary: {
    minHeight: touchTarget + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primaryText: { fontSize: 15, fontWeight: '700', color: colors.onAccent },
});
