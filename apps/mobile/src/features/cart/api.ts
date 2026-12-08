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

// F4.2b: gönderim ve şube onayı (openapi `POST /api/v1/cart/submit`, `/approve`, `/return`).
export type SubmitResult = components['schemas']['SubmitResult'];

export type SubmitOutcome =
  { readonly kind: 'sent'; readonly result: SubmitResult } | { readonly kind: 'pending' };

/** US-041 AC1, AC4: `200` siparişler oluştu, `202` sepet onay bekliyor. */
export async function submitCart(
  client: ApiClient,
  businessId: string,
  branchId: string,
  idempotencyKey: string,
): Promise<SubmitOutcome> {
  const { data, error, response } = await client.POST('/api/v1/cart/submit', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey } },
    body: { branchId },
  });
  if (data === undefined) throw new CartError(error, response.status);
  return response.status === 202 || !('orders' in data)
    ? { kind: 'pending' }
    : { kind: 'sent', result: data };
}

/** US-041 AC2: şube admini onaylar ve gönderir. */
export async function approveCart(
  client: ApiClient,
  businessId: string,
  branchId: string,
  idempotencyKey: string,
): Promise<SubmitResult> {
  const { data, error, response } = await client.POST('/api/v1/cart/approve', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey } },
    body: { branchId },
  });
  if (data === undefined) throw new CartError(error, response.status);
  return data;
}

/** US-041 AC3: şube admini notla geri gönderir; yanıt güncel sepettir. */
export async function returnCart(
  client: ApiClient,
  businessId: string,
  branchId: string,
  note: string,
): Promise<Cart> {
  const { data, error, response } = await client.POST('/api/v1/cart/return', {
    params: { header: header(businessId) },
    body: { branchId, note: note.trim() },
  });
  if (data === undefined) throw new CartError(error, response.status);
  return data;
}
