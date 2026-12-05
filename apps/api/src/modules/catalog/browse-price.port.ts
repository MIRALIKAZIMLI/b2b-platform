// Katalogun fiyat portları (F3.12a). Bağımlılık yönü pricing → catalog (c4): catalog fiyat modülünü
// içe aktarmaz; uygulamayı pricing `CatalogPricingPortModule` ile sağlar (connections'taki
// `PRICE_LIST_ASSIGNMENT_PORT` kalıbı).
import type { ResolvedPriceView } from '@b2b/shared';
import type { Tx } from '../../core/db';

export interface BrowsePriceRequest {
  readonly packagingId: string;
  readonly sellerId: string;
  /**
   * F4.1a (V3, US-037 AC1): satış birimi cinsinden miktar; kademe bu miktarla seçilir. Verilmezse 1
   * (ürün listesi). Sonuç ambalaj kimliğiyle döner: aynı ambalaj bir istekte bir kez istenmeli.
   */
  readonly qty?: string;
}

/** Perakendecinin ürün listesi fiyatı: çağıran perakendeci bağlamındaki işlemde (DEFINER okuması). */
export interface BrowsePricePort {
  /**
   * Ambalaj başına çözülmüş fiyat (1 satış birimi, K2). `currencyBySeller`: satıcının para birimi
   * (`buyer_browse_sellers`); para birimi olmayan satıcının fiyatı `none`. F3.8: `branchId`
   * (çağıranın doğrulanmış aktif şubesi) verilirse şube fiyatı ve şube indirimi de uygulanır.
   * F4.1a (S1 = B): son fiyatı 0 olan ambalaj "fiyat yok" (`source: none`) döner. En çok 101
   * ambalaj (DEFINER sınırı); daha fazlası için çağıran parçalar.
   */
  buyerPricesTx(
    tx: Tx,
    requests: readonly BrowsePriceRequest[],
    currencyBySeller: ReadonlyMap<string, string>,
    now: Date,
    branchId?: string,
  ): Promise<Map<string, ResolvedPriceView>>;
}

export const BROWSE_PRICE_PORT = Symbol('BrowsePricePort');

/** Ürün görünürlüğündeki fiyat listesi kuralı: satıcının aktif listeleri (satıcı bağlamında). */
export interface ProductPriceListPort {
  activeListIdsTx(tx: Tx, sellerId: string, ids: readonly string[]): Promise<Set<string>>;
}

export const PRODUCT_PRICE_LIST_PORT = Symbol('ProductPriceListPort');
