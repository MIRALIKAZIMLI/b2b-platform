// F5.1c mobil kargocu ekranı: istekler, hata nesnesi ve yönlendirme (RN bileşenleri Node'da
// çalışmaz; ekran telefonda elle denenir).
import { createApiClient } from '@b2b/api-client';
import { describe, expect, it, vi } from 'vitest';
import { mobileHref, mobileMenu, pushHref } from '../../shell/shell-state';
import { DeliveryError, departDelivery, fetchMyDeliveries } from '../api';

const BASE = 'http://localhost:3000';
const SELLER = '0190a3b4-0000-7000-8000-0000000000a1';
const DELIVERY = '0190a3b4-0000-7000-8000-0000000000e1';
const ORDER = '0190a3b4-0000-7000-8000-0000000000c1';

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

describe('F5.1c kargocu mobil istekler', () => {
  it('F5.1c-AC1 liste isteği: işletme başlığı, sayfa boyutu ve imleç', async () => {
    const api = clientWith(() => json(200, { items: [], nextCursor: null }));
    await fetchMyDeliveries(api.client, SELLER, undefined);
    await fetchMyDeliveries(api.client, SELLER, DELIVERY);
    const first = new URL(api.seen[0]?.url ?? '');
    expect(first.pathname).toBe('/api/v1/deliveries/mine');
    expect(first.searchParams.get('limit')).toBe('20');
    expect(first.searchParams.has('cursor')).toBe(false);
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(SELLER);
    expect(new URL(api.seen[1]?.url ?? '').searchParams.get('cursor')).toBe(DELIVERY);
  });

  it('F5.1c-AC3 "Yola çıktım" gövdesiz POST; 409 ve 404 hata durumunu taşır', async () => {
    const ok = clientWith(() => json(200, { id: DELIVERY, status: 'in_transit' }));
    await departDelivery(ok.client, SELLER, DELIVERY);
    expect(ok.seen[0]?.method).toBe('POST');
    expect(new URL(ok.seen[0]?.url ?? '').pathname).toBe(`/api/v1/deliveries/${DELIVERY}/depart`);
    expect(await ok.seen[0]?.text()).toBe('');

    for (const status of [409, 404]) {
      const failing = clientWith(() => json(status, { code: 'CONFLICT', message: 'x' }));
      const error = await departDelivery(failing.client, SELLER, DELIVERY).catch(
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(DeliveryError);
      expect((error as DeliveryError).status).toBe(status);
    }
  });

  it('F5.1c-AC5 hata nesnesi yalnız code ve durum taşır; telefon ve adres gövdeden alınmaz', async () => {
    const api = clientWith(() =>
      json(500, {
        code: 'INTERNAL_ERROR',
        contactPhone: '+994501234567',
        addressLine: 'Gizli küç.',
      }),
    );
    const error = (await fetchMyDeliveries(api.client, SELLER, undefined).catch(
      (caught: unknown) => caught,
    )) as DeliveryError;
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(error)).not.toContain('994');
    expect(error.message).not.toContain('Gizli');
    expect(Object.values(error)).not.toContain('Gizli küç.');
  });

  it('F5.1c-AC2 menüde yalnız izinli üye "Bugün" öğesini görür ve /deliveries açılır', () => {
    const me = (...codes: string[]) => ({
      activeBusiness: {
        capability: 'seller' as const,
        permissions: codes.map((code) => ({ code, scope: 'assigned' as const })),
      },
    });
    const item = mobileMenu(me('delivery.update_own'), 'seller').find(
      (entry) => entry.key === 'my_deliveries',
    );
    expect(item === undefined ? undefined : mobileHref('seller', item)).toBe('/deliveries');
    expect(
      mobileMenu(me('delivery.view'), 'seller').some((entry) => entry.key === 'my_deliveries'),
    ).toBe(false);
  });

  it('F5.1c-AC4 bildirim dokunuşu: delivery_assigned → /deliveries, order_* → /orders/[id]', () => {
    expect(pushHref({ type: 'delivery_assigned', id: DELIVERY }, 'seller')).toBe('/deliveries');
    expect(pushHref({ type: 'delivery_assigned', id: DELIVERY }, 'buyer')).toBeUndefined();
    expect(pushHref({ type: 'order_shipped', id: ORDER }, 'buyer')).toEqual({
      pathname: '/orders/[id]',
      params: { id: ORDER },
    });
    expect(pushHref({ type: 'order_cancelled_by_buyer', id: ORDER }, 'seller')).toEqual({
      pathname: '/orders/[id]',
      params: { id: ORDER },
    });
    expect(pushHref({ type: 'order_shipped', id: ORDER }, undefined)).toBeUndefined();
    expect(pushHref({ type: 'order_shipped' }, 'buyer')).toBeUndefined();
  });
});
