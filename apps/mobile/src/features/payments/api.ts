// Tahsilat ve kargocu nakdi — mobil (F5.7b; openapi `GET /api/v1/courier-cash/mine`,
// `GET/POST /api/v1/payments`; web `features/payments/api.ts` karşılığı). Saf: istemci parametreyle
// gelir (test edilebilir, expo yok). Tutarlar sunucunun `Decimal` metnidir, `number`'a çevrilmez.
// Not (`note`) hata nesnesine ve loga girmez: hatada yalnız API kodu ve alan adı.
import type { ApiClient, components } from '@b2b/api-client';
import type { CourierCashStatus, PaymentCreateInput } from '@b2b/shared';

export type Payment = components['schemas']['Payment'];
export type PaymentList = components['schemas']['PaymentList'];
export type CourierCashList = components['schemas']['CourierCashList'];

export const PAYMENTS_PAGE = 50;

/** API hata gövdesinden yalnız `code`, HTTP durumu ve alan adları (değerler taşınmaz). */
export class PaymentError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fields: readonly string[];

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
    const fields =
      typeof details.fields === 'object' && details.fields !== null ? details.fields : {};
    this.fields = Object.keys(fields);
  }
}

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

/** "Üzerimdeki nakit" (yalnız çağıranın kayıtları; toplam para birimi başına). */
export async function fetchMyCash(
  client: ApiClient,
  businessId: string,
  status: CourierCashStatus,
  cursor: string | undefined,
): Promise<CourierCashList> {
  const { data, error, response } = await client.GET('/api/v1/courier-cash/mine', {
    params: {
      header: header(businessId),
      query: { status, limit: PAYMENTS_PAGE, ...(cursor === undefined ? {} : { cursor }) },
    },
  });
  if (data === undefined) throw new PaymentError(error, response.status);
  return data;
}

/** "Girdiğim tahsilatlar": temsilci kapsamında sunucu yalnız kendi müşterilerini döndürür. */
export async function fetchPayments(
  client: ApiClient,
  businessId: string,
  cursor: string | undefined,
): Promise<PaymentList> {
  const { data, error, response } = await client.GET('/api/v1/payments', {
    params: {
      header: header(businessId),
      query: { limit: PAYMENTS_PAGE, ...(cursor === undefined ? {} : { cursor }) },
    },
  });
  if (data === undefined) throw new PaymentError(error, response.status);
  return data;
}

/** US-051 AC4: tahsilat girişi. Anahtar ekran başına bir kez (çift dokunuş tek kayıt). */
export async function postPayment(
  client: ApiClient,
  businessId: string,
  body: PaymentCreateInput,
  idempotencyKey: string,
): Promise<Payment> {
  const { note, ...rest } = body;
  const { data, error, response } = await client.POST('/api/v1/payments', {
    params: { header: { ...header(businessId), 'Idempotency-Key': idempotencyKey } },
    body: { ...rest, ...(note === undefined ? {} : { note }) },
  });
  if (data === undefined) throw new PaymentError(error, response.status);
  return data;
}
