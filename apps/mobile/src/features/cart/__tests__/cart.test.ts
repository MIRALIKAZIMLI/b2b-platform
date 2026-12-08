// F4.1c mobil sepet (US-040 AC1–AC4; S1 = B, S7 = A; Müfettiş #107 ve #98/#99 notları). RN
// bileşenleri Node'da çalışmaz: istekler, ekran durumu, düğme kilitleri ve satır bekleme kümesi saf
// modüllerde sınanır; ekran telefonda (Expo Go) elle denenir.
import { createApiClient } from '@b2b/api-client';
import { describe, expect, it, vi } from 'vitest';
import { effectiveSearch, keepPreviousForBranch } from '../../browse/browse-state';
import { BrowseError, type BrowseProduct } from '../../browse/api';
import { mobileHref, mobileMenu } from '../../shell/shell-state';
import {
  approveCart,
  type Cart,
  CartError,
  type CartLine,
  fetchCart,
  putCartItem,
  returnCart,
  submitCart,
} from '../api';
import {
  addBlockReason,
  canEditCart,
  cartErrorCode,
  cartLineCount,
  cartQtyByPackaging,
  cartScreenState,
  cartWarningCount,
  isCartNoAccess,
  lineRule,
  withLineError,
  withPending,
} from '../cart-state';

const BASE = 'http://mobile.test';
const BUSINESS = '0190a3b4-0000-7000-8000-0000000000aa';
const BRANCH_A = '0190a3b4-0000-7000-8000-0000000000b1';
const BRANCH_B = '0190a3b4-0000-7000-8000-0000000000b2';
const PACK_1 = '0190a3b4-0000-7000-8000-0000000000e1';
const PACK_2 = '0190a3b4-0000-7000-8000-0000000000e2';
const PACK_3 = '0190a3b4-0000-7000-8000-0000000000e3';

const perms = (...codes: string[]) => codes.map((code) => ({ code, scope: 'all' as const }));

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

const line = (packagingId: string, extra: Partial<CartLine> = {}): CartLine =>
  ({
    packagingId,
    qty: '6',
    minOrderQty: '6',
    orderMultiple: '6',
    status: 'ok',
    ...extra,
  }) as CartLine;

const group = (items: CartLine[], extra: Partial<Cart['groups'][number]> = {}) =>
  ({
    sellerId: `seller-${String(items.length)}`,
    belowMinimum: false,
    creditLimitWarning: false,
    connectionActive: true,
    items,
    ...extra,
  }) as Cart['groups'][number];

const cartOf = (groups: Cart['groups'], status: Cart['status'] = 'open'): Cart => ({
  branchId: BRANCH_A,
  status,
  approvalRequired: false,
  submittedBy: null,
  submittedAt: null,
  returnNote: null,
  groups,
});

const EMPTY = cartOf([]);

