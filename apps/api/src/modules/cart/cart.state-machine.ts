// Sepet durum makinesi (state-machines §6; F4.2a, US-041). `carts.status` yalnız buradan
// denetlenerek değişir. Olaylar: `send` onay gerekmeyen doğrudan gönderim (sepet `open` kalır,
// gönderilen kalemler silinir), `request_approval` onaya gönder, `approve` şube admini onaylar ve
// gönderir, `return` şube admini notla geri gönderir.
import type { CartStatus } from '@b2b/shared';
import { DomainError } from '../../core/errors/domain-error';

export type CartEvent = 'send' | 'request_approval' | 'approve' | 'return';

const TRANSITIONS: Readonly<Record<CartStatus, Readonly<Partial<Record<CartEvent, CartStatus>>>>> =
  {
    open: { send: 'open', request_approval: 'pending_approval' },
    pending_approval: { approve: 'open', return: 'open' },
  };

export const CartStateMachine = {
  initial: 'open' as const satisfies CartStatus,

  next(from: CartStatus, event: CartEvent): CartStatus | undefined {
    return TRANSITIONS[from][event];
  },

  /** Tabloda olmayan olay `409 INVALID_STATE_TRANSITION`; hedef durumu döner. */
  transition(from: CartStatus, event: CartEvent): CartStatus {
    const to = this.next(from, event);
    if (to === undefined) throw new DomainError('INVALID_STATE_TRANSITION');
    return to;
  },
};
