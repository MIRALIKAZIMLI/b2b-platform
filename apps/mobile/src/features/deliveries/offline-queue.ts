// Kargocu çevrimdışı kuyruğu (F5.2b; SF-06 "Kargocu çevrimdışı"; R66). Saf TS: depo ve taşıyıcı
// parametreyle gelir (Vitest). Kurallar:
// - Önce diske yaz: her "Teslim ettim" / "Teslim edilemedi" dokunuşu önce kayıt olur, sonra gönderilir.
//   `Idempotency-Key` ve dokunma anı kayıtta bir kez üretilir; yeniden denemede aynısı gider
//   (F5.2b-AC1). Çevrimiçi ve çevrimdışı tek yol.
// - Fotoğraf bir kez yüklenir: `fileId` kayda yazılır, sonraki denemede yeniden yüklenmez (AC3).
// - Sonuç: 2xx → kayıt ve fotoğraf silinir; geçici hata → bekler; kalıcı hata / süre dolumu →
//   kayıt işaretlenir, fotoğraf silinir, kargocu kaydı siler (AC4).
// - Tek gönderici: aynı anda ikinci `flush` başlamaz, ilkini bekler.
// 🔒 Konum, fotoğraf yolu ve iletişim bilgisi log'a, hata metnine ve dosya adına girmez (AC6):
// bu modül hiç log yazmaz; kayıtta yalnız hata `code`'u tutulur. Telefon/adres kayda girmez.
import {
  createIdempotencyKey,
  type DeliveryFailureReason,
  deliveredRequestBody,
  failedRequestBody,
  type GeoPoint,
  SETTING_DEFINITIONS,
} from '@b2b/shared';
import { DeliveryError } from './api';

/**
 * Ağ hatasından sonra yeniden deneme beklemeleri (istemci UX süresi, iş kuralı değil; Mimar F5.2b
 * onayı: tek yerde adlı sabit). Son değer üst sınırdır. Yalnız uygulama açıkken çalışır.
 */
export const DELIVERY_QUEUE_RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 300_000] as const;

/**
 * Kayıt bu yaştan büyükse gönderilmez, "süresi doldu" olur. Sunucunun `delivery.offline_max_age_hours`
 * varsayılanıyla aynı (sayı burada yazılmaz); asıl karar sunucuda (`422 DELIVERY_TIMESTAMP_TOO_OLD`).
 * `idempotency.ttl_hours` da 24 olduğundan anahtar süresi dolmadan gönderim kesilir.
 */
export const DELIVERY_QUEUE_MAX_AGE_HOURS =
  SETTING_DEFINITIONS['delivery.offline_max_age_hours'].default;

const MS_PER_HOUR = 3_600_000;

export type QueueKind = 'delivered' | 'failed';
export type QueueState = 'pending' | 'failed_permanent' | 'expired';

export interface QueueRecord {
  readonly v: 1;
  /** Rastgele kayıt kimliği (dosya adı); kişisel veri taşımaz. */
  readonly id: string;
  readonly kind: QueueKind;
  readonly deliveryId: string;
  readonly orderNumber: string;
  readonly userId: string;
  readonly businessId: string;
  readonly idempotencyKey: string;
  /** Dokunma anı (ISO); "Teslim ettim"de `deliveredAt` olarak gider. */
  readonly createdAt: string;
  readonly location?: GeoPoint;
  readonly reason?: DeliveryFailureReason;
  readonly note?: string;
  /** Kuyruk klasöründeki fotoğraf; gönderim / kalıcı hata sonrası silinir. */
  readonly photoPath?: string;
  readonly photoSizeBytes?: number;
  /** Yükleme tamamlandı (`complete` 200): yeniden yüklenmez. */
  readonly photoFileId?: string;
  readonly attempts: number;
  readonly state: QueueState;
  /** Yalnız API hata kodu (ör. `INVALID_STATE_TRANSITION`). */
  readonly errorCode?: string;
}

