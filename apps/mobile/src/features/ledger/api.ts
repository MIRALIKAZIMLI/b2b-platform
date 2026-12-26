// Perakendeci "Borcum" — mobil (F5.6c; openapi `GET /api/v1/ledger/balances`,
// `GET /api/v1/ledger/entries`; web F5.6b `api.ts` karşılığı). Yalnız okuma: bu modülde yazma isteği
// yok (F5.6c-AC2). Saf: istemci parametreyle gelir (test edilebilir, expo yok). Tutarlar sunucunun
// `Decimal` metnidir, `number`'a çevrilmez.
import type { ApiClient, components, paths } from '@b2b/api-client';
import { ledgerCursorBefore } from '@b2b/shared';

export type LedgerBalance = components['schemas']['Balance'];
export type LedgerBalancePage =
  paths['/api/v1/ledger/balances']['get']['responses']['200']['content']['application/json'];
export type LedgerEntryRow = components['schemas']['LedgerEntryRow'];
export type LedgerEntryPage = components['schemas']['LedgerEntryPage'];

/** API hata gövdesinden yalnız `code` ve HTTP durumu (gövdedeki başka metin taşınmaz). */
export class LedgerError extends Error {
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

export const LEDGER_BALANCE_PAGE = 50;
export const LEDGER_ENTRY_PAGE = 50;

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

/** Bakiye listesi (karşı taraf kimliği sırası); sonraki sayfa yalnız `nextCursor` ile. */
export async function fetchLedgerBalances(
  client: ApiClient,
  businessId: string,
  cursor: string | undefined,
): Promise<LedgerBalancePage> {
  const { data, error, response } = await client.GET('/api/v1/ledger/balances', {
    params: {
      header: header(businessId),
      query: { limit: LEDGER_BALANCE_PAGE, ...(cursor === undefined ? {} : { cursor }) },
    },
  });
  if (data === undefined) throw new LedgerError(error, response.status);
  return data;
}

/**
 * Tek toptancının bakiye satırları (para birimi başına; ad ve bağlantı durumu buradan). Web ile aynı
 * yol: kimliğin bir öncesi imleç + `limit=1`. Hareketi olmayan çiftte boş dizi.
 */
export async function fetchCounterpartyBalance(
  client: ApiClient,
  businessId: string,
  counterpartyId: string,
): Promise<LedgerBalance[]> {
  const cursor = ledgerCursorBefore(counterpartyId);
  const { data, error, response } = await client.GET('/api/v1/ledger/balances', {
    params: {
      header: header(businessId),
      query: { limit: 1, ...(cursor === undefined ? {} : { cursor }) },
    },
  });
  if (data === undefined) throw new LedgerError(error, response.status);
  return data.items.filter((item) => item.counterpartyId === counterpartyId);
}

export interface LedgerEntryFilters {
  readonly counterpartyId: string;
  readonly currency: string;
  readonly from: string;
  readonly to: string;
}

/** US-050 AC2: devir (`openingCarry`) + yürüyen bakiyeli hareketler; "daha eski" imleçle. */
export async function fetchLedgerEntries(
  client: ApiClient,
  businessId: string,
  filters: LedgerEntryFilters,
  cursor: string | undefined,
): Promise<LedgerEntryPage> {
  const { data, error, response } = await client.GET('/api/v1/ledger/entries', {
    params: {
      header: header(businessId),
      query: {
        counterpartyId: filters.counterpartyId,
        currency: filters.currency,
        limit: LEDGER_ENTRY_PAGE,
        ...(filters.from === '' ? {} : { from: filters.from }),
        ...(filters.to === '' ? {} : { to: filters.to }),
        ...(cursor === undefined ? {} : { cursor }),
      },
    },
  });
  if (data === undefined) throw new LedgerError(error, response.status);
  return data;
}
