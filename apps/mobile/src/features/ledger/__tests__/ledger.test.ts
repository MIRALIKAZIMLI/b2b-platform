// F5.6c mobil "Borcum" (US-050 AC2, AC3; web F5.6b ile aynı kurallar). RN bileşenleri Node'da
// çalışmaz: istekler, ekran durumu, para birimi seçimi, devir ve sipariş bağlantısı saf modüllerde
// sınanır; tutar hesabı `@b2b/shared` `ledger-view.ts`'ten (tekrar kullanım). Ekran Expo Go'da denenir.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApiClient } from '@b2b/api-client';
import { groupLedgerBalances, ledgerCell, ledgerTotalsByCurrency } from '@b2b/shared';
import { describe, expect, it, vi } from 'vitest';
import { mobileHref, mobileMenu } from '../../shell/shell-state';
import {
  fetchCounterpartyBalance,
  fetchLedgerBalances,
  fetchLedgerEntries,
  type LedgerBalance,
  LedgerError,
  type LedgerEntryPage,
  type LedgerEntryRow,
} from '../api';
import {
  ledgerAllowed,
  ledgerCarry,
  ledgerCurrencies,
  ledgerDetailState,
  ledgerEntryHref,
  ledgerErrorCode,
  ledgerListState,
  ledgerRows,
} from '../ledger-state';

const BASE = 'http://mobile.test';
const BUYER = '0190a3b4-0000-7000-8000-0000000000b1';
const SELLER_A = '0190a3b4-0000-7000-8000-0000000000a1';
const SELLER_B = '0190a3b4-0000-7000-8000-0000000000a2';
const ORDER = '0190a3b4-0000-7000-8000-0000000000c1';

