// Şube sepeti istekleri — mobil (F4.1c; openapi F4.1a `GET /api/v1/cart`, `PUT /api/v1/cart/items`).
// Saf: istemci parametreyle gelir (test edilebilir, expo yok). Yalnız `packages/api-client`.
// Sepete fiyat yazılmaz; tutarlar, KDV ve uyarılar sunucudan gelir (istemci para hesaplamaz).
import type { ApiClient, components } from '@b2b/api-client';

export type Cart = components['schemas']['Cart'];
export type CartGroup = Cart['groups'][number];
export type CartLine = components['schemas']['CartLine'];

/** API hata gövdesinden `code` ve HTTP durumu; ekran `errors.<code>` veya erişim yok durumu gösterir. */
export class CartError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(body: unknown, status: number) {
    const code =
      typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
        ? body.code
        : 'INTERNAL_ERROR';
    super(code);
    this.code = code;
    this.status = status;
  }
}

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

export async function fetchCart(
  client: ApiClient,
  businessId: string,
  branchId: string,
): Promise<Cart> {
  const { data, error, response } = await client.GET('/api/v1/cart', {
    params: { header: header(businessId), query: { branchId } },
  });
  if (data === undefined) throw new CartError(error, response.status);
  return data;
}

export interface SetCartItemInput {
  readonly packagingId: string;
  /** Satış biriminde miktar metni; `0` satırı siler. */
  readonly qty: string;
}

/** Kalem ekle / miktar değiştir / sil (US-040 AC1, AC3). Yanıt sepetin tamamıdır. */
export async function putCartItem(
  client: ApiClient,
  businessId: string,
  branchId: string,
  input: SetCartItemInput,
): Promise<Cart> {
  const { data, error, response } = await client.PUT('/api/v1/cart/items', {
    params: { header: header(businessId) },
    body: { branchId, packagingId: input.packagingId, qty: input.qty },
  });
  if (data === undefined) throw new CartError(error, response.status);
  return data;
}
