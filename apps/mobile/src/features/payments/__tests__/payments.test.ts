// F5.7b mobil tahsilat (kargocu "Üzerimdeki nakit", temsilci "Tahsilat gir"). RN bileşenleri Node'da
// çalışmaz: istekler, ekran durumu ve menü saf modüllerde sınanır; form kuralları `@b2b/shared`
// `payment-view.ts`'te (tek kaynak). Ekranlar Expo Go'da denenir.
import { createApiClient } from '@b2b/api-client';
import { describe, expect, it, vi } from 'vitest';
import { mobileHref, mobileMenu } from '../../shell/shell-state';
import { fetchMyCash, fetchPayments, PaymentError, postPayment } from '../api';
import {
  collectAllowed,
  collectScope,
  customerOptions,
  myCashAllowed,
  screenState,
} from '../payment-state';

const BASE = 'http://mobile.test';
const SELLER = '0190a3b4-0000-7000-8000-0000000000a1';
const BUYER = '0190a3b4-0000-7000-8000-0000000000b1';

const me = (capability: 'seller' | 'buyer', ...perms: [string, string][]) => ({
  activeBusiness: {
    id: SELLER,
    capability,
    permissions: perms.map(([code, scope]) => ({
      code,
      scope: scope as 'all' | 'assigned',
    })),
  },
});
const COURIER = me(
  'seller',
  ['delivery.update_own', 'assigned'],
  ['orders.view', 'assigned'],
  ['ledger.payment.create', 'assigned'],
);
const REP = me('seller', ['ledger.view', 'assigned'], ['ledger.payment.create', 'assigned']);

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

describe('F5.7b mobil tahsilat', () => {
  it('F5.7b-AC1 menü: kargocu "Üzerimdeki nakit" görür, tahsilat girişi görmez; temsilci "Tahsilat gir" görür', () => {
    const courierKeys = mobileMenu(COURIER, 'seller');
    const cash = courierKeys.find((item) => item.key === 'my_cash');
    expect(cash === undefined ? undefined : mobileHref('seller', cash)).toBe('/my-cash');
    expect(courierKeys.some((item) => item.key === 'collect_payment')).toBe(false);
    const collect = mobileMenu(REP, 'seller').find((item) => item.key === 'collect_payment');
    expect(collect === undefined ? undefined : mobileHref('seller', collect)).toBe(
      '/collect-payment',
    );
    expect(myCashAllowed(COURIER)).toBe(true);
    expect(myCashAllowed(REP)).toBe(false);
    expect(collectAllowed(REP)).toBe(true);
    expect(collectAllowed(COURIER)).toBe(false);
    expect(
      collectAllowed(me('buyer', ['ledger.view', 'all'], ['ledger.payment.create', 'all'])),
    ).toBe(false);
    expect(collectScope(REP)).toBe('assigned');
    expect(
      collectScope(me('seller', ['ledger.view', 'all'], ['ledger.payment.create', 'all'])),
    ).toBe('all');
  });

  it('F5.7b-AC4 "Üzerimdeki nakit" yalnız /courier-cash/mine çağırır (kargocu süzgeci göndermez)', async () => {
    const api = clientWith(() =>
      json(200, { items: [], totals: [{ amount: '30.00', currency: 'AZN' }], nextCursor: null }),
    );
    const page = await fetchMyCash(api.client, SELLER, 'held', undefined);
    expect(page.totals).toEqual([{ amount: '30.00', currency: 'AZN' }]);
    const url = new URL(api.seen[0]?.url ?? '');
    expect(url.pathname).toBe('/api/v1/courier-cash/mine');
    expect(url.searchParams.get('status')).toBe('held');
    expect(url.searchParams.has('courierMembershipId')).toBe(false);
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(SELLER);
  });

  it('US-051-AC4 temsilci tahsilatı: POST gövdesi + Idempotency-Key; boş not gönderilmez; hata yalnız kod', async () => {
    const api = clientWith(() => json(201, { id: 'p1', status: 'pending_review' }));
    await postPayment(
      api.client,
      SELLER,
      {
        buyerId: BUYER,
        amount: '10',
        currency: 'AZN',
        method: 'cash',
        receivedAt: '2026-12-26T08:00:00.000Z',
      },
      'pay-1234567890abcdef',
    );
    const request = api.seen[0];
    expect(request?.method).toBe('POST');
    expect(request?.headers.get('Idempotency-Key')).toBe('pay-1234567890abcdef');
    expect(await request?.json()).toEqual({
      buyerId: BUYER,
      amount: '10',
      currency: 'AZN',
      method: 'cash',
      receivedAt: '2026-12-26T08:00:00.000Z',
    });
    const failing = clientWith(() =>
      json(404, {
        code: 'NOT_FOUND',
        message: 'gizli metin',
        details: { fields: { buyerId: 'x' } },
      }),
    );
    const error = await fetchPayments(failing.client, SELLER, undefined).catch(
      (failure: unknown) => failure,
    );
    expect(error).toBeInstanceOf(PaymentError);
    expect((error as PaymentError).code).toBe('NOT_FOUND');
    expect((error as PaymentError).message).toBe('NOT_FOUND');
    expect((error as PaymentError).fields).toEqual(['buyerId']);
  });

  it('F5.7b müşteri seçenekleri bakiyeden; ekran durumu', () => {
    const options = customerOptions([
      {
        counterpartyId: BUYER,
        counterpartyName: 'Market',
        connectionStatus: 'active',
        currency: 'AZN',
        balance: '10.00',
        overdue: '0.00',
        dueNext7Days: '0.00',
      },
      {
        counterpartyId: BUYER,
        counterpartyName: 'Market',
        connectionStatus: 'active',
        currency: 'USD',
        balance: '0.00',
        overdue: '0.00',
        dueNext7Days: '0.00',
      },
    ]);
    expect(options).toEqual([{ id: BUYER, name: 'Market', currencies: ['AZN', 'USD'] }]);
    const base = { meLoaded: true, allowed: true, loaded: true, error: null, rows: 1 };
    expect(screenState(base)).toBe('ready');
    expect(screenState({ ...base, rows: 0 })).toBe('empty');
    expect(screenState({ ...base, allowed: false })).toBe('no_access');
    expect(screenState({ ...base, error: new Error('x') })).toBe('error');
    expect(screenState({ ...base, loaded: false })).toBe('loading');
  });
});
