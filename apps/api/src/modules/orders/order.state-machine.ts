// Sipariş durum makinesi (state-machines §3; F4.3a, R45). Durum değişikliği yalnız buradan
// denetlenir; `orders_guard` / `order_status_history_guard` tetikleyicileri ikinci savunmadır. Tablo
// F5 geçişlerini de içerir (uçları kendi adımlarında gelir). Taraf: `buyer` perakendeci, `seller`
// toptancı (kargocu da toptancının üyesidir), `system` worker / bağlantı iptali / otomatik onay.
import type { OrderStatus } from '@b2b/shared';
import { DomainError } from '../../core/errors/domain-error';

export type OrderActor = 'buyer' | 'seller' | 'system';

const TRANSITIONS: Readonly<
  Record<OrderStatus, Readonly<Partial<Record<OrderStatus, readonly OrderActor[]>>>>
> = {
  submitted: { approved: ['seller'], rejected: ['seller'], cancelled: ['buyer', 'system'] },
  approved: { preparing: ['seller'], cancelled: ['seller'] },
  preparing: { ready_to_ship: ['seller'], shipped: ['seller'], cancelled: ['seller'] },
  // F5.2a (S2 = B): toptancı kargocu atanmış / teslim edilemeyen yoldaki siparişi iptal eder
  // (`shipped` iptali yalnız deneme kaydı varsa; servis ve `orders_guard` denetler).
  ready_to_ship: { shipped: ['seller'], cancelled: ['seller'] },
  shipped: { delivered_pending_confirmation: ['seller'], cancelled: ['seller'] },
  delivered_pending_confirmation: { delivered: ['buyer', 'system'], disputed: ['buyer'] },
  disputed: { delivered: ['seller'] },
  delivered: {},
  rejected: {},
  cancelled: {},
};

export const OrderStateMachine = {
  /** `[*] → submitted`: sipariş yalnız sepet bölünmesiyle (`CartService.submit`) doğar. */
  initial: 'submitted' as const satisfies OrderStatus,

  canTransition(from: OrderStatus, to: OrderStatus, actor?: OrderActor): boolean {
    const actors = TRANSITIONS[from][to];
    if (actors === undefined) return false;
    return actor === undefined || actors.includes(actor);
  },

  /** F4.6a: geçişi yapabilen kişi tarafı (`system` dışı); tabloda yoksa undefined. */
  personActor(from: OrderStatus, to: OrderStatus): Exclude<OrderActor, 'system'> | undefined {
    return TRANSITIONS[from][to]?.find(
      (actor): actor is Exclude<OrderActor, 'system'> => actor !== 'system',
    );
  },

  /** Tabloda olmayan geçiş veya yetkisiz taraf `409 INVALID_STATE_TRANSITION`. */
  assertTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor): void {
    if (!this.canTransition(from, to, actor)) throw new DomainError('INVALID_STATE_TRANSITION');
  },
};
