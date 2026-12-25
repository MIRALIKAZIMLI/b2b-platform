import { useLocalSearchParams } from 'expo-router';
import { DeliveryActionRoute } from '../../../src/features/deliveries/deliveries-route';

/** Kargocu: "Teslim ettim" / "Teslim edilemedi" (US-047, F5.2b). */
export default function DeliveryActionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DeliveryActionRoute deliveryId={typeof id === 'string' ? id : ''} />;
}
