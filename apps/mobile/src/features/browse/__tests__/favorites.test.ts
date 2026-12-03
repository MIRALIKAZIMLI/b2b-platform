// F3.14 mobil favoriler (US-045 AC2). RN bileşenleri Node'da çalışmaz: istek ve iyimser güncelleme
// saf modüllerde sınanır; kalp düğmesi telefonda elle denenir.
import { createApiClient } from '@b2b/api-client';
import { browseQueryParams, EMPTY_BROWSE_FILTERS } from '@b2b/shared';
import { describe, expect, it, vi } from 'vitest';
import { BrowseError, type BrowsePage, setFavorite } from '../api';
import { markFavorite } from '../browse-state';

const BASE = 'http://mobile.test';
const BUSINESS = '0190a3b4-0000-7000-8000-0000000000aa';
const BRANCH = '0190a3b4-0000-7000-8000-0000000000b1';
const PRODUCT = '0190a3b4-0000-7000-8000-0000000000d1';
const OTHER = '0190a3b4-0000-7000-8000-0000000000d2';

function clientWith(respond: () => Response) {
  const seen: Request[] = [];
  const fetch = vi.fn(async (request: Request) => {
    seen.push(request.clone());
    return Promise.resolve(respond());
  });
  return { client: createApiClient({ baseUrl: BASE, fetch }), seen };
}

describe('F3.14 mobil favoriler', () => {
  it('F3.14-UI kalp: ekleme PUT, çıkarma DELETE; işletme başlığıyla; hata kodu ekrana gelir', async () => {
    const ok = clientWith(() => new Response(null, { status: 204 }));
    await setFavorite(ok.client, BUSINESS, PRODUCT, true);
    await setFavorite(ok.client, BUSINESS, PRODUCT, false);
    expect(ok.seen.map((request) => request.method)).toEqual(['PUT', 'DELETE']);
    expect(new URL(ok.seen[0]?.url ?? '').pathname).toBe(`/api/v1/favorites/${PRODUCT}`);
    expect(ok.seen[0]?.headers.get('X-Business-Id')).toBe(BUSINESS);

    const missing = clientWith(
      () =>
        new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'x', requestId: 'r' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await expect(setFavorite(missing.client, BUSINESS, PRODUCT, true)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(setFavorite(missing.client, BUSINESS, PRODUCT, true)).rejects.toBeInstanceOf(
      BrowseError,
    );
  });

  it('F3.14-UI iyimser güncelleme ürünün bütün çeşitlerini işaretler, diğerlerine dokunmaz', () => {
    const row = (productId: string, variantId: string) =>
      ({ productId, variantId, isFavorite: false }) as BrowsePage['items'][number];
    const page: BrowsePage = {
      items: [row(PRODUCT, 'v1'), row(PRODUCT, 'v2'), row(OTHER, 'v3')],
      nextCursor: 'c',
    };
    const marked = markFavorite(page, PRODUCT, true);
    expect(marked.items.map((item) => item.isFavorite)).toEqual([true, true, false]);
    expect(marked.nextCursor).toBe('c');
    expect(page.items[0]?.isFavorite).toBe(false);
  });

  it('F3.14-UI "Favorilərim" süzgeci sorguya favorites=true ekler', () => {
    expect(browseQueryParams(BRANCH, { ...EMPTY_BROWSE_FILTERS, favorites: true })).toEqual({
      branchId: BRANCH,
      favorites: true,
    });
  });
});
