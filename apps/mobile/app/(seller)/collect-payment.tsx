import { SellerGate } from '../../src/features/deliveries/deliveries-route';
import { CollectPaymentScreen } from '../../src/features/payments/collect-payment-screen';

/** Temsilci "Tahsilat gir" ve "Girdiğim tahsilatlar" (US-051 AC4; F5.7b). */
export default function CollectPaymentRoute() {
  return <SellerGate render={() => <CollectPaymentScreen />} />;
}
