// Mobil sepetin saf kararları (F4.1c; US-040; S1 = B, S2 = A, S7 = A). React Native bileşenleri
// Node'da çalışmadığı için ekran durumu, düğme kilitleri ve satır bekleme kümesi burada;
// `cart.test.ts` sınar. Tutar, KDV, en az tutar ve kredi limiti uyarısı yalnız sunucudan gelir.
import type { CartQtyRule } from '@b2b/shared';
import type { BrowseProduct } from '../browse/api';
import { type Cart, CartError, type CartLine } from './api';

/** Sepet yalnız `cart.edit` izninde (S7 = A: perakendeci İşletme Admini her şubede). */
export function canEditCart(permissions: readonly { readonly code: string }[]): boolean {
  return permissions.some((permission) => permission.code === 'cart.edit');
}

/** Sepetteki satır sayısı (ürün ekranındaki sepet düğmesinin rozeti). */
export function cartLineCount(cart: Cart | undefined): number {
  return (cart?.groups ?? []).reduce((sum, group) => sum + group.items.length, 0);
}

/** Ambalaj → sepetteki miktar (ürün kartındaki "+ / −" için). */
export function cartQtyByPackaging(cart: Cart | undefined): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const group of cart?.groups ?? []) {
    for (const line of group.items) map.set(line.packagingId, line.qty);
  }
  return map;
}

export type AddBlockReason = 'pending_approval' | 'no_price' | 'out_of_stock';

/**
 * Ürün kartında ekleme / artırma neden kapalı? Onay bekleyen sepet salt okunurdur (Müfettiş #107
 * notu: düğme kapanmalı); fiyatı olmayan (S1 = B) ve stokta olmayan ürün eklenemez.
 */
export function addBlockReason(
  item: Pick<BrowseProduct, 'price' | 'stock'>,
  cart: Pick<Cart, 'status'>,
): AddBlockReason | null {
  if (cart.status !== 'open') return 'pending_approval';
  if (item.price.finalUnitPrice === null) return 'no_price';
  if (item.stock.state === 'out_of_stock') return 'out_of_stock';
  return null;
}

/** Satırın miktar kuralı; alınamaz satırda kural `null` gelir (yalnız silme / azaltma). */
export function lineRule(line: Pick<CartLine, 'minOrderQty' | 'orderMultiple'>): CartQtyRule {
  return line.minOrderQty !== null && line.orderMultiple !== null
    ? { minOrderQty: line.minOrderQty, orderMultiple: line.orderMultiple }
    : { minOrderQty: '0', orderMultiple: '1' };
}

/** Hata kodu (`CartError` ya da ürün ekranının `BrowseError`'u; ikisi de `code` taşır). */
export function cartErrorCode(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'INTERNAL_ERROR';
}

/**
 * Erişim yok: izin yok (403) veya şube kullanıcının kapsamında değil (404; openapi `GET /cart`).
 * Müfettiş #107 notu: izinsiz kullanıcıya genel hata değil, anlamlı durum gösterilir.
 */
export function isCartNoAccess(error: unknown): boolean {
  return error instanceof CartError && (error.status === 403 || error.status === 404);
}

export type CartScreenState = 'no_access' | 'loading' | 'error' | 'no_branch' | 'empty' | 'list';

export function cartScreenState(input: {
  readonly canEdit: boolean;
  readonly optionsLoaded: boolean;
  readonly optionsError: boolean;
  readonly branchId: string | undefined;
  readonly cart: Cart | undefined;
  readonly cartError: unknown;
}): CartScreenState {
  if (!input.canEdit) return 'no_access';
  if (input.optionsError) return 'error';
  if (!input.optionsLoaded) return 'loading';
  if (input.branchId === undefined) return 'no_branch';
  if (input.cartError !== null && input.cartError !== undefined) {
    return isCartNoAccess(input.cartError) ? 'no_access' : 'error';
  }
  if (input.cart === undefined) return 'loading';
  return input.cart.groups.length === 0 ? 'empty' : 'list';
}

/** Uyarılı grup sayısı (özet kartı): en az tutar, kredi limiti veya bağlantı bitmiş. */
export function cartWarningCount(cart: Cart): number {
  return cart.groups.filter(
    (group) => group.belowMinimum || group.creditLimitWarning || !group.connectionActive,
  ).length;
}

/**
 * Satır bazlı bekleme (Müfettiş #107 notu): aynı anda birden çok satırın isteği sürebilir; her
 * ambalaj kendi göstergesini taşır. Değişmez küme / sözlük güncellemeleri.
 */
export function withPending(
  set: ReadonlySet<string>,
  packagingId: string,
  on: boolean,
): ReadonlySet<string> {
  const next = new Set(set);
  if (on) next.add(packagingId);
  else next.delete(packagingId);
  return next;
}

export function withLineError(
  map: ReadonlyMap<string, string>,
  packagingId: string,
  code: string | null,
): ReadonlyMap<string, string> {
  const next = new Map(map);
  if (code === null) next.delete(packagingId);
  else next.set(packagingId, code);
  return next;
}
