// Sipariş taslağı (F4.3a, US-042 AC2): sepet modülü fiyatı ve tutarları hesaplar (`cart-totals.ts`,
// `PriceResolver` çıktısı), sipariş modülü yalnız yazar. Tutarlar `numeric` metni (number yok).
import type { OrderPriceSource } from '@b2b/shared';

export interface OrderDraftItem {
  readonly variantId: string;
  readonly packagingId: string;
  /** Ürün adı tüm dillerde. */
  readonly nameSnapshot: Readonly<Record<string, string>>;
  readonly unitCode: string;
  readonly baseQtyPerUnit: string;
  readonly qtyOrdered: string;
  /** İndirimler sonrası birim fiyat (4 hane). */
  readonly unitPrice: string;
  /** İndirimler öncesi birim fiyat (4 hane). */
  readonly baseUnitPrice: string;
  readonly priceSource: OrderPriceSource;
  readonly tierDiscountPct: string;
  readonly branchDiscountPct: string;
  /** Satır tutarı (2 hane; fiyat listesinin KDV dahil/hariç bakışında). */
  readonly lineTotal: string;
  readonly vatRate: string;
  readonly vatIncluded: boolean;
}

export interface OrderDraft {
  readonly sellerId: string;
  readonly currencyCode: string;
  readonly vatIncluded: boolean;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  readonly items: readonly OrderDraftItem[];
}

/** 🔒 Teslim bilgisi (K2 = A): şube adresi ve konumu + gönderen kullanıcının adı ve telefonu. */
export interface DeliverySnapshot {
  readonly branchName: string;
  readonly addressLine: string;
  readonly regionId: string | null;
  readonly geoLat: string | null;
  readonly geoLng: string | null;
  readonly contactName: string;
  readonly contactPhone: string;
}

export interface OrderCreationContext {
  readonly buyerId: string;
  readonly branchId: string;
  readonly cartId: string;
  /** İşlemi yapan (durum geçmişinin aktörü): doğrudan gönderen ya da onaylayan şube admini. */
  readonly userId: string;
  /**
   * F4.2b K1 = A: siparişin gönderen kullanıcısı. Onaylanan sepette onaya gönderen çalışan,
   * doğrudan gönderimde gönderenin kendisi.
   */
  readonly submittedByUserId: string;
  /** Şube onayını veren (onaylanan sepet ve onaylayıcının kendi gönderimi, K1 = A); yoksa null. */
  readonly branchApprovedByUserId: string | null;
  readonly languageCode: string;
  readonly deliverySnapshot: DeliverySnapshot;
  readonly now: Date;
}

export interface CreatedOrder {
  readonly id: string;
  readonly number: string;
  readonly sellerId: string;
  readonly total: string;
  readonly currencyCode: string;
}