const perms = (...codes: string[]) => codes.map((code) => ({ code, scope: 'all' as const }));
const me = (capability: 'seller' | 'buyer', ...codes: string[]) => ({
  activeBusiness: { id: BUYER, capability, permissions: perms(...codes) },
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function clientWith(respond: () => Response) {
  const seen: Request[] = [];
  const fetch = vi.fn(async (request: Request) => {
    seen.push(request.clone());
    return Promise.resolve(respond());
  });
  return { client: createApiClient({ baseUrl: BASE, fetch }), seen };
}

const balance = (
  counterpartyId: string,
  currency: string,
  amounts: { balance: string; overdue?: string; due?: string },
  connectionStatus: 'active' | 'cancelled' = 'active',
): LedgerBalance => ({
  counterpartyId,
  counterpartyName: counterpartyId === SELLER_A ? 'Alfa Topdan' : 'Beta Ticarət',
  currency,
  balance: amounts.balance,
  overdue: amounts.overdue ?? '0.00',
  dueNext7Days: amounts.due ?? '0.00',
  connectionStatus,
});

const entry = (id: string, orderId: string | null, debit: string, credit: string): LedgerEntryRow =>
  ({
    id,
    type: orderId === null ? 'adjustment' : 'order_delivered',
    orderId,
    currency: 'AZN',
    debit,
    credit,
    runningBalance: '10.00',
    note: null,
    dueDate: null,
    postedAt: '2026-12-20T08:00:00Z',
  }) as unknown as LedgerEntryRow;

describe('F5.6c mobil Borcum', () => {
  it('F5.6c-AC1 "Borcum" menüde yalnız ledger.view ile; /ledger ekranına gider, izin yoksa no_access', () => {
    const withView = mobileMenu(me('buyer', 'ledger.view'), 'buyer').find(
      (item) => item.key === 'my_debt',
    );
    expect(withView === undefined ? undefined : mobileHref('buyer', withView)).toBe('/ledger');
    expect(
      mobileMenu(me('buyer', 'orders.view'), 'buyer').some((item) => item.key === 'my_debt'),
    ).toBe(false);
    // Toptancı carisi mobilde yok: menüde görünse de bağlantısız (web F5.6b).
    const sellerLedger = mobileMenu(me('seller', 'ledger.view'), 'seller').find(
      (item) => item.key === 'ledger',
    );
    expect(sellerLedger === undefined ? 'x' : mobileHref('seller', sellerLedger)).toBeUndefined();

    expect(ledgerAllowed(me('buyer', 'ledger.view'))).toBe(true);
    expect(ledgerAllowed(me('buyer', 'orders.view'))).toBe(false);
    expect(ledgerAllowed(me('seller', 'ledger.view'))).toBe(false);
    expect(ledgerAllowed(undefined)).toBe(false);
    const base = { meLoaded: true, loaded: false, error: null, rows: 0 };
    expect(ledgerListState({ ...base, allowed: false })).toBe('no_access');
    expect(ledgerListState({ ...base, meLoaded: false, allowed: false })).toBe('loading');
    expect(
      ledgerDetailState({
        meLoaded: true,
        allowed: false,
        balanceError: null,
        entriesError: null,
        entriesLoaded: false,
      }),
    ).toBe('no_access');
  });

  it('US-050-AC3 liste isteği: X-Business-Id, sayfa boyu, imleç; toptancı başına kart, iptal edilmiş bağlantı dahil', async () => {
    const page = {
      items: [
        balance(SELLER_A, 'AZN', { balance: '120.50', overdue: '20.00', due: '100.50' }),
        balance(SELLER_A, 'USD', { balance: '5.00' }),
        balance(SELLER_B, 'AZN', { balance: '-3.00' }, 'cancelled'),
      ],
      nextCursor: SELLER_B,
    };
    const api = clientWith(() => json(200, page));
    const first = await fetchLedgerBalances(api.client, BUYER, undefined);
    await fetchLedgerBalances(api.client, BUYER, SELLER_B);
    const [one, two] = api.seen.map((request) => new URL(request.url));
    expect(one?.pathname).toBe('/api/v1/ledger/balances');
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(BUYER);
    expect(one?.searchParams.get('limit')).toBe('50');
    expect(one?.searchParams.has('cursor')).toBe(false);
    expect(two?.searchParams.get('cursor')).toBe(SELLER_B);

    const groups = groupLedgerBalances(first.items);
    expect(groups.map((group) => [group.counterpartyId, group.connectionStatus])).toEqual([
      [SELLER_A, 'active'],
      [SELLER_B, 'cancelled'],
    ]);
    expect(groups[0]?.lines.map((line) => line.currency)).toEqual(['AZN', 'USD']);
    const ready = { meLoaded: true, allowed: true, loaded: true, error: null };
    expect(ledgerListState({ ...ready, rows: groups.length })).toBe('ready');
    expect(ledgerListState({ ...ready, rows: 0 })).toBe('empty');
    expect(ledgerListState({ ...ready, loaded: false, rows: 0 })).toBe('loading');
  });

  it('US-050-AC3 hata: API kodu çeviri anahtarına; bilinmeyen hata INTERNAL_ERROR', async () => {
    const api = clientWith(() => json(403, { code: 'FORBIDDEN', message: 'x' }));
    const failure = await fetchLedgerBalances(api.client, BUYER, undefined).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(LedgerError);
    expect(ledgerErrorCode(failure)).toBe('FORBIDDEN');
    expect(ledgerErrorCode(new Error('ağ'))).toBe('INTERNAL_ERROR');
    expect(ledgerErrorCode(null)).toBeUndefined();
    expect(
      ledgerListState({ meLoaded: true, allowed: true, loaded: false, error: failure, rows: 0 }),
    ).toBe('error');
  });

  it('US-050-AC2 detay: tek toptancının bakiyesi (imleç = kimliğin bir öncesi, limit 1) ve para birimi seçimi', async () => {
    const api = clientWith(() =>
      json(200, {
        items: [
          balance(SELLER_A, 'AZN', { balance: '1.00' }),
          balance(SELLER_A, 'USD', { balance: '2.00' }),
        ],
        nextCursor: null,
      }),
    );
    const lines = await fetchCounterpartyBalance(api.client, BUYER, SELLER_A);
    const url = new URL(api.seen[0]?.url ?? '');
    expect(url.searchParams.get('limit')).toBe('1');
    expect(url.searchParams.get('cursor')).toBe('0190a3b4-0000-7000-8000-0000000000a0');
    expect(lines).toHaveLength(2);

    const other = clientWith(() =>
      json(200, { items: [balance(SELLER_B, 'AZN', { balance: '1.00' })], nextCursor: null }),
    );
    expect(await fetchCounterpartyBalance(other.client, BUYER, SELLER_A)).toEqual([]);

    expect(ledgerCurrencies(lines, null)).toEqual({ currencies: ['AZN', 'USD'], currency: 'AZN' });
    expect(ledgerCurrencies(lines, 'USD').currency).toBe('USD');
    expect(ledgerCurrencies(lines, 'EUR').currency).toBe('AZN');
    expect(ledgerCurrencies([], null)).toEqual({ currencies: ['AZN'], currency: 'AZN' });
  });

  it('US-050-AC2 hareket isteği: para birimi, son 90 gün, imleç; devir, borç/alacak hücresi, yürüyen bakiye', async () => {
    const page: LedgerEntryPage = {
      counterpartyId: SELLER_A,
      openingCarry: [
        { currency: 'USD', amount: '7.00' },
        { currency: 'AZN', amount: '42.10' },
      ],
      items: [entry('e1', ORDER, '12.00', '0.00'), entry('e2', null, '0.00', '2.00')],
      nextCursor: 'e2',
    };
    const api = clientWith(() => json(200, page));
    const filters = {
      counterpartyId: SELLER_A,
      currency: 'AZN',
      from: '2026-09-27',
      to: '2026-12-26',
    };
    const result = await fetchLedgerEntries(api.client, BUYER, filters, undefined);
    await fetchLedgerEntries(api.client, BUYER, { ...filters, from: '', to: '' }, 'e2');
    const [one, two] = api.seen.map((request) => new URL(request.url));
    expect(one?.pathname).toBe('/api/v1/ledger/entries');
    expect(Object.fromEntries(one?.searchParams ?? [])).toEqual({
      counterpartyId: SELLER_A,
      currency: 'AZN',
      limit: '50',
      from: '2026-09-27',
      to: '2026-12-26',
    });
    expect(two?.searchParams.has('from')).toBe(false);
    expect(two?.searchParams.get('cursor')).toBe('e2');

    expect(ledgerCarry(result, 'AZN', '2026-09-27')).toBe('42.10');
    expect(ledgerCarry(result, 'EUR', '2026-09-27')).toBe('0.00');
    expect(ledgerCarry(result, 'AZN', '')).toBeNull();
    const rows = ledgerRows([result, { ...result, items: [entry('e3', null, '1.00', '0.00')] }]);
    expect(rows.map((row) => row.id)).toEqual(['e1', 'e2', 'e3']);
    expect([ledgerCell(rows[0]?.debit ?? ''), ledgerCell(rows[0]?.credit ?? '')]).toEqual([
      '12.00',
      null,
    ]);
    expect(
      ledgerDetailState({
        meLoaded: true,
        allowed: true,
        balanceError: null,
        entriesError: null,
        entriesLoaded: true,
      }),
    ).toBe('ready');
    expect(
      ledgerDetailState({
        meLoaded: true,
        allowed: true,
        balanceError: null,
        entriesError: new LedgerError({ code: 'NOT_FOUND' }, 404),
        entriesLoaded: false,
      }),
    ).toBe('not_found');
  });

  it('F5.6c-AC2 ekran salt okunur: Borcum modülünde yazma isteği yok, yapılan istekler GET', async () => {
    const dir = resolve(import.meta.dirname, '..');
    const sources = readdirSync(dir)
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => readFileSync(resolve(dir, file), 'utf8'));
    expect(sources.length).toBeGreaterThanOrEqual(5);
    for (const source of sources) {
      expect(source).not.toMatch(/\.(POST|PUT|PATCH|DELETE)\(/);
      expect(source).not.toMatch(/useMutation/);
    }
    const api = clientWith(() =>
      json(200, { counterpartyId: SELLER_A, openingCarry: [], items: [], nextCursor: null }),
    );
    await fetchLedgerEntries(
      api.client,
      BUYER,
      { counterpartyId: SELLER_A, currency: 'AZN', from: '', to: '' },
      undefined,
    );
    expect(api.seen.every((request) => request.method === 'GET')).toBe(true);
  });

  it('F5.6c-AC3 özet tutarı number olmadan, para birimi başına ayrı (0,1 + 0,2; büyük tutar)', () => {
    const totals = ledgerTotalsByCurrency([
      balance(SELLER_A, 'AZN', { balance: '0.10', overdue: '0.10', due: '999999999999.98' }),
      balance(SELLER_B, 'AZN', { balance: '0.20', overdue: '0.20', due: '0.01' }),
      balance(SELLER_A, 'USD', { balance: '-5.00' }),
    ]);
    expect(totals).toEqual([
      { currency: 'AZN', balance: '0.30', overdue: '0.30', dueNext7Days: '999999999999.99' },
      { currency: 'USD', balance: '-5.00', overdue: '0.00', dueNext7Days: '0.00' },
    ]);
  });

  it('F5.6c-AC4 siparişe bağlı satır sipariş detayına gider; siparişsiz satır dokunulmaz', () => {
    expect(ledgerEntryHref({ orderId: ORDER })).toEqual({
      pathname: '/orders/[id]',
      params: { id: ORDER },
    });
    expect(ledgerEntryHref({ orderId: null })).toBeUndefined();
  });
});
