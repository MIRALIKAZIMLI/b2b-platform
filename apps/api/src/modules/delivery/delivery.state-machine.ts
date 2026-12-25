// Teslimat durum makinesi (state-machines §4; F5.1a, R59). Teslimat durumu sipariş durumuyla aynı
// işlemde değişir (eşleşme tablosu §4); `deliveries_guard` ikinci savunmadır. Tablo F5.2a/F5.3a/F5.5
// geçişlerini de içerir (uçları kendi adımlarında gelir). Taraf: `seller` toptancının atayan üyesi
// (`delivery.assign`), `courier` toptancının kargocusu (`delivery.update_own`), `buyer` perakendeci,
// `system` otomatik onay.
import type { DeliveryStatus } from '@b2b/shared';
import { DomainError } from '../../core/errors/domain-error';

export type DeliveryActor = 'seller' | 'courier' | 'buyer' | 'system';

/** `[*] →` ilk durumlar: kargocu atandı (`own_courier`) / dış kargoya verildi (`manual_carrier`, F5.5). */
export type DeliveryInitial = 'assigned' | 'in_transit';

const TRANSITIONS: Readonly<
  Record<DeliveryStatus, Readonly<Partial<Record<DeliveryStatus, readonly DeliveryActor[]>>>>
> = {
  // V3: `assigned` iken kargocu değiştirilebilir (yeniden atama, aynı durum).
  // F5.2a (S2 = B): sipariş iptaliyle teslimat da `cancelled` (toptancı, aynı işlemde).
  assigned: { assigned: ['seller'], in_transit: ['courier'], cancelled: ['seller'] },
  // US-047 AC4 "teslim edilemedi" deneme kaydı durumu değiştirmez (F5.2a); manuel kargoda toptancı teslim eder (F5.5).
  // `in_transit → cancelled` yalnız deneme kaydından sonra (servis ve `deliveries_guard` denetler).
  in_transit: {
    in_transit: ['courier'],
    delivered_pending: ['courier', 'seller'],
    cancelled: ['seller'],
  },
  delivered_pending: { confirmed: ['buyer', 'system'], disputed: ['buyer'] },
  disputed: { resolved: ['seller'] },
  confirmed: {},
  resolved: {},
  cancelled: {},
};

export const DeliveryStateMachine = {
  initial: { own_courier: 'assigned', manual_carrier: 'in_transit' } as const satisfies Record<
    string,
    DeliveryInitial
  >,

  canTransition(from: DeliveryStatus, to: DeliveryStatus, actor?: DeliveryActor): boolean {
    const actors = TRANSITIONS[from][to];
    if (actors === undefined) return false;
    return actor === undefined || actors.includes(actor);
  },

  /** Tabloda olmayan geçiş veya yetkisiz taraf `409 INVALID_STATE_TRANSITION`. */
  assertTransition(from: DeliveryStatus, to: DeliveryStatus, actor: DeliveryActor): void {
    if (!this.canTransition(from, to, actor)) throw new DomainError('INVALID_STATE_TRANSITION');
  },
};
