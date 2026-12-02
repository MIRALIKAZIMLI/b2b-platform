// Barkodla ürün arama — saf kararlar (F3.13; US-033 AC1; K1 = A). Kamera bileşeni
// (`barcode-scanner.tsx`) yalnız okunan metni verir; GTIN'e çevirme, aday biçimler ve sunucuya
// soruş sırası burada, `barcode.test.ts` sınar. Eşleşme sunucuda tam eşitliktir
// (`buyer_visible_products`: varyant veya ambalaj barkodu); görünürlük ve fiyat sunucudadır.
import type { ApiClient } from '@b2b/api-client';
import { isValidGtin } from '@b2b/shared';
import { type BrowsePage, fetchBrowseProducts } from './api';

/**
 * Kameranın aradığı simgeler: tüketici birimi (EAN-13, EAN-8, UPC-A) ve koli (ITF-14).
 * QR ve diğerleri okunmaz; UPC-E (kısa ABD barkodu) kapsam dışı.
 */
export const SCANNABLE_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'itf14'] as const;

/** Okunan metin → GTIN; rakam dışı, uzunluğu veya kontrol hanesi yanlışsa `null`. */
export function scannedGtin(data: string): string | null {
  const value = data.trim();
  return isValidGtin(value) ? value : null;
}

/**
 * K1 = A: aynı ürün bazı telefonlarda 12 hane (UPC-A), bazılarında başına 0 eklenmiş 13 hane
 * (EAN-13) okunur. Önce okunan biçim, sonuç yoksa diğeri bir kez sorulur.
 */
export function gtinCandidates(gtin: string): string[] {
  if (gtin.length === 12) return [gtin, `0${gtin}`];
  if (gtin.length === 13 && gtin.startsWith('0')) return [gtin, gtin.slice(1)];
  return [gtin];
}

/** Barkod modunun ilk sayfası ve sonraki sayfalarda kullanılacak (eşleşen) biçim. */
export interface BarcodePage {
  readonly gtin: string;
  readonly page: BrowsePage;
}

/**
 * Barkod araması: yalnız şube + `gtin` (diğer süzgeçler ve arama yok sayılır; aksi hâlde
 * "bulunamadı" yanıltıcı olur). İlk biçim boş dönerse (devam yok) ikinci biçim denenir.
 */
export async function fetchBarcodeFirstPage(
  client: ApiClient,
  businessId: string,
  branchId: string,
  gtin: string,
): Promise<BarcodePage> {
  const candidates = gtinCandidates(gtin);
  let result: BarcodePage | undefined;
  for (const candidate of candidates) {
    const page = await fetchBrowseProducts(
      client,
      businessId,
      { branchId, gtin: candidate },
      undefined,
    );
    result = { gtin: candidate, page };
    if (page.items.length > 0 || page.nextCursor !== null) return result;
  }
  // Hiçbiri eşleşmedi: ilk (okunan) biçim gösterilir.
  return { gtin, page: result?.page ?? { items: [], nextCursor: null } };
}

export type BarcodeResultState = 'loading' | 'error' | 'not_found' | 'list';

/** Barkod modunda ekran: yükleniyor / hata / "Məhsul tapılmadı" / liste. */
export function barcodeResultState(input: {
  readonly loaded: boolean;
  readonly isError: boolean;
  readonly itemCount: number;
  readonly hasNextPage: boolean;
}): BarcodeResultState {
  if (input.isError) return 'error';
  if (!input.loaded) return 'loading';
  if (input.itemCount === 0 && !input.hasNextPage) return 'not_found';
  return 'list';
}

export type CameraAccess = 'checking' | 'granted' | 'ask' | 'blocked';

/**
 * Kamera izni: bilinmiyor → bekle; verildi → kamera; sorulabilir → "İcazə ver";
 * kalıcı reddedildi → telefon ayarlarına yönlendir.
 */
export function cameraAccess(
  permission: { readonly granted: boolean; readonly canAskAgain: boolean } | null,
): CameraAccess {
  if (permission === null) return 'checking';
  if (permission.granted) return 'granted';
  return permission.canAskAgain ? 'ask' : 'blocked';
}
