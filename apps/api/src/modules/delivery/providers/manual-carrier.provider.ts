// Dış kargo firması (F5.5, US-049): firma adı + takip no serbest metin; dış API ve takip bağlantısı
// yok (integrations §6). Teslimat `in_transit` doğar; "Teslim edildi"yi toptancı der.
import { DeliveryStateMachine } from '../delivery.state-machine';
import type { DeliveryProvider } from './delivery-provider';

export const manualCarrierProvider: DeliveryProvider = {
  code: 'manual_carrier',
  initialStatus: DeliveryStateMachine.initial.manual_carrier,
};
