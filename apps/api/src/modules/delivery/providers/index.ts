import type { DeliveryProviderCode } from '@b2b/shared';
import type { DeliveryProvider } from './delivery-provider';
import { ownCourierProvider } from './own-courier.provider';

export type { DeliveryProvider } from './delivery-provider';

/** Kullanılabilir sağlayıcılar; `manual_carrier` F5.5'te eklenir (o zamana dek `422`). */
const PROVIDERS: Partial<Record<DeliveryProviderCode, DeliveryProvider>> = {
  own_courier: ownCourierProvider,
};

export function deliveryProvider(code: DeliveryProviderCode): DeliveryProvider | undefined {
  return PROVIDERS[code];
}
