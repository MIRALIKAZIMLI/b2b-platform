// `OrderDeliveryCancelPort` (ADR-0025; c4 §3 madde 9; F5.2a, S2 = B). Toptancı `ready_to_ship` veya
// `shipped` siparişi iptal edince teslimat aynı işlemde `cancelled` olur. Arayüz `orders`'ta;
// uygulaması `delivery` modülünde (`OrderDeliveryCancelPortModule`, global). Bağımlılık yönü
// `delivery → orders` korunur: `orders` uygulamayı tanımaz.
import type { DeliveryProviderCode } from '@b2b/shared';
import type { Tx } from '../../core/db';

export interface OrderDeliveryState {
  /** Teslimat yoksa (ör. `approved` sipariş) undefined döner. */
  readonly deliveryId: string;
  /** F5.5 (K2 = A): dış kargoda (`manual_carrier`) `shipped` iptali deneme kaydı istemez. */
  readonly provider: DeliveryProviderCode;
  /** "Teslim edilemedi" kayıt sayısı (S2 = B: kendi kargocuda `shipped` iptalinin ön koşulu). */
  readonly attemptCount: number;
  /** Teslimatın kargocusunun kullanıcı kimliği (bildirim için; üye çıkarıldıysa null). */
  readonly courierUserId: string | null;
}

export interface OrderDeliveryCancelPort {
  /** Siparişin teslimatı `FOR UPDATE` (çağıran siparişi önce kilitledi: sipariş → teslimat). */
  lockForCancelTx(
    tx: Tx,
    input: { readonly sellerId: string; readonly orderId: string },
  ): Promise<OrderDeliveryState | undefined>;
  /** Teslimatı `cancelled` yapar (`DeliveryStateMachine` + `deliveries_guard`). Stoktan sonra çağrılır. */
  cancelTx(
    tx: Tx,
    input: { readonly sellerId: string; readonly deliveryId: string; readonly now: Date },
  ): Promise<void>;
}

/** DI belirteci (uygulama `delivery` modülünde). */
export const ORDER_DELIVERY_CANCEL_PORT = Symbol('ORDER_DELIVERY_CANCEL_PORT');
