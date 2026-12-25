import type { DeliveryProviderCode } from '@b2b/shared';
import type { DeliveryProvider } from './delivery-provider';
import { manualCarrierProvider } from './manual-carrier.provider';
import { ownCourierProvider } from './own-courier.provider';

export type { DeliveryProvider } from './delivery-provider';

/** Kullanılabilir sağlayıcılar (F5.1a `own_courier`, F5.5 `manual_carrier`). */
const PROVIDERS: Partial<Record<DeliveryProviderCode, DeliveryProvider>> = {
  own_courier: ownCourierProvider,
  manual_carrier: manualCarrierProvider,
};

export function deliveryProvider(code: DeliveryProviderCode): DeliveryProvider | undefined {
  return PROVIDERS[code];
}
