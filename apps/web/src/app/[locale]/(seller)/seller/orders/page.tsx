import { Suspense } from 'react';
import { OrdersPage } from '../../../../../features/orders/orders-page';

/** seller: sipariş listesi (US-043, US-048 liste; F4.6b). `?tab=` için Suspense gerekir. */
export default function SellerOrdersRoute() {
  return (
    <Suspense>
      <OrdersPage side="seller" />
    </Suspense>
  );
}