/** Cihaz deposu (uygulamada `expo-file-system`, `queue-storage.ts`; testte bellek). */
export interface QueueStorage {
  /** Geçerli kayıtlar; bozuk / yarım dosyalar atlanır ve silinir. */
  list(): Promise<QueueRecord[]>;
  /** Kaydı bölünmez yazar (geçici dosya → ad değiştirme). */
  put(record: QueueRecord): Promise<void>;
  /** Kaydı ve fotoğrafını siler. */
  remove(record: QueueRecord): Promise<void>;
  /** Yalnız fotoğrafı siler. */
  removePhoto(path: string): Promise<void>;
  /** Çıkış: tüm kayıtlar ve fotoğraflar. */
  clear(): Promise<void>;
}

/** Ağ tarafı (uygulamada `api.ts` + oturum istemcisi). Hatalar `DeliveryError` ya da ağ hatası. */
export interface DeliveryTransport {
  uploadPhoto(
    businessId: string,
    photo: { readonly path: string; readonly sizeBytes: number },
  ): Promise<string>;
  delivered(record: QueueRecord, photoFileId: string | undefined): Promise<void>;
  failed(record: QueueRecord): Promise<void>;
}

export type SendOutcome = 'wait' | 'permanent' | 'expired';

/**
 * F5.2b-AC4: hata → kuyruk davranışı. Ağ hatası (yanıt yok), 5xx, 429, 401 (oturum yenilemesi
 * ayrı ilgilenir), depo yükleme hatası ve `409 IDEMPOTENCY_CONFLICT` + `in_progress` bekler.
 * `422 DELIVERY_TIMESTAMP_TOO_OLD` süresi doldu. Diğer 4xx (404, 403, `409
 * INVALID_STATE_TRANSITION`, `422 DELIVERY_PHOTO_*`, `FILE_INVALID`, `VALIDATION_FAILED`…) kalıcı.
 */
export function classifySendError(error: unknown): SendOutcome {
  if (!(error instanceof DeliveryError)) return 'wait';
  if (error.code === 'UPLOAD_FAILED') return 'wait';
  if (error.status >= 500 || error.status === 429 || error.status === 401) return 'wait';
  if (error.status === 409 && error.inProgress) return 'wait';
  if (error.code === 'DELIVERY_TIMESTAMP_TOO_OLD') return 'expired';
  return 'permanent';
}

/** Ağ hatası sayısına göre sonraki deneme beklemesi (1. hata → ilk değer; sonra üst sınır). */
export function nextRetryDelay(consecutiveFailures: number): number {
  const index = Math.min(
    Math.max(consecutiveFailures - 1, 0),
    DELIVERY_QUEUE_RETRY_DELAYS_MS.length - 1,
  );
  return DELIVERY_QUEUE_RETRY_DELAYS_MS[index] ?? DELIVERY_QUEUE_RETRY_DELAYS_MS[0];
}

export function isExpired(record: Pick<QueueRecord, 'createdAt'>, now: Date): boolean {
  return now.getTime() - Date.parse(record.createdAt) > DELIVERY_QUEUE_MAX_AGE_HOURS * MS_PER_HOUR;
}

export interface EnqueueDelivered {
  readonly kind: 'delivered';
  readonly deliveryId: string;
  readonly orderNumber: string;
  readonly userId: string;
  readonly businessId: string;
  readonly location?: GeoPoint | undefined;
  readonly photo?: { readonly path: string; readonly sizeBytes: number } | undefined;
}

export interface EnqueueFailed {
  readonly kind: 'failed';
  readonly deliveryId: string;
  readonly orderNumber: string;
  readonly userId: string;
  readonly businessId: string;
  readonly location?: GeoPoint | undefined;
  readonly reason: DeliveryFailureReason;
  readonly note?: string | undefined;
}

