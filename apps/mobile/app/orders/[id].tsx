import { OrdersRoute } from '../../src/features/orders/orders-route';

/** Sipariş detayı; toptancıda onay / red / hazırlık (US-043 AC1–AC5; F4.6c). */
export default function OrderDetailRoute() {
  return <OrdersRoute screen="detail" />;
}
