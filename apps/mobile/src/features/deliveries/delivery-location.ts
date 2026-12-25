// Teslim anının konumu (F5.2b; US-047 AC1, AC3; SF-06 "GPS izni yok"). Tek okuma, zaman aşımıyla:
// önce anlık konum (orta doğruluk, pil dostu), süre aşılırsa son bilinen konum (yakın zamanlı),
// o da yoksa konumsuz gönderilir; sunucu `locationMismatch` işaretler. İzin kalıcı reddedildiyse
// gönderim engellenmez, ekranda "Ayarları aç" önerilir.
// 🔒 Konum log'a ve hata metnine yazılmaz.
import * as Location from 'expo-location';
import type { GeoPoint } from '@b2b/shared';

/** Anlık konum için en çok bekleme (istemci UX süresi). */
export const LOCATION_TIMEOUT_MS = 10_000;
/** Zaman aşımında kabul edilen son bilinen konumun en büyük yaşı. */
export const LAST_KNOWN_MAX_AGE_MS = 5 * 60_000;

export type LocationAccess = 'granted' | 'denied' | 'blocked';

export interface LocationFix {
  readonly access: LocationAccess;
  readonly point?: GeoPoint;
}

function timeout(ms: number): Promise<undefined> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(undefined);
    }, ms);
  });
}

async function currentPoint(): Promise<GeoPoint | undefined> {
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      timeout(LOCATION_TIMEOUT_MS),
    ]);
    const fallback =
      position ?? (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }));
    if (fallback === null) return undefined;
    return { lat: fallback.coords.latitude, lng: fallback.coords.longitude };
  } catch {
    // Konum servisi kapalı / okunamadı: konumsuz gönderilir (ayrıntı loglanmaz).
    return undefined;
  }
}

/** İzin (gerekirse sorulur) + tek konum okuma. */
export async function readDeliveryLocation(): Promise<LocationFix> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (!permission.granted) return { access: permission.canAskAgain ? 'denied' : 'blocked' };
  const point = await currentPoint();
  return point === undefined ? { access: 'granted' } : { access: 'granted', point };
}
