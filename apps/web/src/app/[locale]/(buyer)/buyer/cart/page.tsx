import { Suspense } from 'react';
import { CartPage } from '../../../../../features/cart/cart-page';

/** buyer: şube sepeti, toptancıya göre gruplu (US-040, F4.1b). `?branch=` için Suspense gerekir. */
export default function BuyerCartRoute() {
  return (
    <Suspense>
      <CartPage />
    </Suspense>
  );
}
