// Teslimat sağlayıcısı (integrations §6 MVP okuması; F5.1a). MVP'de dış API yok: arayüz + iki yerel
// sağlayıcı. `own_courier` (toptancının kargocusu) F5.1a'da, `manual_carrier` (firma + takip no) F5.5'te.
// Sağlayıcı yalnız teslimatın ilk durumunu ve atama kuralını taşır; yazım `DeliveryService`'te.
import type { DeliveryProviderCode } from '@b2b/shared';
import type { DeliveryInitial } from '../delivery.state-machine';

export interface DeliveryProvider {
  readonly code: DeliveryProviderCode;
  /** Teslimat oluşunca ilk durum (state-machines §4). */
  readonly initialStatus: DeliveryInitial;
}
