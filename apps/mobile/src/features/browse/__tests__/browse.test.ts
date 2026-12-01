// F3.12c mobil ürün ekranı (US-032 AC1–AC3, V7). RN bileşenleri Node'da çalışmaz: istekler,
// ekran durumu, sayfalama ve kart metinleri saf modüllerde sınanır; ekran telefonda elle denenir.
import { createApiClient } from '@b2b/api-client';
import { browsePriceDisplay, browseQueryParams, EMPTY_BROWSE_FILTERS } from '@b2b/shared';
import { describe, expect, it, vi } from 'vitest';
import { mobileHref, mobileMenu } from '../../shell/shell-state';
import {
  BROWSE_MOBILE_PAGE_SIZE,
  BrowseError,
  fetchBrowseOptions,
  fetchBrowseProducts,
} from '../api';
import {
  browseErrorCode,
  browseFooter,
  browseScreenState,
  isSearchUnavailable,
  minOrderText,
  nextBrowseCursor,
  productMeta,
  resolveBranch,
  shouldLoadMore,
  stockTone,
  toggleSellerId,
} from '../browse-state';

const BASE = 'http://mobile.test';
const BUSINESS = '0190a3b4-0000-7000-8000-0000000000aa';
const BRANCH_A = '0190a3b4-0000-7000-8000-0000000000b1';
const BRANCH_B = '0190a3b4-0000-7000-8000-0000000000b2';
const SELLER_1 = '0190a3b4-0000-7000-8000-0000000000c1';
const SELLER_2 = '0190a3b4-0000-7000-8000-0000000000c2';
const SELLER_3 = '0190a3b4-0000-7000-8000-0000000000c3';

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

const sellers = [
  { id: SELLER_1, name: 'Alfa' },
  { id: SELLER_2, name: 'Beta' },
  { id: SELLER_3, name: 'Qamma' },
];

