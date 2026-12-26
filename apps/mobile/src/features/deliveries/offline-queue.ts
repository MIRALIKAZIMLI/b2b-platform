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
  type CashCollected,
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
 * Toptancı bu ayarı varsayılandan büyütürse istemci yine varsayılanda "süresi doldu" der (bilerek
 * kabul; idempotens süresi de varsayılan 24 saat — Müfettiş #126 not 2).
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
  /**
   * F5.7b kapıda nakit (US-051 AC2, R66): gövdeyle birlikte saklanır; yeniden denemede aynı tutar aynı
   * `idempotencyKey` ile gider (tek ödeme). Kalıcı hatada silinir.
   */
  readonly cashCollected?: CashCollected;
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

/** Kuyruktaki fotoğraf dosyası cihazda yok. Kayıtta gösterilecek kod `DELIVERY_PHOTO_INVALID`. */
export class PhotoMissingError extends DeliveryError {
  constructor() {
    super({ code: 'DELIVERY_PHOTO_INVALID' }, 0);
  }
}

/**
 * F5.2b-AC4: hata → kuyruk davranışı. Ağ hatası (yanıt yok), 5xx, 429, 401 (oturum yenilemesi
 * ayrı ilgilenir), depo yükleme hatası ve `409 IDEMPOTENCY_CONFLICT` + `in_progress` bekler.
 * `422 DELIVERY_TIMESTAMP_TOO_OLD` süresi doldu. Diğer 4xx (404, 403, `409
 * INVALID_STATE_TRANSITION`, `422 DELIVERY_PHOTO_*`, `FILE_INVALID`, `VALIDATION_FAILED`…) kalıcı.
 */
export function classifySendError(error: unknown): SendOutcome {
  // Cihazda fotoğraf dosyası yok (silinmiş): yeniden denemek düzeltmez, kalıcı (Müfettiş #126 not 1).
  if (error instanceof PhotoMissingError) return 'permanent';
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
  readonly cashCollected?: CashCollected | undefined;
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

/** Kuyruk bu teslimat için aynı türde bekleyen bir kayıt tutuyor (çift dokunuş; Müfettiş #126 M1). */
export class DuplicateDeliveryError extends Error {
  constructor() {
    super('DUPLICATE_DELIVERY_RECORD');
  }
}

/** Çıkış (`clear`) süren gönderimi kesti: bu tur artık diske yazmaz (Müfettiş #126 M2). */
class QueueClearedError extends Error {
  constructor() {
    super('DELIVERY_QUEUE_CLEARED');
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
  /** Süren gönderimden sonra çalışacak ek tur, kullanıcı başına (çıkış–giriş arası paylaşılmaz). */
  private readonly reruns = new Map<string, Promise<FlushResult>>();
  /** `enqueue` ve `clear` sırayla çalışır (denetle-yaz yarışı yok; M1). */
  private writes: Promise<unknown> = Promise.resolve();
  /** Her `clear`'da artar; eski nesilden gönderim diske yazmaz, yazdığını geri siler (M2). */
  private generation = 0;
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

  /** Yazma işlemlerini tek sıraya koyar; önceki işlemin hatası sonrakini durdurmaz. */
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writes.then(task, task);
    this.writes = next.catch(() => undefined);
    return next;
  }

  /**
   * Kaydı diske yazar (gönderim ayrı: `flush`). Anahtar ve zaman burada bir kez üretilir. Aynı
   * teslimat için aynı türde bekleyen kayıt varsa `DuplicateDeliveryError` (çift dokunuş; denetim ve
   * yazma aynı sırada, eşzamanlı iki çağrıda yalnız biri yazar — M1).
   */
  enqueue(input: EnqueueDelivered | EnqueueFailed): Promise<QueueRecord> {
    return this.serial(() => this.enqueueNow(input));
  }

  private async enqueueNow(input: EnqueueDelivered | EnqueueFailed): Promise<QueueRecord> {
    const existing = await this.records(input.userId);
    if (
      existing.some(
        (record) =>
          record.kind === input.kind &&
          record.deliveryId === input.deliveryId &&
          record.state === 'pending',
      )
    ) {
      throw new DuplicateDeliveryError();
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
            ...(input.cashCollected === undefined ? {} : { cashCollected: input.cashCollected }),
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

  /**
   * Çıkış ve oturum düşmesi (F5.2b-AC5). Nesil hemen artar: süren gönderim bundan sonra diske yazmaz,
   * yazmakta olduğunu geri siler (M2). Ağ isteğinin bitmesi beklenmez (çıkış takılmasın).
   */
  clear(): Promise<void> {
    this.generation += 1;
    this.reruns.clear();
    return this.serial(async () => {
      await this.storage.clear();
      this.changed();
    });
  }

  /** Bu gönderim turunun nesli hâlâ geçerliyse yazar; değilse yazmaz ya da yazdığını siler. */
  private async persist(record: QueueRecord, generation: number): Promise<void> {
    if (generation !== this.generation) throw new QueueClearedError();
    await this.storage.put(record);
    if (generation !== this.generation) {
      await this.storage.remove(record);
      throw new QueueClearedError();
    }
  }

  /**
   * Bekleyen kayıtları sırayla gönderir. Gönderim sürerken gelen çağrı yeni gönderim başlatmaz: süren
   * gönderimin bitmesini bekler, sonra bir tur daha çalışır (arada eklenen kayıt da gider). Bekleyen
   * çağrılar aynı ek turu paylaşır.
   */
  flush(userId: string): Promise<FlushResult> {
    if (this.running !== undefined) {
      let rerun = this.reruns.get(userId);
      if (rerun === undefined) {
        rerun = this.running.then(() => {
          this.reruns.delete(userId);
          return this.flush(userId);
        });
        this.reruns.set(userId, rerun);
      }
      return rerun;
    }
    const current = this.flushOnce(userId, this.generation).finally(() => {
      if (this.running === current) this.running = undefined;
    });
    this.running = current;
    return current;
  }

  private async flushOnce(userId: string, generation: number): Promise<FlushResult> {
    const sentRecords: Pick<QueueRecord, 'kind' | 'deliveryId'>[] = [];
    let waiting = false;
    try {
      for (const record of await this.records(userId)) {
        if (generation !== this.generation) break;
        if (record.state !== 'pending') continue;
        if (isExpired(record, this.now())) {
          await this.settle(record, 'expired', undefined, generation);
          continue;
        }
        const result = await this.sendOne(record, generation);
        if (result === 'sent') {
          sentRecords.push({ kind: record.kind, deliveryId: record.deliveryId });
        }
        if (result === 'wait') {
          // Ağ yoksa sonraki kayıtlar da gitmez; sıra korunur.
          waiting = true;
          break;
        }
      }
    } catch (error) {
      // Çıkış turu kesti: bekleyen sayılmaz, yeniden denenmez.
      if (!(error instanceof QueueClearedError)) throw error;
      return { sent: 0, sentRecords: [], waiting: false };
    }
    if (sentRecords.length > 0) this.changed();
    return { sent: sentRecords.length, sentRecords, waiting };
  }

  private async sendOne(record: QueueRecord, generation: number): Promise<'sent' | SendOutcome> {
    let current: QueueRecord = { ...record, attempts: record.attempts + 1 };
    await this.persist(current, generation);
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
          await this.persist(current, generation);
        }
        await this.transport.delivered(current, fileId);
      } else {
        await this.transport.failed(current);
      }
    } catch (error) {
      if (error instanceof QueueClearedError) throw error;
      const outcome = classifySendError(error);
      if (outcome === 'wait') return 'wait';
      await this.settle(
        current,
        outcome,
        error instanceof DeliveryError ? error.code : undefined,
        generation,
      );
      return outcome;
    }
    // Gönderildi: kayıt her nesilde silinir (çıkıştan sonra da diskte kalmaz).
    await this.storage.remove(current);
    if (generation !== this.generation) throw new QueueClearedError();
    return 'sent';
  }

  private async settle(
    record: QueueRecord,
    outcome: 'permanent' | 'expired',
    errorCode: string | undefined,
    generation: number,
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
    await this.persist(settled, generation);
    this.changed();
  }
}

/** Kuyruk satırı → `/delivered` gövdesi (US-047-AC1; F5.2b-AC1: ilk dokunma anı). */
export function deliveredBodyOf(record: QueueRecord, photoFileId: string | undefined) {
  return deliveredRequestBody({
    deliveredAt: record.createdAt,
    location: record.location,
    photoFileId,
    cashCollected: record.cashCollected,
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
