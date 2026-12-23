// Tekrar sipariş (F4.8, US-045 AC1). Sunucu, web ve mobil aynı kuralları kullanır: düğme kime
// görünür, yanıt biçimi, eklenemeyen gerekçesi → çeviri anahtarı ve özet. Görünürlük, stok, fiyat ve
// sepet sınırı yalnız sunucuda denetlenir; istemci yalnız sonucu gösterir.

/** openapi `ReorderResult.skipped[].reason`; sıra ekrandaki gerekçe sırasıdır. */
export const REORDER_SKIP_REASONS = [
  'not_available',
  'out_of_stock',
  'no_price',
  'cart_limit',
] as const;
export type ReorderSkipReason = (typeof REORDER_SKIP_REASONS)[number];

export interface ReorderAddedLine {
  readonly packagingId: string;
  readonly name: string;
  /** Sepetteki miktar (satış biriminde). */
  readonly qty: string;
  /** Bugünkü en az miktar / kata yuvarlandı. */
  readonly rounded: boolean;
  /** K2 = A: sepetteki miktar büyük olduğu için korundu. */
  readonly kept: boolean;
}

export interface ReorderSkippedLine {
  readonly packagingId: string;
  readonly name: string;
  readonly reason: ReorderSkipReason;
}

/** openapi `ReorderResult`. */
export interface ReorderResultView {
  readonly branchId: string;
  readonly added: readonly ReorderAddedLine[];
  readonly skipped: readonly ReorderSkippedLine[];
}

/**
 * Düğme yalnız perakendeci tarafında ve `cart.edit` izni olana (K3 = A: her durumdaki sipariş).
 * Kapsam (siparişin şubesi) sunucuda denetlenir.
 */
export function reorderVisible(
  side: 'seller' | 'buyer',
  permissions: readonly { readonly code: string }[],
): boolean {
  return side === 'buyer' && permissions.some((permission) => permission.code === 'cart.edit');
}

export interface ReorderSummary {
  /** Sepete yazılan veya sepette korunan kalem sayısı. */
  readonly addedCount: number;
  readonly roundedCount: number;
  /** Gerekçe sırasıyla eklenemeyenler (aynı gerekçede siparişin satır sırası). */
  readonly skipped: readonly { readonly name: string; readonly messageKey: string }[];
}

/** Sonuç panelinin özeti (web + mobil aynı). */
export function reorderSummary(result: ReorderResultView): ReorderSummary {
  const order = (reason: ReorderSkipReason) => REORDER_SKIP_REASONS.indexOf(reason);
  const skipped = result.skipped
    .map((line, index) => ({ line, index }))
    .sort((a, b) => order(a.line.reason) - order(b.line.reason) || a.index - b.index)
    .map(({ line }) => ({
      name: line.name === '' ? '—' : line.name,
      messageKey: `orders.reorder.reason.${line.reason}`,
    }));
  return {
    addedCount: result.added.length,
    roundedCount: result.added.filter((line) => line.rounded).length,
    skipped,
  };
}
