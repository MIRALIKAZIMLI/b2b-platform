// Perakendecinin ürün ekranı istekleri — mobil (F3.12c; openapi F3.12a/b uçları:
// `/api/v1/browse/options`, `/api/v1/browse/products`, `/api/v1/catalog/categories`,
// `/api/v1/catalog/brands`; F3.14 `PUT|DELETE /api/v1/favorites/{productId}`). Saf: istemci parametreyle gelir (test edilebilir, expo yok).
// Yalnız `packages/api-client`; fiyat, görünürlük ve stok sunucuda hesaplanır.
import type { ApiClient, components, paths } from '@b2b/api-client';
import type { BrowseQueryParams } from '@b2b/shared';

export type BrowseProduct = components['schemas']['BrowseProduct'];
export type BrowseOptions = components['schemas']['BrowseOptions'];
export type Category = components['schemas']['Category'];
export type BrandOption = components['schemas']['BrandOption'];
export type BrowsePage =
  paths['/api/v1/browse/products']['get']['responses']['200']['content']['application/json'];

/** Sayfa başına kart (telefonda tek sütun; kaydırdıkça devam eder). */
export const BROWSE_MOBILE_PAGE_SIZE = 20;

/** API hata gövdesinden `code` (yoksa `INTERNAL_ERROR`); ekran `errors.<code>` gösterir. */
export class BrowseError extends Error {
  readonly code: string;

  constructor(body: unknown) {
    const code =
      typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
        ? body.code
        : 'INTERNAL_ERROR';
    super(code);
    this.code = code;
  }
}

const header = (businessId: string) => ({ 'X-Business-Id': businessId });

export async function fetchBrowseOptions(
  client: ApiClient,
  businessId: string,
): Promise<BrowseOptions> {
  const { data, error } = await client.GET('/api/v1/browse/options', {
    params: { header: header(businessId) },
  });
  if (data === undefined) throw new BrowseError(error);
  return data;
}

export async function fetchBrowseProducts(
  client: ApiClient,
  businessId: string,
  params: BrowseQueryParams,
  cursor: string | undefined,
): Promise<BrowsePage> {
  const { data, error } = await client.GET('/api/v1/browse/products', {
    params: {
      header: header(businessId),
      query: {
        ...params,
        limit: BROWSE_MOBILE_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      },
    },
  });
  if (data === undefined) throw new BrowseError(error);
  return data;
}

export async function fetchCategories(client: ApiClient): Promise<Category[]> {
  const { data, error } = await client.GET('/api/v1/catalog/categories');
  if (data === undefined) throw new BrowseError(error);
  return data;
}

export async function fetchBrandOptions(client: ApiClient, q: string): Promise<BrandOption[]> {
  const { data, error } = await client.GET('/api/v1/catalog/brands', {
    params: { query: { limit: 20, ...(q === '' ? {} : { q }) } },
  });
  if (data === undefined) throw new BrowseError(error);
  return data;
}

/** F3.14 (US-045 AC2): ürünü favorilere ekler (`PUT`) veya çıkarır (`DELETE`); ikisi de 204. */
export async function setFavorite(
  client: ApiClient,
  businessId: string,
  productId: string,
  favorite: boolean,
): Promise<void> {
  const options = { params: { header: header(businessId), path: { productId } } };
  const { error, response } = favorite
    ? await client.PUT('/api/v1/favorites/{productId}', options)
    : await client.DELETE('/api/v1/favorites/{productId}', options);
  if (!response.ok) throw new BrowseError(error);
}
