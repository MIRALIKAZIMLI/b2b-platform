// Şube sepeti (F4.1a, US-040; openapi `GET /api/v1/cart`, `PUT /api/v1/cart/items`, `Cart`).
// İstek şeması API'de doğrulanır; web (F4.1b) ve mobil (F4.1c) aynı türleri kullanır.
// Miktar `numeric(14,3)` metni; hesap binde bir tamsayıyla (number yok, coding-guidelines §4.4).
import { z } from 'zod';
import type { MoneyView, ResolvedPriceView } from './pricing';

/** Sepet miktarı: en çok 11 tam + 3 ondalık hane, negatif değil (0 = kalemi sil). */
export const CART_QTY_PATTERN = /^\d{1,11}(\.\d{1,3})?$/;

const uuid = z.uuid();

export const cartQuerySchema = z.strictObject({ branchId: uuid });
export type CartQuery = z.infer<typeof cartQuerySchema>;

export const cartItemPutSchema = z.strictObject({
  branchId: uuid,
  packagingId: uuid,
  qty: z.string().regex(CART_QTY_PATTERN, 'invalid_qty'),
});
export type CartItemPut = z.infer<typeof cartItemPutSchema>;

export const CART_STATUSES = ['open', 'pending_approval'] as const;
export type CartStatus = (typeof CART_STATUSES)[number];

/**
 * Satırın durumu: `ok` sipariş edilebilir; `unavailable` artık alınamaz (görünmez: bağlantı bitti,
 * ürün arşivli, bölge dışı; V5); `no_price` fiyat yok veya 0 (S1 = B); `blocked_by_stock` stokta yok.
 */
export const CART_LINE_STATUSES = ['ok', 'unavailable', 'no_price', 'blocked_by_stock'] as const;
export type CartLineStatus = (typeof CART_LINE_STATUSES)[number];

export interface CartAddedByView {
  readonly userId: string;
  readonly name: string;
}

export interface CartLineView {
  readonly packagingId: string;
  /** Görünmeyen satırda null (ürün bilgisi sızmaz, R42). */
  readonly productId: string | null;
  readonly variantId: string | null;
  readonly name: string;
  readonly sku: string | null;
  readonly salesUnit: string | null;
  readonly minOrderQty: string | null;
  readonly orderMultiple: string | null;
  readonly qty: string;
  readonly status: CartLineStatus;
  readonly price: ResolvedPriceView;
  /** Satır tutarı (son birim fiyat × miktar, 2 hane); fiyatsız veya alınamaz satırda null. */
  readonly lineTotal: MoneyView | null;
  /** US-040 AC4: eklendiğinden / son değiştirildiğinden beri birim fiyat değişti. */
  readonly priceChanged: boolean;
  readonly previousUnitPrice: MoneyView | null;
  /** US-037 AC1: kademe indirimi bu miktarda uygulandı. */
  readonly tierApplied: boolean;
  /** S2 = A: miktarlı stokta istenen miktar satılabilirden fazla; satılabilir satış birimi. */
  readonly stockWarning: { readonly availableQty: string } | null;
  /** US-040 AC3: yalnız bu istekte yazılan satırda; istenen miktar geçerli kata yuvarlandı. */
  readonly qtyRounded: boolean;
  readonly requestedQty: string | null;
  readonly addedBy: CartAddedByView;
}

export interface CartGroupView {
  readonly sellerId: string;
  readonly sellerName: string;
  readonly connectionActive: boolean;
  /** Satıcının para birimi; yoksa null ve tutarlar null. */
  readonly currency: string | null;
  /** İndirimler sonrası KDV hariç ara toplam. */
  readonly subtotal: MoneyView | null;
  readonly vatTotal: MoneyView | null;
  /** İndirimler sonrası KDV dahil ödenecek toplam (S5 = A en az tutar bununla karşılaştırılır). */
  readonly total: MoneyView | null;
  readonly minOrderAmount: MoneyView | null;
  readonly belowMinimum: boolean;
  readonly creditLimit: MoneyView | null;
  /** S4 = A: grup toplamı kredi limitini aşıyor (yalnız uyarı). */
  readonly creditLimitWarning: boolean;
  readonly items: readonly CartLineView[];
}

