// F5.2b kargocu çevrimdışı kuyruğu (saf TS; depo ve taşıyıcı sahte). Ekranlar telefonda elle.
import { createApiClient } from '@b2b/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeliveryError, markDelivered, markFailed, uploadDeliveryPhoto } from '../api';
import {
  classifySendError,
  DELIVERY_QUEUE_MAX_AGE_HOURS,
  DELIVERY_QUEUE_RETRY_DELAYS_MS,
  DeliveryQueue,
  type DeliveryTransport,
  deliveredBodyOf,
  DuplicateDeliveryError,
  failedBodyOf,
  isExpired,
  nextRetryDelay,
  PhotoMissingError,
  type QueueRecord,
  type QueueStorage,
} from '../offline-queue';

const SELLER = '0190a3b4-0000-7000-8000-0000000000a1';
const DELIVERY = '0190a3b4-0000-7000-8000-0000000000e1';
const DELIVERY_2 = '0190a3b4-0000-7000-8000-0000000000e2';
const USER_A = '0190a3b4-0000-7000-8000-0000000000b1';
const USER_B = '0190a3b4-0000-7000-8000-0000000000b2';
const FILE = '0190a3b4-0000-7000-8000-0000000000f1';
const T0 = new Date('2026-12-25T09:00:00Z');
const HOUR = 3_600_000;
const POINT = { lat: 40.409264, lng: 49.867092 };
const PHOTO = { path: 'file:///doc/delivery-queue/photos/p-1.jpg', sizeBytes: 120_000 };

/** Bellekte depo; yazılan her kaydın kopyasını tutar (yarım yazma yok). */
function memoryStorage() {
  const files = new Map<string, QueueRecord>();
  const photos = new Set<string>([PHOTO.path]);
  const storage: QueueStorage = {
    list: () => Promise.resolve([...files.values()].map((r) => ({ ...r }))),
    put: (record) => {
      files.set(record.id, { ...record });
      return Promise.resolve();
    },
    remove: (record) => {
      files.delete(record.id);
      if (record.photoPath !== undefined) photos.delete(record.photoPath);
      return Promise.resolve();
    },
    removePhoto: (path) => {
      photos.delete(path);
      return Promise.resolve();
    },
    clear: () => {
      files.clear();
      photos.clear();
      return Promise.resolve();
    },
  };
  return { storage, files, photos };
}

type Step = 'ok' | 'network' | DeliveryError;

/** Sahte taşıyıcı: her çağrı için sıradaki sonuç (boşsa ok). */
function fakeTransport(plan: { upload?: Step[]; delivered?: Step[]; failed?: Step[] } = {}) {
  const calls: { kind: string; key?: string; body?: unknown }[] = [];
  const next = async (list: Step[] | undefined) => {
    const step = list?.shift() ?? 'ok';
    if (step === 'network') throw new TypeError('Network request failed');
    if (step instanceof DeliveryError) throw step;
    return Promise.resolve();
  };
  const transport: DeliveryTransport = {
    async uploadPhoto() {
      calls.push({ kind: 'upload' });
      await next(plan.upload);
      return FILE;
    },
    async delivered(record, fileId) {
      calls.push({
        kind: 'delivered',
        key: record.idempotencyKey,
        body: deliveredBodyOf(record, fileId),
      });
      await next(plan.delivered);
    },
    async failed(record) {
      calls.push({ kind: 'failed', key: record.idempotencyKey, body: failedBodyOf(record) });
      await next(plan.failed);
    },
  };
  return { transport, calls };
}

function setup(plan?: Parameters<typeof fakeTransport>[0]) {
  let now = T0;
  const mem = memoryStorage();
  const fake = fakeTransport(plan);
  let n = 0;
  const queue = new DeliveryQueue({
    storage: mem.storage,
    transport: fake.transport,
    now: () => now,
    newId: () => `rec-${String((n += 1))}`,
  });
  return {
    queue,
    ...mem,
    ...fake,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
  };
}

