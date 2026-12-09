import { OrdersRoute } from '../../src/features/orders/orders-route';

/** Toptancı ve perakendeci: sipariş listesi (US-043, US-048; F4.6c). Alan seçili işletmeden. */
export default function OrdersIndexRoute() {
  return <OrdersRoute screen="list" />;
}
