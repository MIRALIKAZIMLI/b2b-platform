// F3.13 barkod tarama (US-033 AC1; K1 = A). Kamera bileşeni Node'da çalışmaz: okunan metin → GTIN,
// aday biçimler, sunucuya soruş sırası ve ekran durumu saf modülde sınanır; kamera telefonda elle.
// Sunucu tarafı (`gtin` tam eşleşme, bağlantısız satıcı dönmez) F3.12a testlerindedir.
import { createApiClient } from '@b2b/api-client';
import { describe, expect, it, vi } from 'vitest';
import { BROWSE_MOBILE_PAGE_SIZE, BrowseError } from '../api';
import {
  barcodeResultState,
  cameraAccess,
  fetchBarcodeFirstPage,
  gtinCandidates,
  SCANNABLE_BARCODE_TYPES,
  scannedGtin,
} from '../barcode';

const BASE = 'http://mobile.test';
const BUSINESS = '0190a3b4-0000-7000-8000-0000000000aa';
const BRANCH = '0190a3b4-0000-7000-8000-0000000000b1';
const VARIANT = '0190a3b4-0000-7000-8000-0000000000d1';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Sunucu: yalnız `match` barkoduna bir ürün döner, diğerlerine boş sayfa. */
function serverWith(match: string | null, status = 200) {
  const seen: URL[] = [];
  const fetch = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    seen.push(url);
    if (status !== 200) return Promise.resolve(json(status, { code: 'FORBIDDEN' }));
    const hit = url.searchParams.get('gtin') === match;
    return Promise.resolve(
      json(200, { items: hit ? [{ variantId: VARIANT }] : [], nextCursor: null }),
    );
  });
  return { client: createApiClient({ baseUrl: BASE, fetch }), seen };
}

describe('F3.13 barkod tarama', () => {
  it('F3.13-AC1 kamera yalnız ürün barkodlarını arar (EAN-13, EAN-8, UPC-A, ITF-14)', () => {
    expect([...SCANNABLE_BARCODE_TYPES]).toEqual(['ean13', 'ean8', 'upc_a', 'itf14']);
  });

  it('F3.13-AC1 okunan metin GTIN olarak kabul edilir; kontrol hanesi yanlışsa reddedilir', () => {
    expect(scannedGtin('4006381333931')).toBe('4006381333931'); // EAN-13
    expect(scannedGtin(' 96385074 ')).toBe('96385074'); // EAN-8, boşluk kırpılır
    expect(scannedGtin('036000291452')).toBe('036000291452'); // UPC-A
    expect(scannedGtin('10012345678902')).toBe('10012345678902'); // ITF-14
    expect(scannedGtin('4006381333932')).toBeNull(); // kontrol hanesi yanlış
    expect(scannedGtin('https://example.test/qr')).toBeNull(); // QR içeriği
    expect(scannedGtin('1234567')).toBeNull(); // kısa
    expect(scannedGtin('40063813339')).toBeNull(); // 11 hane
    expect(scannedGtin('')).toBeNull();
  });

  it('F3.13-AC1 K1: 12 haneli ve başında 0 olan 13 haneli biçim birbirinin adayıdır', () => {
    expect(gtinCandidates('036000291452')).toEqual(['036000291452', '0036000291452']);
    expect(gtinCandidates('0036000291452')).toEqual(['0036000291452', '036000291452']);
    expect(gtinCandidates('4006381333931')).toEqual(['4006381333931']);
    expect(gtinCandidates('96385074')).toEqual(['96385074']);
    expect(gtinCandidates('10012345678902')).toEqual(['10012345678902']);
  });

  it('F3.13-AC1 sorgu yalnız şube + gtin taşır; eşleşme ilk biçimde ise ikinci istek gitmez', async () => {
    const { client, seen } = serverWith('4006381333931');
    const result = await fetchBarcodeFirstPage(client, BUSINESS, BRANCH, '4006381333931');
    expect(result.gtin).toBe('4006381333931');
    expect(result.page.items).toHaveLength(1);
    expect(seen).toHaveLength(1);
    const url = seen[0];
    expect(url?.pathname).toBe('/api/v1/browse/products');
    expect([...(url?.searchParams.keys() ?? [])].sort()).toEqual(['branchId', 'gtin', 'limit']);
    expect(url?.searchParams.get('branchId')).toBe(BRANCH);
    expect(url?.searchParams.get('limit')).toBe(String(BROWSE_MOBILE_PAGE_SIZE));
  });

  it('F3.13-AC1 K1: 12 hane okunup ürün 13 haneyle kayıtlıysa ikinci denemede bulunur', async () => {
    const { client, seen } = serverWith('0036000291452');
    const result = await fetchBarcodeFirstPage(client, BUSINESS, BRANCH, '036000291452');
    expect(seen.map((url) => url.searchParams.get('gtin'))).toEqual([
      '036000291452',
      '0036000291452',
    ]);
    expect(result.gtin).toBe('0036000291452');
    expect(result.page.items).toHaveLength(1);
  });

  it('F3.13-AC1 K1: 13 hane (0 ile) okunup ürün 12 haneyle kayıtlıysa da bulunur', async () => {
    const { client } = serverWith('036000291452');
    const result = await fetchBarcodeFirstPage(client, BUSINESS, BRANCH, '0036000291452');
    expect(result.gtin).toBe('036000291452');
    expect(result.page.items).toHaveLength(1);
  });

  it('F3.13-AC1 eşleşme yoksa boş sayfa ve okunan biçim; ekran "Məhsul tapılmadı" gösterir', async () => {
    const { client, seen } = serverWith(null);
    const result = await fetchBarcodeFirstPage(client, BUSINESS, BRANCH, '036000291452');
    expect(seen).toHaveLength(2);
    expect(result).toEqual({ gtin: '036000291452', page: { items: [], nextCursor: null } });
    expect(
      barcodeResultState({ loaded: true, isError: false, itemCount: 0, hasNextPage: false }),
    ).toBe('not_found');
  });

  it('F3.13-AC1 sunucu hatası kodla ekrana iner; ikinci biçim denenmez', async () => {
    const { client, seen } = serverWith(null, 403);
    const error = await fetchBarcodeFirstPage(client, BUSINESS, BRANCH, '036000291452').catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(BrowseError);
    expect((error as BrowseError).code).toBe('FORBIDDEN');
    expect(seen).toHaveLength(1);
    expect(
      barcodeResultState({ loaded: false, isError: true, itemCount: 0, hasNextPage: false }),
    ).toBe('error');
  });

  it('F3.13-ST barkod ekran durumları: yükleniyor, liste (devam varsa boş sayfa ≠ bulunamadı)', () => {
    expect(
      barcodeResultState({ loaded: false, isError: false, itemCount: 0, hasNextPage: false }),
    ).toBe('loading');
    expect(
      barcodeResultState({ loaded: true, isError: false, itemCount: 2, hasNextPage: false }),
    ).toBe('list');
    expect(
      barcodeResultState({ loaded: true, isError: false, itemCount: 0, hasNextPage: true }),
    ).toBe('list');
  });

  it('F3.13-ST kamera izni: bilinmiyor, verildi, sorulabilir, kalıcı reddedildi', () => {
    expect(cameraAccess(null)).toBe('checking');
    expect(cameraAccess({ granted: true, canAskAgain: true })).toBe('granted');
    expect(cameraAccess({ granted: false, canAskAgain: true })).toBe('ask');
    expect(cameraAccess({ granted: false, canAskAgain: false })).toBe('blocked');
  });
});