const error = (status: number, code: string, details?: unknown) =>
  new DeliveryError({ code, message: 'x', ...(details === undefined ? {} : { details }) }, status);

const delivered = (extra: Partial<{ deliveryId: string; userId: string }> = {}) => ({
  kind: 'delivered' as const,
  deliveryId: extra.deliveryId ?? DELIVERY,
  orderNumber: 'S-1001',
  userId: extra.userId ?? USER_A,
  businessId: SELLER,
  location: POINT,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('F5.2b kuyruk', () => {
  it('US-047-AC1 "Teslim ettim": gövde dokunma anı + konum; başarıda kayıt silinir', async () => {
    const q = setup();
    await q.queue.enqueue(delivered());
    q.advance(30_000); // gönderim dokunmadan sonra: zaman yine dokunma anı
    const result = await q.queue.flush(USER_A);
    expect(result).toMatchObject({ sent: 1, waiting: false });
    expect(result.sentRecords).toEqual([{ kind: 'delivered', deliveryId: DELIVERY }]);
    expect(q.calls[0]?.body).toEqual({ deliveredAt: T0.toISOString(), ...POINT });
    expect(q.files.size).toBe(0);
  });

  it('US-047-AC1 konum yoksa lat/lng hiç gönderilmez (sunucu location_mismatch işaretler)', async () => {
    const q = setup();
    await q.queue.enqueue({ ...delivered(), location: undefined });
    await q.queue.flush(USER_A);
    expect(q.calls[0]?.body).toEqual({ deliveredAt: T0.toISOString() });
  });

  it('F5.2b-AC1 üç ağ hatası sonrası aynı Idempotency-Key ve ilk deliveredAt gider', async () => {
    const q = setup({ delivered: ['network', error(503, 'SERVICE_UNAVAILABLE'), 'network'] });
    const record = await q.queue.enqueue(delivered());
    for (let i = 0; i < 3; i += 1) {
      q.advance(HOUR);
      expect((await q.queue.flush(USER_A)).waiting).toBe(true);
    }
    q.advance(HOUR);
    expect((await q.queue.flush(USER_A)).sent).toBe(1);
    const sends = q.calls.filter((c) => c.kind === 'delivered');
    expect(sends).toHaveLength(4);
    expect(new Set(sends.map((c) => c.key))).toEqual(new Set([record.idempotencyKey]));
    expect(record.idempotencyKey.length).toBeGreaterThanOrEqual(16);
    expect(record.idempotencyKey.length).toBeLessThanOrEqual(64);
    for (const send of sends) {
      expect((send.body as { deliveredAt: string }).deliveredAt).toBe(T0.toISOString());
    }
  });

  it('F5.2b-AC1 çift dokunuş: aynı teslimata ikinci bekleyen "Teslim ettim" kaydı açılmaz', async () => {
    const q = setup({ delivered: ['network'] });
    await q.queue.enqueue(delivered());
    await expect(q.queue.enqueue(delivered())).rejects.toBeInstanceOf(DuplicateDeliveryError);
  });

  it('F5.2b-AC1 tek gönderici: eşzamanlı flush aynı kaydı aynı anda iki kez göndermez; arada eklenen kayıt ek turda gider', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    let release: (() => void) | undefined;
    const sent: string[] = [];
    let n = 0;
    const queue = new DeliveryQueue({
      storage: memoryStorage().storage,
      now: () => T0,
      newId: () => `rec-${String((n += 1))}`,
      transport: {
        uploadPhoto: () => Promise.resolve(FILE),
        async delivered(record) {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          if (sent.length === 0) await new Promise<void>((r) => (release = r));
          sent.push(record.deliveryId);
          inFlight -= 1;
        },
        failed: () => Promise.resolve(),
      },
    });
    await queue.enqueue(delivered());
    const first = queue.flush(USER_A);
    await queue.enqueue(delivered({ deliveryId: DELIVERY_2 }));
    const second = queue.flush(USER_A);
    const third = queue.flush(USER_A);
    expect(third).toBe(second);
    await new Promise((r) => setTimeout(r, 0));
    release?.();
    await Promise.all([first, second]);
    expect(maxInFlight).toBe(1);
    expect(sent).toEqual([DELIVERY, DELIVERY_2]);
  });

  it('F5.2b-AC3 fotoğraf bir kez yüklenir; complete sonrası uç 503 → yeniden denemede yükleme yok', async () => {
    const q = setup({ delivered: [error(503, 'SERVICE_UNAVAILABLE')] });
    await q.queue.enqueue({ ...delivered(), photo: PHOTO });
    expect((await q.queue.flush(USER_A)).waiting).toBe(true);
    const saved = [...q.files.values()][0];
    expect(saved?.photoFileId).toBe(FILE);
    expect((await q.queue.flush(USER_A)).sent).toBe(1);
    expect(q.calls.map((c) => c.kind)).toEqual(['upload', 'delivered', 'delivered']);
    expect(q.calls[2]?.body).toMatchObject({ photoFileId: FILE });
    expect(q.photos.has(PHOTO.path)).toBe(false);
  });

  it('F5.2b-AC3 yükleme tamamlanmadan kopma: fileId yazılmaz, sonraki denemede yeniden yüklenir', async () => {
    const q = setup({ upload: ['network'] });
    await q.queue.enqueue({ ...delivered(), photo: PHOTO });
    expect((await q.queue.flush(USER_A)).waiting).toBe(true);
    expect([...q.files.values()][0]?.photoFileId).toBeUndefined();
    expect((await q.queue.flush(USER_A)).sent).toBe(1);
    expect(q.calls.map((c) => c.kind)).toEqual(['upload', 'upload', 'delivered']);
  });

  it('F5.2b-AC4 sınıflama tablosu: bekle / kalıcı / süresi doldu', () => {
    const rows: [unknown, ReturnType<typeof classifySendError>][] = [
      [new TypeError('Network request failed'), 'wait'],
      [error(500, 'INTERNAL_ERROR'), 'wait'],
      [error(503, 'SERVICE_UNAVAILABLE'), 'wait'],
      [error(429, 'RATE_LIMITED'), 'wait'],
      [error(401, 'UNAUTHENTICATED'), 'wait'],
      [error(403, 'UPLOAD_FAILED'), 'wait'],
      [error(409, 'IDEMPOTENCY_CONFLICT', { reason: 'in_progress' }), 'wait'],
      [error(409, 'IDEMPOTENCY_CONFLICT'), 'permanent'],
      [error(404, 'NOT_FOUND'), 'permanent'],
      [error(403, 'FORBIDDEN'), 'permanent'],
      [error(409, 'INVALID_STATE_TRANSITION'), 'permanent'],
      [error(422, 'DELIVERY_PHOTO_REQUIRED'), 'permanent'],
      [error(422, 'DELIVERY_PHOTO_INVALID'), 'permanent'],
      [error(422, 'DELIVERY_TIMESTAMP_IN_FUTURE'), 'permanent'],
      [error(422, 'FILE_INVALID'), 'permanent'],
      [error(422, 'VALIDATION_FAILED'), 'permanent'],
      [error(422, 'DELIVERY_TIMESTAMP_TOO_OLD'), 'expired'],
    ];
    for (const [input, expected] of rows) expect(classifySendError(input)).toBe(expected);
  });

  it('F5.2b-AC4 kalıcı hata: kayıt "gönderilemedi" + kod, fotoğraf ve konum silinir; kargocu siler', async () => {
    const q = setup({ delivered: [error(409, 'INVALID_STATE_TRANSITION')] });
    await q.queue.enqueue({ ...delivered(), photo: PHOTO });
    expect((await q.queue.flush(USER_A)).waiting).toBe(false);
    const [saved] = await q.queue.records(USER_A);
    expect(saved).toMatchObject({
      state: 'failed_permanent',
      errorCode: 'INVALID_STATE_TRANSITION',
    });
    expect(saved?.location).toBeUndefined();
    expect(saved?.photoPath).toBeUndefined();
    expect(q.photos.has(PHOTO.path)).toBe(false);
    // Bir daha gönderilmez.
    await q.queue.flush(USER_A);
    expect(q.calls.filter((c) => c.kind === 'delivered')).toHaveLength(1);
    if (saved !== undefined) await q.queue.discard(saved);
    expect(await q.queue.records(USER_A)).toEqual([]);
  });

  it('F5.2b-AC4 24 saati geçen kayıt gönderilmez, "süresi doldu" olur; sıradaki gönderilir', async () => {
    const q = setup();
    await q.queue.enqueue(delivered());
    q.advance(DELIVERY_QUEUE_MAX_AGE_HOURS * HOUR + 1000);
    await q.queue.enqueue({
      kind: 'failed',
      deliveryId: DELIVERY_2,
      orderNumber: 'S-1002',
      userId: USER_A,
      businessId: SELLER,
      reason: 'closed',
    });
    const result = await q.queue.flush(USER_A);
    expect(result.sentRecords).toEqual([{ kind: 'failed', deliveryId: DELIVERY_2 }]);
    expect(q.calls.map((c) => c.kind)).toEqual(['failed']);
    expect((await q.queue.records(USER_A))[0]).toMatchObject({ state: 'expired' });
    expect(DELIVERY_QUEUE_MAX_AGE_HOURS).toBe(24);
    expect(isExpired({ createdAt: T0.toISOString() }, new Date(T0.getTime() + 24 * HOUR))).toBe(
      false,
    );
  });

  it('F5.2b-AC4 ağ yokken sıra korunur; bekleme artar, 5 dk üst sınır', async () => {
    const q = setup({ failed: ['network'] });
    await q.queue.enqueue({
      kind: 'failed',
      deliveryId: DELIVERY_2,
      orderNumber: 'S-1002',
      userId: USER_A,
      businessId: SELLER,
      reason: 'other',
      note: '  Qapı bağlıdır  ',
    });
    q.advance(1000);
    await q.queue.enqueue(delivered());
    expect((await q.queue.flush(USER_A)).waiting).toBe(true);
    expect(q.calls.map((c) => c.kind)).toEqual(['failed']);
    expect(q.calls[0]?.body).toEqual({ reason: 'other', note: 'Qapı bağlıdır' });
    expect([1, 2, 3, 4, 5, 9].map(nextRetryDelay)).toEqual([
      ...DELIVERY_QUEUE_RETRY_DELAYS_MS,
      300_000,
    ]);
  });

  it("F5.2b-AC5 A'nın kaydı B'nin listesinde ve gönderiminde yok; çıkış hepsini ve fotoğrafları siler", async () => {
    const q = setup();
    await q.queue.enqueue({ ...delivered(), photo: PHOTO });
    expect(await q.queue.records(USER_B)).toEqual([]);
    expect((await q.queue.flush(USER_B)).sent).toBe(0);
    expect(q.calls).toEqual([]);
    await q.queue.clear();
    expect(q.files.size).toBe(0);
    expect(q.photos.size).toBe(0);
    expect(await q.queue.records(USER_A)).toEqual([]);
  });

  it('F5.2b-AC6 hata nesnesi ve kayıt yalnız kod taşır; kuyruk log yazmaz; konum/foto yolu hata metninde yok', async () => {
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'info'),
    ];
    const leaky = new DeliveryError(
      {
        code: 'DELIVERY_PHOTO_INVALID',
        message: `bad ${PHOTO.path} ${String(POINT.lat)} +994501234567`,
        details: { lat: POINT.lat, phone: '+994501234567' },
      },
      422,
    );
    expect(leaky.message).toBe('DELIVERY_PHOTO_INVALID');
    expect(JSON.stringify(leaky)).not.toMatch(/994|40\.40|photos/);
    const q = setup({ delivered: [leaky] });
    await q.queue.enqueue({ ...delivered(), photo: PHOTO });
    await q.queue.flush(USER_A);
    const saved = JSON.stringify(await q.queue.records(USER_A));
    expect(saved).not.toMatch(/994|40\.40|photos|bad/);
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });
});

