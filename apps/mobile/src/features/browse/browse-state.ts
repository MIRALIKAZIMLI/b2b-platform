// Mobil ürün ekranının saf kararları (F3.12c; US-032). React Native bileşenleri Node'da
// çalışmadığı için ekran durumu, sayfalama ve kart metinleri burada; `browse.test.ts` sınar.
// Süzgeç → sorgu, fiyat hatası ve fiyat gösterimi web ile ortak (`@b2b/shared` browse-view).
import type { StockDisplayState } from '@b2b/shared';
import type { BrowseOptions, BrowsePage, BrowseProduct } from './api';
import { BrowseError } from './api';

/** Seçili şube: kullanıcının seçtiği hâlâ listede değilse ilk aktif şube (fiyat şubeye bağlı). */
export function resolveBranch(
  branches: BrowseOptions['branches'],
  selected: string | undefined,
): string | undefined {
  if (selected !== undefined && branches.some((item) => item.id === selected)) return selected;
  return branches[0]?.id;
}

export type BrowseScreenState = 'loading' | 'options_error' | 'no_branch' | 'no_sellers' | 'list';

/** Seçenekler yüklendikten sonra hangi ekran: aktif şube yok / bağlı toptancı yok / liste. */
export function browseScreenState(input: {
  readonly options: BrowseOptions | undefined;
  readonly optionsError: boolean;
  readonly branchId: string | undefined;
}): BrowseScreenState {
  if (input.optionsError) return 'options_error';
  if (input.options === undefined) return 'loading';
  if (input.branchId === undefined) return 'no_branch';
  if (input.options.sellers.length === 0) return 'no_sellers';
  return 'list';
}

/**
 * Sonraki sayfa yalnız `nextCursor` ile (Müfettiş #95 notu): fiyat süzgecinde ve aramada sayfa
 * `limit`'ten kısa, hatta boş gelebilir; kısa sayfa "son sayfa" demek değildir.
 */
export function nextBrowseCursor(last: Pick<BrowsePage, 'nextCursor'>): string | undefined {
  return last.nextCursor ?? undefined;
}

export type BrowseFooter = 'none' | 'loading' | 'search_further';

/**
 * Liste altı: kartlar varken sonraki sayfa kaydırınca kendiliğinden gelir (yalnız gösterge);
 * hiç kart yokken devam varsa "Daha da axtar" düğmesi çıkar (boş sayfa ≠ son sayfa).
 */
export function browseFooter(input: {
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly itemCount: number;
  readonly loaded: boolean;
}): BrowseFooter {
  if (input.isFetchingNextPage) return 'loading';
  if (input.hasNextPage && input.loaded && input.itemCount === 0) return 'search_further';
  return 'none';
}

/** Kaydırma sonunda sonraki sayfa istenir mi (yalnız kart varken; boşta düğme var). */
export function shouldLoadMore(input: {
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly itemCount: number;
}): boolean {
  return input.hasNextPage && !input.isFetchingNextPage && input.itemCount > 0;
}

/** Toptancı çipine dokunuş: seçimi aç/kapat; sıra seçenek listesindeki sırayla aynı kalır. */
export function toggleSellerId(
  sellers: BrowseOptions['sellers'],
  selected: readonly string[],
  id: string,
): string[] {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return sellers.filter((seller) => next.has(seller.id)).map((seller) => seller.id);
}

/** Arama dizini geçici kapalı (503 `SEARCH_UNAVAILABLE`): uyarı gösterilir, liste aramasız sürer. */
export function isSearchUnavailable(error: unknown): boolean {
  return error instanceof BrowseError && error.code === 'SEARCH_UNAVAILABLE';
}

export function browseErrorCode(error: unknown): string {
  return error instanceof BrowseError ? error.code : 'INTERNAL_ERROR';
}

/** Kartın stok rozeti tonu; stok izlenmiyorsa rozet yok. */
export type StockTone = 'success' | 'warning' | 'muted';

export function stockTone(state: StockDisplayState): StockTone | null {
  switch (state) {
    case 'untracked':
      return null;
    case 'in_stock':
      return 'success';
    case 'low':
      return 'warning';
    case 'out_of_stock':
      return 'muted';
  }
}

/** Marka ve metin/sayı özellikleri tek satırda ("Marka · 1 L · Şüşə"). */
export function productMeta(item: Pick<BrowseProduct, 'brand' | 'attributes'>): string {
  const attributes = Object.values(item.attributes)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .map(String);
  return [item.brand, ...attributes].filter((part) => part !== null && part !== '').join(' · ');
}

/** En az sipariş yalnız 1'den farklıysa gösterilir. */
export function minOrderText(item: Pick<BrowseProduct, 'minOrderQty'>): string | null {
  return item.minOrderQty === '1' ? null : item.minOrderQty;
}

/** F3.14: sayfadaki bir ürünün (bütün çeşitleri) `isFavorite` değeri; iyimser güncelleme için. */
export function markFavorite(page: BrowsePage, productId: string, isFavorite: boolean): BrowsePage {
  return {
    ...page,
    items: page.items.map((item) =>
      item.productId === productId ? { ...item, isFavorite } : item,
    ),
  };
}

/**
 * F4.1c (Müfettiş #98/#99 notu): arama dizini kapalıyken (503) arama metni sorgudan düşer ve liste
 * gerçekten aramasız sürer. `searchOffFor` 503 alınan metindir; kullanıcı metni değiştirince arama
 * yeniden denenir.
 */
export function effectiveSearch(q: string, searchOffFor: string | null): string {
  return searchOffFor !== null && searchOffFor === q ? '' : q;
}

/**
 * F4.1c (Müfettiş #98/#99 notu): süzgeç değişirken önceki liste soluk kalır, ama şube değişince
 * kalmaz (eski şubenin fiyatı yeni şubede görünmesin). `previousKey` önceki sorgunun anahtarı
 * (`[..., params]`, son öğe sorgu parametreleri).
 */
export function keepPreviousForBranch(
  previousKey: readonly unknown[] | undefined,
  branchId: string | undefined,
): boolean {
  const previousParams = previousKey?.[previousKey.length - 1];
  return (
    typeof previousParams === 'object' &&
    previousParams !== null &&
    'branchId' in previousParams &&
    previousParams.branchId === branchId
  );
}
