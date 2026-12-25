// F5.2a (US-047 AC3; SF-06; V6): teslim konumunun şubeye uzaklığı ve konum uyuşmazlığı. Saf
// fonksiyonlar (birim testli). Koordinatlar ondalık metin (numeric(9,6)) ya da sayı olabilir; para
// değil, ölçüm olduğu için `number` kullanılır. 🔒 Girdi ve çıktı log'a yazılmaz.

/** Ortalama Dünya yarıçapı (m; IUGG). */
const EARTH_RADIUS_M = 6_371_008.8;

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** İki nokta arası büyük çember uzaklığı (haversine), tam metre. */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** Şube konumu anlık görüntüsü (metin) → nokta; eksik ya da geçersizse null. */
export function branchPoint(lat: string | null, lng: string | null): GeoPoint | null {
  if (lat === null || lng === null) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  if (Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return null;
  return point;
}

export interface LocationCheck {
  /** Şubeye uzaklık (m); konum ya da şube konumu yoksa null. */
  readonly distanceM: number | null;
  readonly mismatch: boolean;
}

/**
 * SF-06 / V6: GPS yoksa uyuşmazlık `true` (mesafe boş); şube konumu yoksa mesafe hesaplanamaz,
 * işaret konmaz; aksi hâlde eşikten uzaksa `true` (eşiğe eşit uyuşmazlık değil).
 */
export function checkLocation(
  courier: GeoPoint | null,
  branch: GeoPoint | null,
  thresholdMeters: number,
): LocationCheck {
  if (courier === null) return { distanceM: null, mismatch: true };
  if (branch === null) return { distanceM: null, mismatch: false };
  const distanceM = haversineMeters(courier, branch);
  return { distanceM, mismatch: distanceM > thresholdMeters };
}