describe('F5.2b kuyruk — Müfettiş #126 M1/M2', () => {
  function gate() {
    let open: () => void = () => undefined;
    const wait = new Promise<void>((resolve) => {
      open = resolve;
    });
    return {
      wait,
      open: () => {
        open();
      },
    };
  }

  it('F5.2b-AC1 (M1) aynı anda iki "Teslim ettim" enqueue → tek kayıt, tek istek', async () => {
    const q = setup();
    const results = await Promise.allSettled([
      q.queue.enqueue(delivered()),
      q.queue.enqueue(delivered()),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.status === 'rejected' && rejected.reason).toBeInstanceOf(
      DuplicateDeliveryError,
    );
    expect(q.files.size).toBe(1);
    await q.queue.flush(USER_A);
    expect(q.calls.filter((c) => c.kind === 'delivered')).toHaveLength(1);
  });

  it('F5.2b-AC1 (M1) aynı anda iki "Teslim edilemedi" → tek deneme kaydı; gönderildikten sonra yeni deneme açılabilir', async () => {
    const q = setup();
    const failed = {
      kind: 'failed' as const,
      deliveryId: DELIVERY,
      orderNumber: 'S-1001',
      userId: USER_A,
      businessId: SELLER,
      reason: 'closed' as const,
    };
    const results = await Promise.allSettled([q.queue.enqueue(failed), q.queue.enqueue(failed)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await q.queue.flush(USER_A);
    expect(q.calls.filter((c) => c.kind === 'failed')).toHaveLength(1);
    await q.queue.enqueue(failed);
    await q.queue.flush(USER_A);
    expect(q.calls.filter((c) => c.kind === 'failed')).toHaveLength(2);
  });

  it('F5.2b-AC5 (M2) gönderim sürerken çıkış: fotoğraf yüklemesi biter ama kayıt diske geri yazılmaz', async () => {
    const upload = gate();
    const mem = memoryStorage();
    const calls: string[] = [];
    const queue = new DeliveryQueue({
      storage: mem.storage,
      now: () => T0,
      newId: () => 'rec-1',
      transport: {
        async uploadPhoto() {
          calls.push('upload');
          await upload.wait;
          return FILE;
        },
        delivered: async () => {
          calls.push('delivered');
          return Promise.resolve();
        },
        failed: () => Promise.resolve(),
      },
    });
    await queue.enqueue({ ...delivered(), photo: PHOTO });
    const flushing = queue.flush(USER_A);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(['upload']);
    await queue.clear();
    expect(mem.files.size).toBe(0);
    upload.open();
    expect(await flushing).toEqual({ sent: 0, sentRecords: [], waiting: false });
    expect(mem.files.size).toBe(0);
    expect(mem.photos.size).toBe(0);
    expect(calls).toEqual(['upload']);
  });

  it('F5.2b-AC5 (M2) çıkış diske yazma sürerken gelirse yazılan kayıt geri silinir; ağ hatası da geri yazmaz', async () => {
    const mem = memoryStorage();
    const put = gate();
    let gated = false;
    const storage: QueueStorage = {
      ...mem.storage,
      async put(record) {
        // enqueue'dan sonraki ilk yazma (deneme sayısı) diske inmeden önce beklesin: çıkış araya girer.
        if (gated) {
          gated = false;
          await put.wait;
        }
        await mem.storage.put(record);
      },
    };
    const queue = new DeliveryQueue({
      storage,
      now: () => T0,
      newId: () => 'rec-1',
      transport: {
        uploadPhoto: () => Promise.resolve(FILE),
        delivered: () => Promise.reject(new TypeError('Network request failed')),
        failed: () => Promise.resolve(),
      },
    });
    await queue.enqueue(delivered());
    gated = true;
    const flushing = queue.flush(USER_A);
    await new Promise((r) => setTimeout(r, 0));
    const clearing = queue.clear();
    await new Promise((r) => setTimeout(r, 0));
    put.open();
    await clearing;
    await flushing;
    expect(mem.files.size).toBe(0);
    expect(await queue.records(USER_A)).toEqual([]);
  });

  it('F5.2b-AC5 (M2 not 4) süren gönderimden sonraki ek tur kullanıcı başına; çıkış ek turları iptal eder', async () => {
    const send = gate();
    const sentBy: string[] = [];
    let n = 0;
    const queue = new DeliveryQueue({
      storage: memoryStorage().storage,
      now: () => T0,
      newId: () => `rec-${String((n += 1))}`,
      transport: {
        uploadPhoto: () => Promise.resolve(FILE),
        async delivered(record) {
          await send.wait;
          sentBy.push(record.userId);
        },
        failed: () => Promise.resolve(),
      },
    });
    await queue.enqueue(delivered());
    await queue.enqueue(delivered({ userId: USER_B, deliveryId: DELIVERY_2 }));
    const first = queue.flush(USER_A);
    const forB = queue.flush(USER_B);
    expect(forB).not.toBe(queue.flush(USER_A));
    send.open();
    await Promise.all([first, forB]);
    expect(sentBy.sort()).toEqual([USER_A, USER_B].sort());
  });

  it('F5.2b-AC4 (not 1) cihazda fotoğraf dosyası yoksa kalıcı hata; sıradaki kayıtları tıkamaz', async () => {
    expect(classifySendError(new PhotoMissingError())).toBe('permanent');
    let n = 0;
    const mem = memoryStorage();
    const sent: string[] = [];
    const queue = new DeliveryQueue({
      storage: mem.storage,
      now: () => T0,
      newId: () => `rec-${String((n += 1))}`,
      transport: {
        uploadPhoto: () => Promise.reject(new PhotoMissingError()),
        async delivered(record) {
          sent.push(record.deliveryId);
          return Promise.resolve();
        },
        failed: () => Promise.resolve(),
      },
    });
    await queue.enqueue({ ...delivered(), photo: PHOTO });
    await queue.enqueue(delivered({ deliveryId: DELIVERY_2 }));
    const result = await queue.flush(USER_A);
    expect(result.waiting).toBe(false);
    expect(sent).toEqual([DELIVERY_2]);
    const [failed] = await queue.records(USER_A);
    expect(failed).toMatchObject({
      state: 'failed_permanent',
      errorCode: 'DELIVERY_PHOTO_INVALID',
    });
  });
});

describe('F5.2b istekler', () => {
  const BASE = 'http://localhost:3000';
  function client(respond: (request: Request) => Response) {
    const seen: { url: string; method: string; headers: Headers; body: string }[] = [];
    const fetch = vi.fn(async (request: Request) => {
      seen.push({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: await request.clone().text(),
      });
      return respond(request);
    });
    return { client: createApiClient({ baseUrl: BASE, fetch }), seen };
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('F5.2b-AC2 /failed ve /delivered Idempotency-Key ve işletme başlığıyla gider', async () => {
    const api = client(() => json(200, { id: DELIVERY }));
    await markFailed(api.client, SELLER, DELIVERY, 'dlv-0123456789abcdef', { reason: 'closed' });
    await markDelivered(api.client, SELLER, DELIVERY, 'dlv-fedcba9876543210', {
      deliveredAt: T0.toISOString(),
    });
    expect(new URL(api.seen[0]?.url ?? '').pathname).toBe(`/api/v1/deliveries/${DELIVERY}/failed`);
    expect(api.seen[0]?.headers.get('Idempotency-Key')).toBe('dlv-0123456789abcdef');
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(SELLER);
    expect(JSON.parse(api.seen[0]?.body ?? '{}')).toEqual({ reason: 'closed' });
    expect(api.seen[1]?.headers.get('Idempotency-Key')).toBe('dlv-fedcba9876543210');
  });

  it('F5.2b-AC3 fotoğraf akışı upload-url → PUT → complete; depo hatası UPLOAD_FAILED (bekle)', async () => {
    const api = client((request) =>
      new URL(request.url).pathname.endsWith('/upload-url')
        ? json(200, {
            fileId: FILE,
            uploadUrl: 'https://storage.test/put',
            method: 'PUT',
            headers: { 'Content-Type': 'image/jpeg' },
            expiresAt: T0.toISOString(),
          })
        : json(200, { fileId: FILE, status: 'ready', contentType: 'image/jpeg', sizeBytes: 1 }),
    );
    const put = vi.fn(async () => Promise.resolve({ status: 200 }));
    expect(await uploadDeliveryPhoto(api.client, SELLER, PHOTO, put)).toBe(FILE);
    expect(JSON.parse(api.seen[0]?.body ?? '{}')).toEqual({
      purpose: 'delivery_photo',
      contentType: 'image/jpeg',
      sizeBytes: PHOTO.sizeBytes,
    });
    expect(put).toHaveBeenCalledWith(
      'https://storage.test/put',
      { 'Content-Type': 'image/jpeg' },
      PHOTO.path,
    );
    expect(new URL(api.seen[1]?.url ?? '').pathname).toBe(`/api/v1/files/${FILE}/complete`);

    const failing = vi.fn(async () => Promise.resolve({ status: 403 }));
    const caught = await uploadDeliveryPhoto(api.client, SELLER, PHOTO, failing).catch(
      (e: unknown) => e,
    );
    expect(caught).toBeInstanceOf(DeliveryError);
    expect(classifySendError(caught)).toBe('wait');
  });
});

describe('F5.7b kapıda nakit kuyrukta', () => {
  const CASH = { amount: '45.1', currency: 'AZN' };

  it('US-051-AC2 kapıda nakit gövdeyle saklanır; ağ hatasında yeniden denemede aynı anahtar ve aynı tutar gider (tek ödeme)', async () => {
    const q = setup({ delivered: ['network', 'ok'] });
    const record = await q.queue.enqueue({ ...delivered(), cashCollected: CASH });
    expect([...q.files.values()][0]?.cashCollected).toEqual(CASH);
    expect((await q.queue.flush(USER_A)).waiting).toBe(true);
    q.advance(DELIVERY_QUEUE_RETRY_DELAYS_MS[0]);
    expect((await q.queue.flush(USER_A)).sent).toBe(1);
    const sends = q.calls.filter((call) => call.kind === 'delivered');
    expect(sends).toHaveLength(2);
    expect(sends.map((call) => call.key)).toEqual([record.idempotencyKey, record.idempotencyKey]);
    for (const call of sends) {
      expect(call.body).toEqual({ deliveredAt: T0.toISOString(), ...POINT, cashCollected: CASH });
    }
    // Çift dokunuş ikinci kayıt açmaz.
    expect(q.files.size).toBe(0);
  });

  it('US-051-AC2 nakit yoksa gövdede alan yok; çift dokunuş tek kayıt', async () => {
    const q = setup({ delivered: ['network'] });
    await q.queue.enqueue({ ...delivered(), cashCollected: CASH });
    await expect(q.queue.enqueue({ ...delivered(), cashCollected: CASH })).rejects.toBeInstanceOf(
      DuplicateDeliveryError,
    );
    expect(q.files.size).toBe(1);
    const plain = await q.queue.enqueue(delivered({ deliveryId: DELIVERY_2 }));
    expect(plain).not.toHaveProperty('cashCollected');
    expect(deliveredBodyOf(plain, undefined)).not.toHaveProperty('cashCollected');
  });

  it('US-051-AC2 422 VALIDATION_FAILED (nakit) kalıcı hata: kod saklanır, tutar kayıttan silinir', async () => {
    const q = setup({
      delivered: [
        error(422, 'VALIDATION_FAILED', { fields: { 'cashCollected.currency': 'mismatch' } }),
      ],
    });
    await q.queue.enqueue({ ...delivered(), cashCollected: CASH });
    await q.queue.flush(USER_A);
    const [settled] = [...q.files.values()];
    expect(settled?.state).toBe('failed_permanent');
    expect(settled?.errorCode).toBe('VALIDATION_FAILED');
    expect(settled).not.toHaveProperty('cashCollected');
  });
});
