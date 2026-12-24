// Toptancının kendi kargocusu (S7 = A: kargocu her zaman toptancının ekibinde; V2 izin `delivery.update_own`).
import { DeliveryStateMachine } from '../delivery.state-machine';
import type { DeliveryProvider } from './delivery-provider';

export const ownCourierProvider: DeliveryProvider = {
  code: 'own_courier',
  initialStatus: DeliveryStateMachine.initial.own_courier,
};
