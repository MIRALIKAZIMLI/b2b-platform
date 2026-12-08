// Sepet tutarları (F4.1a; US-040 AC2; S4 = A, S5 = A; V4). Saf fonksiyonlar, yalnız `core/money`.
// Satır tutarı = son birim fiyat × miktar, 2 hane yarım yukarı (R46 ile aynı kural). Fiyat listesi
// KDV dahilse satır tutarı brüttür, KDV ayrıştırılır; hariçse KDV satır tutarına eklenir. Grup
// toplamları satırlardan toplanır; istemciden toplam alınmaz.
import { add, compare, fromDecimalString, type Money, ZERO } from '../../core/money';

// Satır ve grup tutarı kuralı siparişle ortak (F4.4a kısmi onay aynı kuralla yeniden hesaplar).
export {
  type GroupTotals,
  type LineAmounts,
  lineAmounts,
  type LinePriceInput,
  moneyText,
  sumLines,
} from '../orders';

/** S5 = A: KDV dahil grup toplamı en az sipariş tutarından küçükse uyarı (eşitlik geçer). */
export function isBelowMinimum(total: Money, minOrderAmount: string | null): boolean {
  if (minOrderAmount === null) return false;
  return compare(total, fromDecimalString(minOrderAmount)) < 0;
}

/**
 * S4 = A: grup toplamı kredi limitini aşarsa uyarı (eşitlik uyarmaz; yalnız uyarı, gönderimi
 * engellemez). F4.3a açık siparişleri, F5.6 cari bakiyeyi ekler (`committed`).
 */
export function exceedsCreditLimit(
  total: Money,
  creditLimit: string | null,
  committed: Money = ZERO,
): boolean {
  if (creditLimit === null) return false;
  return compare(add(total, committed), fromDecimalString(creditLimit)) > 0;
}