describe('F4.1c mobil sepet', () => {
  it('F4.1c-AC1 menüde "Səbət" yalnız cart.edit ile ve mobil sepet ekranına gider', () => {
    const cashier = {
      activeBusiness: { capability: 'buyer' as const, permissions: perms('cart.edit') },
    };
    const item = mobileMenu(cashier, 'buyer').find((entry) => entry.key === 'cart');
    expect(item === undefined ? undefined : mobileHref('buyer', item)).toBe('/cart');
    const viewer = {
      activeBusiness: { capability: 'buyer' as const, permissions: perms('catalog.browse') },
    };
    expect(mobileMenu(viewer, 'buyer').some((entry) => entry.key === 'cart')).toBe(false);
    expect(canEditCart(perms('catalog.browse', 'cart.edit'))).toBe(true);
    expect(canEditCart(perms('catalog.browse'))).toBe(false);
  });

  it('F4.1c-AC1 sepet okuma ve yazma: işletme başlığı, şube, ambalaj ve miktar metniyle', async () => {
    const api = clientWith(() => json(200, EMPTY));
    await fetchCart(api.client, BUSINESS, BRANCH_A);
    await putCartItem(api.client, BUSINESS, BRANCH_A, { packagingId: PACK_1, qty: '12' });
    const [get, put] = api.seen;
    expect(get?.method).toBe('GET');
    expect(new URL(get?.url ?? '').pathname).toBe('/api/v1/cart');
    expect(new URL(get?.url ?? '').searchParams.get('branchId')).toBe(BRANCH_A);
    expect(get?.headers.get('X-Business-Id')).toBe(BUSINESS);
    expect(put?.method).toBe('PUT');
    expect(new URL(put?.url ?? '').pathname).toBe('/api/v1/cart/items');
    expect(put?.headers.get('X-Business-Id')).toBe(BUSINESS);
    // Miktar metin olarak gider (para/miktar `number` değil); fiyat veya tutar gönderilmez.
    expect(await put?.json()).toEqual({ branchId: BRANCH_A, packagingId: PACK_1, qty: '12' });
  });

  it('F4.1c-AC2 ekran durumları: yükleniyor, şube yok, boş, liste; özet sayıları sunucu alanlarından', () => {
    const base = {
      canEdit: true,
      optionsLoaded: true,
      optionsError: false,
      branchId: BRANCH_A as string | undefined,
      cart: undefined as Cart | undefined,
      cartError: null as unknown,
    };
    expect(cartScreenState({ ...base, optionsLoaded: false })).toBe('loading');
    expect(cartScreenState(base)).toBe('loading');
    expect(cartScreenState({ ...base, branchId: undefined })).toBe('no_branch');
    expect(cartScreenState({ ...base, cart: EMPTY })).toBe('empty');
    const full = cartOf([
      group([line(PACK_1), line(PACK_2)], { sellerId: 's1', belowMinimum: true }),
      group([line(PACK_3)], { sellerId: 's2', creditLimitWarning: true }),
      group([], { sellerId: 's3', connectionActive: false }),
      group([line('x')], { sellerId: 's4' }),
    ]);
    expect(cartScreenState({ ...base, cart: full })).toBe('list');
    expect(cartLineCount(full)).toBe(4);
    expect(cartLineCount(undefined)).toBe(0);
    expect(cartWarningCount(full)).toBe(3);
  });

  it('F4.1c-AC3 ürün kartındaki miktar sepetten; alınamaz satırın kuralı yalnız silmeye izin verir', () => {
    const cart = cartOf([group([line(PACK_1, { qty: '12' }), line(PACK_2, { qty: '1.5' })])]);
    const map = cartQtyByPackaging(cart);
    expect(map.get(PACK_1)).toBe('12');
    expect(map.get(PACK_2)).toBe('1.5');
    expect(map.has(PACK_3)).toBe(false);
    expect(lineRule(line(PACK_1))).toEqual({ minOrderQty: '6', orderMultiple: '6' });
    expect(
      lineRule(line(PACK_1, { status: 'unavailable', minOrderQty: null, orderMultiple: null })),
    ).toEqual({ minOrderQty: '0', orderMultiple: '1' });
  });

  it('F4.1c-AC4 ekleme kapalı: onay bekleyen sepet, fiyatsız ürün (S1 = B), stokta olmayan ürün', () => {
    const item = (price: string | null, state: BrowseProduct['stock']['state']) =>
      ({
        price: { finalUnitPrice: price === null ? null : { amount: price, currency: 'AZN' } },
        stock: { state },
      }) as unknown as BrowseProduct;
    expect(addBlockReason(item('2.50', 'in_stock'), EMPTY)).toBeNull();
    expect(addBlockReason(item('2.50', 'untracked'), EMPTY)).toBeNull();
    expect(addBlockReason(item(null, 'in_stock'), EMPTY)).toBe('no_price');
    expect(addBlockReason(item('2.50', 'out_of_stock'), EMPTY)).toBe('out_of_stock');
    // Müfettiş #107: onay bekleyen sepette ekle düğmesi kapanır (fiyat ve stok uygun olsa da).
    expect(addBlockReason(item('2.50', 'in_stock'), cartOf([], 'pending_approval'))).toBe(
      'pending_approval',
    );
  });

  it('F4.1c-AC5 izinsiz veya kapsam dışı şube genel hata değil "erişim yok"; diğer hatalar hata kartı', async () => {
    const base = {
      canEdit: true,
      optionsLoaded: true,
      optionsError: false,
      branchId: BRANCH_A,
      cart: undefined,
    };
    const forbidden = clientWith(() =>
      json(403, { code: 'PERMISSION_DENIED', message: 'x', requestId: 'r' }),
    );
    const error = await fetchCart(forbidden.client, BUSINESS, BRANCH_A).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CartError);
    expect(isCartNoAccess(error)).toBe(true);
    expect(cartScreenState({ ...base, cartError: error })).toBe('no_access');
    expect(cartScreenState({ ...base, cartError: new CartError({ code: 'NOT_FOUND' }, 404) })).toBe(
      'no_access',
    );
    expect(cartScreenState({ ...base, canEdit: false, cartError: null })).toBe('no_access');
    const failure = new CartError({ code: 'INTERNAL_ERROR' }, 500);
    expect(cartScreenState({ ...base, cartError: failure })).toBe('error');
    expect(cartScreenState({ ...base, cartError: null, optionsError: true })).toBe('error');
    // Ürün ekranının hata nesnesinin kodu da okunur; kodsuz hata INTERNAL_ERROR.
    expect(cartErrorCode(new BrowseError({ code: 'SEARCH_UNAVAILABLE' }))).toBe(
      'SEARCH_UNAVAILABLE',
    );
    expect(cartErrorCode(new Error('x'))).toBe('INTERNAL_ERROR');
  });

  it('F4.1c-AC6 bekleme ve hata satır bazlı: birden çok satır aynı anda bekleyebilir', async () => {
    let pending: ReadonlySet<string> = new Set();
    pending = withPending(pending, PACK_1, true);
    pending = withPending(pending, PACK_2, true);
    expect([...pending]).toEqual([PACK_1, PACK_2]);
    pending = withPending(pending, PACK_1, false);
    expect(pending.has(PACK_1)).toBe(false);
    expect(pending.has(PACK_2)).toBe(true);

    const limit = clientWith(() =>
      json(422, { code: 'CART_ITEM_LIMIT', message: 'x', requestId: 'r' }),
    );
    const error = await putCartItem(limit.client, BUSINESS, BRANCH_A, {
      packagingId: PACK_3,
      qty: '1',
    }).catch((e: unknown) => e);
    let errors: ReadonlyMap<string, string> = new Map();
    errors = withLineError(errors, PACK_3, cartErrorCode(error));
    errors = withLineError(errors, PACK_1, 'CART_NOT_OPEN');
    expect(errors.get(PACK_3)).toBe('CART_ITEM_LIMIT');
    errors = withLineError(errors, PACK_1, null);
    expect([...errors.keys()]).toEqual([PACK_3]);
  });

  it('F4.1c-AC7 ürün ekranı notları: 503 aramada metin sorgudan düşer; şube değişince eski liste kalmaz', () => {
    expect(effectiveSearch('su', null)).toBe('su');
    expect(effectiveSearch('su', 'su')).toBe('');
    expect(effectiveSearch('sut', 'su')).toBe('sut');
    const key = (branchId: string) => ['browse', 'products', BUSINESS, { branchId }];
    expect(keepPreviousForBranch(key(BRANCH_A), BRANCH_A)).toBe(true);
    expect(keepPreviousForBranch(key(BRANCH_A), BRANCH_B)).toBe(false);
    expect(keepPreviousForBranch(undefined, BRANCH_A)).toBe(false);
  });
});

