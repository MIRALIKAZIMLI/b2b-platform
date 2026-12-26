import { SellerGate } from '../../src/features/deliveries/deliveries-route';
import { MyCashScreen } from '../../src/features/payments/my-cash-screen';

/** Kargocu "Üzerimdeki nakit" (US-051 AC2; F5.7b). */
export default function MyCashRoute() {
  return <SellerGate render={() => <MyCashScreen />} />;
}
