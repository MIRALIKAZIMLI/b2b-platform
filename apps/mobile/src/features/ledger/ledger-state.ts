// "Borcum" ekran kararları — mobil (F5.6c). Saf fonksiyonlar (Node'da sınanır); RN bileşenleri
// yalnız sonucu çizer. Tutar hesabı `@b2b/shared` `ledger-view.ts`'ten (tek kaynak, `decimal.js`);
// burada yalnız ekran durumu, para birimi seçimi, devir ve sipariş bağlantısı.
import type { components } from '@b2b/api-client';
import { canViewLedger } from '@b2b/shared';
import type { LedgerBalance, LedgerEntryPage, LedgerEntryRow } from './api';
import { LedgerError } from './api';

type Me = components['schemas']['Me'];

/**
 * F5.6c-AC1: ekran yalnız perakendeci alanında ve `ledger.view` izniyle. Toptancı carisi mobilde yok
 * (F5.7b'ye kadar web); çift yetenekli işletmede API satıcı bakışı döndürdüğü için (#128 notu)
 * mobil yalnız `buyer` yeteneğine bakar.
 */
export function ledgerAllowed(me: Pick<Me, 'activeBusiness'> | undefined): boolean {
  const business = me?.activeBusiness;
  if (business === undefined) return false;
  return business.capability === 'buyer' && canViewLedger(business.permissions ?? []);
}

export type LedgerListState = 'no_access' | 'error' | 'loading' | 'empty' | 'ready';

export function ledgerListState(input: {
  readonly meLoaded: boolean;
  readonly allowed: boolean;
  readonly loaded: boolean;
  readonly error: unknown;
  readonly rows: number;
}): LedgerListState {
  if (!input.meLoaded) return 'loading';
  if (!input.allowed) return 'no_access';
  if (input.error !== null && input.error !== undefined) return 'error';
  if (!input.loaded) return 'loading';
  return input.rows === 0 ? 'empty' : 'ready';
}

export type LedgerDetailState = 'no_access' | 'not_found' | 'error' | 'loading' | 'ready';

export function ledgerDetailState(input: {
  readonly meLoaded: boolean;
  readonly allowed: boolean;
  readonly balanceError: unknown;
  readonly entriesError: unknown;
  readonly entriesLoaded: boolean;
}): LedgerDetailState {
  if (!input.meLoaded) return 'loading';
  if (!input.allowed) return 'no_access';
  if (ledgerErrorCode(input.entriesError) === 'NOT_FOUND') return 'not_found';
  const failed = [input.balanceError, input.entriesError].some(
    (error) => error !== null && error !== undefined,
  );
  if (failed) return 'error';
  return input.entriesLoaded ? 'ready' : 'loading';
}

/** Hata çeviri anahtarı için kod (`errors.<kod>`); bilinmeyen hata `INTERNAL_ERROR`. */
export function ledgerErrorCode(error: unknown): string | undefined {
  if (error === null || error === undefined) return undefined;
  return error instanceof LedgerError ? error.code : 'INTERNAL_ERROR';
}

/**
 * Para birimleri (bakiye satırlarından, gelen sırayla) ve seçili olan. Hareketi olmayan çiftte AZN;
 * seçim artık listede değilse ilk para birimi (web F5.6b ile aynı kural).
 */
export function ledgerCurrencies(
  lines: readonly LedgerBalance[],
  picked: string | null,
): { readonly currencies: readonly string[]; readonly currency: string } {
  const currencies = lines.length === 0 ? ['AZN'] : lines.map((line) => line.currency);
  const currency =
    picked !== null && currencies.includes(picked) ? picked : (currencies[0] ?? 'AZN');
  return { currencies, currency };
}

/** Devir satırı: aralık başı varsa ilk sayfanın `openingCarry`'si (yoksa `0.00`); aralıksız `null`. */
export function ledgerCarry(
  first: LedgerEntryPage | undefined,
  currency: string,
  from: string,
): string | null {
  if (from === '') return null;
  return first?.openingCarry.find((item) => item.currency === currency)?.amount ?? '0.00';
}

/** F5.6c-AC4: siparişe bağlı satır sipariş detayına gider; siparişsiz satır dokunulmaz. */
export interface LedgerOrderHref {
  readonly pathname: '/orders/[id]';
  readonly params: { readonly id: string };
}

export function ledgerEntryHref(row: Pick<LedgerEntryRow, 'orderId'>): LedgerOrderHref | undefined {
  return row.orderId === null
    ? undefined
    : { pathname: '/orders/[id]', params: { id: row.orderId } };
}

/** Sayfalı hareketler tek listede (sunucu sırası korunur). */
export function ledgerRows(pages: readonly LedgerEntryPage[] | undefined): LedgerEntryRow[] {
  return (pages ?? []).flatMap((page) => page.items);
}
