// Kargocu teslimatları — mobil (F5.1c; openapi `GET /api/v1/deliveries/mine`,
// `POST /api/v1/deliveries/{id}/depart`). Saf: istemci parametreyle gelir (test edilebilir).
// 🔒 Yanıtta telefon ve adres var: hata nesnesine, log'a ve mesaja yalnız `code` ve HTTP durumu girer.
import type { ApiClient } from '@b2b/api-client';
import type { CourierDeliveryListView, DeliveryView } from '@b2b/shared';

export const DELIVERY_PAGE = 20;

/** API hata gövdesinden yalnız `code` ve HTTP durumu (gövdenin geri kalanı saklanmaz). */
export class DeliveryError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(body: unknown, status: number) {
    const record =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const code = typeof record.code === 'string' ? record.code : 'INTERNAL_ERROR';
    super(code);
    this.code = code;
    this.status = status;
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