export interface FlushResult {
  readonly sent: number;
  /** Gönderilen kayıtların türü ve teslimatı (liste yenilemesi ve bilgi satırı için). */
  readonly sentRecords: readonly Pick<QueueRecord, 'kind' | 'deliveryId'>[];
  /** Geçici hatayla bekleyen kayıt var. */
  readonly waiting: boolean;
}

export interface DeliveryQueueOptions {
  readonly storage: QueueStorage;
  readonly transport: DeliveryTransport;
  readonly now: () => Date;
  readonly newId?: () => string;
}

/** Kuyruk zaten bu teslimat için bekleyen bir "Teslim ettim" kaydı tutuyor (çift dokunuş). */
export class DuplicateDeliveryError extends Error {
  constructor() {
    super('DUPLICATE_DELIVERED');
  }
}

function hexId(): string {
  return createIdempotencyKey('q').slice(2);
}

export class DeliveryQueue {
  private readonly storage: QueueStorage;
  private readonly transport: DeliveryTransport;
  private readonly now: () => Date;
  private readonly newId: () => string;
  private running: Promise<FlushResult> | undefined;
  private rerun: Promise<FlushResult> | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(options: DeliveryQueueOptions) {
    this.storage = options.storage;
    this.transport = options.transport;
    this.now = options.now;
    this.newId = options.newId ?? hexId;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  /** Bu kullanıcının kayıtları (başka kullanıcınınki görünmez; F5.2b-AC5). Eski önce. */
  async records(userId: string): Promise<QueueRecord[]> {
    const all = await this.storage.list();
    return all
      .filter((record) => record.userId === userId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  }

  /** Kaydı diske yazar (gönderim ayrı: `flush`). Anahtar ve zaman burada bir kez üretilir. */
  async enqueue(input: EnqueueDelivered | EnqueueFailed): Promise<QueueRecord> {
    // Çift dokunuş / ikinci gönderim: bekleyen kayıt bitene kadar flush'ı bekletmeden denetlenir.
    if (input.kind === 'delivered') {
      const existing = await this.records(input.userId);
      if (
        existing.some(
          (record) =>
            record.kind === 'delivered' &&
            record.deliveryId === input.deliveryId &&
            record.state === 'pending',
        )
      ) {
        throw new DuplicateDeliveryError();
      }
    }
    const base = {
      v: 1 as const,
      id: this.newId(),
      deliveryId: input.deliveryId,
      orderNumber: input.orderNumber,
      userId: input.userId,
      businessId: input.businessId,
      idempotencyKey: createIdempotencyKey('dlv'),
      createdAt: this.now().toISOString(),
      attempts: 0,
      state: 'pending' as const,
      ...(input.location === undefined ? {} : { location: input.location }),
    };
    const record: QueueRecord =
      input.kind === 'delivered'
        ? {
            ...base,
            kind: 'delivered',
            ...(input.photo === undefined
              ? {}
              : { photoPath: input.photo.path, photoSizeBytes: input.photo.sizeBytes }),
          }
        : {
            ...base,
            kind: 'failed',
            reason: input.reason,
            ...(input.note === undefined || input.note.trim() === ''
              ? {}
              : { note: input.note.trim() }),
          };
    await this.storage.put(record);
    this.changed();
    return record;
  }

  /** Kargocu "Sil": kalıcı hatalı / süresi dolmuş (ya da bekleyen) kaydı siler. */
  async discard(record: QueueRecord): Promise<void> {
    await this.storage.remove(record);
    this.changed();
  }

  /** Çıkış ve oturum düşmesi (F5.2b-AC5). */
  async clear(): Promise<void> {
    await this.storage.clear();
    this.changed();
  }

  /**
   * Bekleyen kayıtları sırayla gönderir. Gönderim sürerken gelen çağrı yeni gönderim başlatmaz: süren
   * gönderimin bitmesini bekler, sonra bir tur daha çalışır (arada eklenen kayıt da gider). Bekleyen
   * çağrılar aynı ek turu paylaşır.
   */
  flush(userId: string): Promise<FlushResult> {
    if (this.running !== undefined) {
      this.rerun ??= this.running.then(() => {
        this.rerun = undefined;
        return this.flush(userId);
      });
      return this.rerun;
    }
    const current = this.flushOnce(userId).finally(() => {
      if (this.running === current) this.running = undefined;
    });
    this.running = current;
    return current;
  }

  private async flushOnce(userId: string): Promise<FlushResult> {
    const sentRecords: Pick<QueueRecord, 'kind' | 'deliveryId'>[] = [];
    let waiting = false;
    for (const record of await this.records(userId)) {
      if (record.state !== 'pending') continue;
      if (isExpired(record, this.now())) {
        await this.settle(record, 'expired', undefined);
        continue;
      }
      const result = await this.sendOne(record);
      if (result === 'sent') sentRecords.push({ kind: record.kind, deliveryId: record.deliveryId });
      if (result === 'wait') {
        // Ağ yoksa sonraki kayıtlar da gitmez; sıra korunur.
        waiting = true;
        break;
      }
    }
    if (sentRecords.length > 0) this.changed();
    return { sent: sentRecords.length, sentRecords, waiting };
  }

  private async sendOne(record: QueueRecord): Promise<'sent' | SendOutcome> {
    let current: QueueRecord = { ...record, attempts: record.attempts + 1 };
    await this.storage.put(current);
    try {
      if (current.kind === 'delivered') {
        let fileId = current.photoFileId;
        if (fileId === undefined && current.photoPath !== undefined) {
          fileId = await this.transport.uploadPhoto(current.businessId, {
            path: current.photoPath,
            sizeBytes: current.photoSizeBytes ?? 0,
          });
          // AC3: yükleme bitti; uç başarısız olsa da bir daha yüklenmez.
          current = { ...current, photoFileId: fileId };
          await this.storage.put(current);
        }
        await this.transport.delivered(current, fileId);
      } else {
        await this.transport.failed(current);
      }
    } catch (error) {
      const outcome = classifySendError(error);
      if (outcome === 'wait') return 'wait';
      await this.settle(current, outcome, error instanceof DeliveryError ? error.code : undefined);
      return outcome;
    }
    await this.storage.remove(current);
    return 'sent';
  }

  private async settle(
    record: QueueRecord,
    outcome: 'permanent' | 'expired',
    errorCode: string | undefined,
  ): Promise<void> {
    if (record.photoPath !== undefined) await this.storage.removePhoto(record.photoPath);
    // Kalıcı / süresi dolmuş kayıtta yalnız gösterim alanları kalır: konum ve fotoğraf silinir.
    const settled: QueueRecord = {
      v: 1,
      id: record.id,
      kind: record.kind,
      deliveryId: record.deliveryId,
      orderNumber: record.orderNumber,
      userId: record.userId,
      businessId: record.businessId,
      idempotencyKey: record.idempotencyKey,
      createdAt: record.createdAt,
      attempts: record.attempts,
      state: outcome === 'expired' ? 'expired' : 'failed_permanent',
      ...(errorCode === undefined ? {} : { errorCode }),
    };
    await this.storage.put(settled);
    this.changed();
  }
}

/** Kuyruk satırı → `/delivered` gövdesi (US-047-AC1; F5.2b-AC1: ilk dokunma anı). */
export function deliveredBodyOf(record: QueueRecord, photoFileId: string | undefined) {
  return deliveredRequestBody({
    deliveredAt: record.createdAt,
    location: record.location,
    photoFileId,
  });
}

/** Kuyruk satırı → `/failed` gövdesi. */
export function failedBodyOf(record: QueueRecord) {
  return failedRequestBody({
    reason: record.reason ?? 'other',
    note: record.note,
    location: record.location,
  });
}
