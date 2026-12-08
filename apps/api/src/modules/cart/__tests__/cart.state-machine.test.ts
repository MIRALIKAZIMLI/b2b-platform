// F4.2a-SM: sepet durum makinesi state-machines §6 tablosuyla birebir (önce test).
import { CART_STATUSES, type CartStatus } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../core/errors/domain-error';
import { type CartEvent, CartStateMachine } from '../cart.state-machine';

const EVENTS: readonly CartEvent[] = ['send', 'request_approval', 'approve', 'return'];

// state-machines §6: open → pending_approval (onaya gönder); pending_approval → open (geri gönder,
// onayla ve gönder); open → open (onay gerekmiyorsa doğrudan gönder).
const ALLOWED: ReadonlyMap<string, CartStatus> = new Map([
  ['open:send', 'open'],
  ['open:request_approval', 'pending_approval'],
  ['pending_approval:approve', 'open'],
  ['pending_approval:return', 'open'],
]);

describe('F4.2a-SM sepet durum makinesi', () => {
  it('F4.2a-SM başlangıç open', () => {
    expect(CartStateMachine.initial).toBe('open');
  });

  for (const from of CART_STATUSES) {
    for (const event of EVENTS) {
      const expected = ALLOWED.get(`${from}:${event}`);
      if (expected === undefined) {
        it(`F4.2a-SM ${from} + ${event} → INVALID_STATE_TRANSITION`, () => {
          expect(() => CartStateMachine.transition(from, event)).toThrow(DomainError);
          try {
            CartStateMachine.transition(from, event);
          } catch (error) {
            expect((error as DomainError).code).toBe('INVALID_STATE_TRANSITION');
          }
        });
      } else {
        it(`F4.2a-SM ${from} + ${event} → ${expected}`, () => {
          expect(CartStateMachine.transition(from, event)).toBe(expected);
        });
      }
    }
  }
});