describe('F3.12c mobil ürün ekranı', () => {
  it('F3.12c-AC1 perakendeci menüsünde "Məhsullar" mobil ekrana gider', () => {
    const me = {
      activeBusiness: {
        id: BUSINESS,
        capability: 'buyer' as const,
        permissions: [{ code: 'catalog.browse', scope: 'all' }],
      },
    };
    const item = mobileMenu(me as never, 'buyer').find((entry) => entry.key === 'products');
    expect(item).toBeDefined();
    expect(item === undefined ? undefined : mobileHref('buyer', item)).toBe('/products');
  });

  it('F3.12c-AC1 liste isteği şube, işletme başlığı, sayfa boyu ve imleçle gider', async () => {
    const { client, seen } = clientWith(() => json(200, { items: [], nextCursor: null }));
    await fetchBrowseProducts(client, BUSINESS, { branchId: BRANCH_A }, 'c-2');
    const url = new URL(seen[0]?.url ?? '');
    expect(url.pathname).toBe('/api/v1/browse/products');
    expect(url.searchParams.get('branchId')).toBe(BRANCH_A);
    expect(url.searchParams.get('limit')).toBe(String(BROWSE_MOBILE_PAGE_SIZE));
    expect(url.searchParams.get('cursor')).toBe('c-2');
    expect(seen[0]?.headers.get('X-Business-Id')).toBe(BUSINESS);

    const options = clientWith(() => json(200, { branches: [], sellers: [] }));
    await fetchBrowseOptions(options.client, BUSINESS);
    expect(new URL(options.seen[0]?.url ?? '').pathname).toBe('/api/v1/browse/options');
    expect(options.seen[0]?.headers.get('X-Business-Id')).toBe(BUSINESS);
  });

  it('F3.12c-AC2 süzgeçler sorguya girer (çoklu toptancı, fiyat, stok, yeni)', async () => {
    const params = browseQueryParams(BRANCH_A, {
      ...EMPTY_BROWSE_FILTERS,
      sellerIds: [SELLER_1, SELLER_3],
      priceMin: '1,5',
      priceMax: '20',
      inStock: true,
      isNew: true,
    });
    const { client, seen } = clientWith(() => json(200, { items: [], nextCursor: null }));
    await fetchBrowseProducts(client, BUSINESS, params, undefined);
    const url = new URL(seen[0]?.url ?? '');
    expect(url.searchParams.getAll('sellerId')).toEqual([SELLER_1, SELLER_3]);
    expect(url.searchParams.get('priceMin')).toBe('1.5');
    expect(url.searchParams.get('priceMax')).toBe('20');
    expect(url.searchParams.get('inStock')).toBe('true');
    expect(url.searchParams.get('isNew')).toBe('true');
    expect(url.searchParams.has('cursor')).toBe(false);
    expect(url.searchParams.has('q')).toBe(false);
  });

  it('F3.12c-AC2 toptancı çipi aç/kapa; sıra seçenek listesindeki sırayla', () => {
    expect(toggleSellerId(sellers, [], SELLER_3)).toEqual([SELLER_3]);
    expect(toggleSellerId(sellers, [SELLER_3], SELLER_1)).toEqual([SELLER_1, SELLER_3]);
    expect(toggleSellerId(sellers, [SELLER_1, SELLER_3], SELLER_1)).toEqual([SELLER_3]);
  });

  it('F3.12c-AC2 sonraki sayfa yalnız nextCursor ile; kısa/boş sayfa son sayfa değildir', () => {
    expect(nextBrowseCursor({ nextCursor: 'n1' })).toBe('n1');
    expect(nextBrowseCursor({ nextCursor: null })).toBeUndefined();
    // Kart varken kaydırınca kendiliğinden gelir.
    expect(shouldLoadMore({ hasNextPage: true, isFetchingNextPage: false, itemCount: 3 })).toBe(
      true,
    );
    expect(shouldLoadMore({ hasNextPage: false, isFetchingNextPage: false, itemCount: 3 })).toBe(
      false,
    );
    expect(shouldLoadMore({ hasNextPage: true, isFetchingNextPage: true, itemCount: 3 })).toBe(
      false,
    );
    // Fiyat süzgecinde ilk sayfa boş ama devam var: "Daha da axtar" düğmesi.
    expect(
      browseFooter({ hasNextPage: true, isFetchingNextPage: false, itemCount: 0, loaded: true }),
    ).toBe('search_further');
    expect(
      browseFooter({ hasNextPage: false, isFetchingNextPage: false, itemCount: 0, loaded: true }),
    ).toBe('none');
    expect(
      browseFooter({ hasNextPage: true, isFetchingNextPage: true, itemCount: 4, loaded: true }),
    ).toBe('loading');
  });

  it('F3.12c-AC3 arama yalnız 2+ karakterde; 503 arama uyarısı', async () => {
    expect(browseQueryParams(BRANCH_A, { ...EMPTY_BROWSE_FILTERS, q: ' s ' }).q).toBeUndefined();
    expect(browseQueryParams(BRANCH_A, { ...EMPTY_BROWSE_FILTERS, q: ' süd ' }).q).toBe('süd');

    const down = clientWith(() => json(503, { code: 'SEARCH_UNAVAILABLE', message: 'x' }));
    const error = await fetchBrowseProducts(
      down.client,
      BUSINESS,
      { branchId: BRANCH_A, q: 'сүд' },
      undefined,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BrowseError);
    expect(isSearchUnavailable(error)).toBe(true);
    expect(isSearchUnavailable(new BrowseError({ code: 'VALIDATION_FAILED' }))).toBe(false);
    expect(browseErrorCode(new Error('x'))).toBe('INTERNAL_ERROR');
  });

  it('F3.12c-V7 fiyatsız ürün "Qiymət yoxdur"; indirimde eski fiyat', () => {
    const none = browsePriceDisplay({
      unitPrice: null,
      source: 'none',
      tierDiscountPercent: null,
      branchDiscountPercent: null,
      finalUnitPrice: null,
      vatIncluded: null,
      vatRate: null,
    } as never);
    expect(none.kind).toBe('none');
    const discounted = browsePriceDisplay({
      unitPrice: { amount: '10.00', currency: 'AZN' },
      source: 'list',
      tierDiscountPercent: '5',
      branchDiscountPercent: null,
      finalUnitPrice: { amount: '9.50', currency: 'AZN' },
      vatIncluded: true,
      vatRate: '18',
    } as never);
    expect(discounted).toMatchObject({ kind: 'price', original: { amount: '10.00' } });
  });

  it('F3.12c-ST ekran durumları: yükleniyor, hata, şube yok, toptancı yok, liste', () => {
    expect(
      browseScreenState({ options: undefined, optionsError: false, branchId: undefined }),
    ).toBe('loading');
    expect(browseScreenState({ options: undefined, optionsError: true, branchId: undefined })).toBe(
      'options_error',
    );
    expect(
      browseScreenState({
        options: { branches: [], sellers },
        optionsError: false,
        branchId: undefined,
      }),
    ).toBe('no_branch');
    const branches = [{ id: BRANCH_A, name: 'Mərkəz' }];
    expect(
      browseScreenState({
        options: { branches, sellers: [] },
        optionsError: false,
        branchId: BRANCH_A,
      }),
    ).toBe('no_sellers');
    expect(
      browseScreenState({
        options: { branches, sellers },
        optionsError: false,
        branchId: BRANCH_A,
      }),
    ).toBe('list');
  });

  it('F3.12c-ST şube seçimi: geçersiz seçim ilk aktif şubeye düşer', () => {
    const branches = [
      { id: BRANCH_A, name: 'A' },
      { id: BRANCH_B, name: 'B' },
    ];
    expect(resolveBranch(branches, undefined)).toBe(BRANCH_A);
    expect(resolveBranch(branches, BRANCH_B)).toBe(BRANCH_B);
    expect(resolveBranch([{ id: BRANCH_A, name: 'A' }], BRANCH_B)).toBe(BRANCH_A);
    expect(resolveBranch([], BRANCH_B)).toBeUndefined();
  });

  it('F3.12c-AC1 kart metinleri: stok tonu, marka + özellik, en az sipariş', () => {
    expect(stockTone('untracked')).toBeNull();
    expect(stockTone('in_stock')).toBe('success');
    expect(stockTone('low')).toBe('warning');
    expect(stockTone('out_of_stock')).toBe('muted');
    expect(productMeta({ brand: 'Atena', attributes: { volume: '1 L', cold: true, n: 6 } })).toBe(
      'Atena · 1 L · 6',
    );
    expect(productMeta({ brand: null, attributes: {} })).toBe('');
    expect(minOrderText({ minOrderQty: '1' })).toBeNull();
    expect(minOrderText({ minOrderQty: '6' })).toBe('6');
  });
});