describe('F4.2b gönderim ve şube onayı istekleri', () => {
  const KEY = 'cart-0123456789abcdef0123456789abcdef';
  const SENT = {
    orders: [
      {
        id: PACK_3,
        number: '2026-000001',
        sellerId: BUSINESS,
        total: { amount: '10.00', currency: 'AZN' },
      },
    ],
    skippedGroups: [],
    skippedItems: [],
    priceChangedPackagingIds: [],
  };

  it('F4.2b-AC1 202 → onay bekliyor; anahtar ve işletme başlığı gider', async () => {
    const api = clientWith(() => json(202, { status: 'pending_approval' }));
    expect(await submitCart(api.client, BUSINESS, BRANCH_A, KEY)).toEqual({ kind: 'pending' });
    const [post] = api.seen;
    expect(new URL(post?.url ?? '').pathname).toBe('/api/v1/cart/submit');
    expect(post?.headers.get('Idempotency-Key')).toBe(KEY);
    expect(post?.headers.get('X-Business-Id')).toBe(BUSINESS);
    expect(await post?.json()).toEqual({ branchId: BRANCH_A });
  });

  it('F4.2b-AC4 200 → siparişler', async () => {
    const api = clientWith(() => json(200, SENT));
    expect(await submitCart(api.client, BUSINESS, BRANCH_A, KEY)).toEqual({
      kind: 'sent',
      result: SENT,
    });
  });

  it('F4.2b-AC2 onay; F4.2b-AC3 notla geri gönderme (boşluk kırpılır)', async () => {
    const approve = clientWith(() => json(200, SENT));
    expect((await approveCart(approve.client, BUSINESS, BRANCH_A, KEY)).orders).toHaveLength(1);
    expect(new URL(approve.seen[0]?.url ?? '').pathname).toBe('/api/v1/cart/approve');
    expect(approve.seen[0]?.headers.get('Idempotency-Key')).toBe(KEY);

    const back = clientWith(() => json(200, EMPTY));
    await returnCart(back.client, BUSINESS, BRANCH_A, '  Azaldın  ');
    expect(new URL(back.seen[0]?.url ?? '').pathname).toBe('/api/v1/cart/return');
    expect(await back.seen[0]?.json()).toEqual({ branchId: BRANCH_A, note: 'Azaldın' });
  });

  it('F4.2b-AC6 VÖEN hatası kodla döner', async () => {
    const api = clientWith(() => json(422, { code: 'VOEN_REQUIRED', message: 'x' }));
    const error = await submitCart(api.client, BUSINESS, BRANCH_A, KEY).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CartError);
    expect((error as CartError).code).toBe('VOEN_REQUIRED');
  });
});
