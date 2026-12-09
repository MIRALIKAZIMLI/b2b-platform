import { Suspense } from 'react';
import { OrdersPage } from '../../../../../features/orders/orders-page';

/** buyer: sipariş listesi (US-043, US-048 liste; F4.6b). `?tab=` için Suspense gerekir. */
export default function BuyerOrdersRoute() {
  return (
    <Suspense>
      <OrdersPage side="buyer" />
    </Suspense>
  );
}
