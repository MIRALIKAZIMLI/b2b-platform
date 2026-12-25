// Kargocu teslimatları — mobil (F5.1c; openapi `GET /api/v1/deliveries/mine`,
// `POST /api/v1/deliveries/{id}/depart`). Saf: istemci parametreyle gelir (test edilebilir).
// 🔒 Yanıtta telefon ve adres var: hata nesnesine, log'a ve mesaja yalnız `code` ve HTTP durumu girer.
import type { ApiClient } from '@b2b/api-client';
import type {
  CourierDeliveryListView,
  DeliveredRequestBody,
  DeliveryView,
  FailedRequestBody,
} from '@b2b/shared';

export const DELIVERY_PAGE = 20;

/**
 * API hata gövdesinden yalnız `code`, HTTP durumu ve (F5.2b) idempotens "hâlâ işleniyor" işareti;
 * gövdenin geri kalanı saklanmaz.
 */
export class DeliveryError extends Error {
  readonly code: string;
  readonly status: number;
  /** `409 IDEMPOTENCY_CONFLICT` + `details.reason = in_progress`: aynı istek sunucuda sürüyor. */
  readonly inProgress: boolean;

  constructor(body: unknown, status: number) {
    const record =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const code = typeof record.code === 'string' ? record.code : 'INTERNAL_ERROR';
    super(code);
    this.code = code;
    this.status = status;
    const details =
      typeof record.details === 'object' && record.details !== null
        ? (record.details as Record<string, unknown>)
        : {};
    this.inProgress = code === 'IDEMPOTENCY_CONFLICT' && details.reason === 'in_progress';
  }
}

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

/** Kargocunun açık teslimatları (`assigned` + `in_transit`); sonraki sayfa yalnız `nextCursor` ile. */
export async function fetchMyDeliveries(
  client: ApiClient,
  businessId: string,
  cursor: string | undefined,
): Promise<CourierDeliveryListView> {
  const { data, error, response } = await client.GET('/api/v1/deliveries/mine', {
    params: {
      header: header(businessId),
      query: { limit: DELIVERY_PAGE, ...(cursor === undefined ? {} : { cursor }) },
    },
  });
  if (data === undefined) throw new DeliveryError(error, response.status);
  return data;
}

/** US-046 AC2: "Yola çıktım". İstemci yalnız kimliği gönderir; durum ve stok sunucuda. */
export async function departDelivery(
  client: ApiClient,
  businessId: string,
  id: string,
): Promise<DeliveryView> {
  const { data, error, response } = await client.POST('/api/v1/deliveries/{id}/depart', {
    params: { header: header(businessId), path: { id } },
  });
  if (data === undefined) throw new DeliveryError(error, response.status);
  return data;
}

/** US-047 AC1–AC3: "Teslim ettim". Anahtar kuyruk kaydında bir kez üretilir (F5.2b-AC1). */
export async function markDelivered(
  client: ApiClient,
  businessId: string,
  id: string,
  idempotencyKey: string,
  body: DeliveredRequestBody,
): Promise<DeliveryView> {
  const { data, error, response } = await client.POST('/api/v1/deliveries/{id}/delivered', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey }, path: { id } },
    body,
  });
  if (data === undefined) throw new DeliveryError(error, response.status);
  return data;
}

/** US-047 AC4: "Teslim edilemedi"; aynı anahtar tek deneme kaydı (F5.2b-AC2). */
export async function markFailed(
  client: ApiClient,
  businessId: string,
  id: string,
  idempotencyKey: string,
  body: FailedRequestBody,
): Promise<DeliveryView> {
  const { data, error, response } = await client.POST('/api/v1/deliveries/{id}/failed', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey }, path: { id } },
    body,
  });
  if (data === undefined) throw new DeliveryError(error, response.status);
  return data;
}

export const DELIVERY_PHOTO_CONTENT_TYPE = 'image/jpeg';

/** Nesne deposuna yükleme (uygulamada `expo/fetch` + dosya; testte sahte). */
export type PutPhoto = (
  url: string,
  headers: Record<string, string>,
  path: string,
) => Promise<{ readonly status: number }>;

/**
 * F1.10 akışı: `upload-url` → PUT → `complete`. Dönen `fileId` kayda yazılır; tamamlanmış dosya
 * yeniden yüklenmez (F5.2b-AC3). Depo yanıtı 2xx değilse `DeliveryError` (`UPLOAD_FAILED`).
 */
export async function uploadDeliveryPhoto(
  client: ApiClient,
  businessId: string,
  photo: { readonly path: string; readonly sizeBytes: number },
  put: PutPhoto,
  /** F5.3b: itiraz fotoğrafı aynı akışı `dispute_photo` amacıyla kullanır. */
  purpose: 'delivery_photo' | 'dispute_photo' = 'delivery_photo',
): Promise<string> {
  const signed = await client.POST('/api/v1/files/upload-url', {
    params: { header: header(businessId) },
    body: {
      purpose,
      contentType: DELIVERY_PHOTO_CONTENT_TYPE,
      sizeBytes: photo.sizeBytes,
    },
  });
  if (signed.data === undefined) throw new DeliveryError(signed.error, signed.response.status);
  const uploaded = await put(signed.data.uploadUrl, signed.data.headers, photo.path);
  if (uploaded.status < 200 || uploaded.status >= 300) {
    throw new DeliveryError({ code: 'UPLOAD_FAILED' }, uploaded.status);
  }
  const done = await client.POST('/api/v1/files/{id}/complete', {
    params: { header: header(businessId), path: { id: signed.data.fileId } },
  });
  if (done.data === undefined) throw new DeliveryError(done.error, done.response.status);
  return done.data.fileId;
}