export interface CartView {
  readonly branchId: string;
  readonly status: CartStatus;
  /**
   * F4.2a: gönderilecek grupların toplamı şube onay kuralına göre onaya düşüyor mu (onay bekleyen
   * sepette `true`). Çağıranın kendi onay yetkisi (K1 = A) burada hesaba katılmaz.
   */
  readonly approvalRequired: boolean;
  /** F4.2a: onaya gönderen (yalnız `pending_approval`'da dolu). */
  readonly submittedBy: { readonly userId: string; readonly name: string } | null;
  readonly submittedAt: string | null;
  /** F4.2a (US-041 AC3): şube admininin geri gönderme notu; sepet yeniden gönderilince silinir. */
  readonly returnNote: string | null;
  readonly groups: readonly CartGroupView[];
}

const QTY_SCALE = 1000n;

function toMilli(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * QTY_SCALE + BigInt(fraction.padEnd(3, '0').slice(0, 3));
}

function fromMilli(value: bigint): string {
  const whole = value / QTY_SCALE;
  const fraction = (value % QTY_SCALE).toString().padStart(3, '0').replace(/0+$/, '');
  return `${whole.toString()}${fraction === '' ? '' : `.${fraction}`}`;
}

export interface CartQtyRule {
  readonly minOrderQty: string;
  readonly orderMultiple: string;
}

export interface RoundedCartQty {
  /** Yazılacak miktar (sadeleşmiş metin). */
  readonly qty: string;
  /** İstenen miktardan farklı mı (US-040 AC3 işareti). */
  readonly rounded: boolean;
}

/**
 * US-040 AC3 / V1: miktar en yakın sipariş katına yuvarlanır; eşitlikte yukarı; en az sipariş
 * miktarının altına inmez. `qty` > 0 ve `CART_QTY_PATTERN`'e uygun olmalı (0 = silme, burada değil).
 * Katlar satış biriminde; ondalığa izin vermeyen birimde kat ve en az miktar zaten tam sayıdır (F3.3a K4).
 */
export function roundCartQty(qty: string, rule: CartQtyRule): RoundedCartQty {
  const requested = toMilli(qty);
  const multiple = toMilli(rule.orderMultiple);
  const minimum = toMilli(rule.minOrderQty);
  let result = requested;
  if (multiple > 0n) {
    const lower = (requested / multiple) * multiple;
    const upper = lower === requested ? lower : lower + multiple;
    result = requested - lower < upper - requested ? lower : upper;
  }
  if (result < minimum) result = minimum;
  return { qty: fromMilli(result), rounded: result !== requested };
}

/** Miktar metnini sadeleştirir ("24.000" → "24"). */
export function cartQtyText(value: string): string {
  return fromMilli(toMilli(value));
}

/**
 * F4.1b: "+" / "−" düğmesinin yazacağı miktar (satış biriminde). Adım sipariş katıdır (kat yoksa 1).
 * "+": en az miktarın altındaysa en az miktara çıkar. "−": en az miktarın altına inerse `0` (satırı
 * sil). Sonuç sunucuda yine `roundCartQty` ile yuvarlanır; bu yalnız düğmenin önerisidir.
 */
export function stepCartQty(qty: string, rule: CartQtyRule, direction: 1 | -1): string {
  const current = toMilli(qty);
  const multiple = toMilli(rule.orderMultiple);
  const minimum = toMilli(rule.minOrderQty);
  const step = multiple > 0n ? multiple : QTY_SCALE;
  if (direction === 1) {
    const next = current + step;
    return fromMilli(next < minimum ? minimum : next);
  }
  const next = current - step;
  return fromMilli(next < minimum || next <= 0n ? 0n : next);
}

/**
 * F4.1b: kullanıcının yazdığı miktar metni → istek miktarı (virgül nokta sayılır, boşluk atılır).
 * `CART_QTY_PATTERN`'e uymuyorsa `null`.
 */
export function parseCartQtyInput(text: string): string | null {
  const value = text.replace(/\s/g, '').replace(',', '.');
  return CART_QTY_PATTERN.test(value) ? cartQtyText(value) : null;
}
