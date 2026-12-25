// F4.3a-SM sipariş durum makinesi (state-machines §3, test-strategy §3.3; R45): tablodan üretilen
// test. Her izinli geçiş ve tarafı geçer; her izinsiz geçiş `INVALID_STATE_TRANSITION`.
import { ORDER_STATUSES, type OrderStatus } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../core/errors/domain-error';
import { type OrderActor, OrderStateMachine } from '../order.state-machine';

/** state-machines §3 geçiş tablosu ("Kim" sütunu; kargocu satıcı tarafının üyesidir). */
const TABLE: Readonly<Record<string, readonly OrderActor[]>> = {
  'submitted>approved': ['seller'],
  'submitted>rejected': ['seller'],
  'submitted>cancelled': ['buyer', 'system'],
  'approved>preparing': ['seller'],
  'approved>cancelled': ['seller'],
  'preparing>ready_to_ship': ['seller'],
  'preparing>cancelled': ['seller'],
  'ready_to_ship>shipped': ['seller'],
  // F5.2a (S2 = B): toptancı kargocu atanmış / teslim edilemeyen yoldaki siparişi iptal eder.
  'ready_to_ship>cancelled': ['seller'],
  'shipped>cancelled': ['seller'],
  'preparing>shipped': ['seller'],
  'shipped>delivered_pending_confirmation': ['seller'],
  'delivered_pending_confirmation>delivered': ['buyer', 'system'],
  'delivered_pending_confirmation>disputed': ['buyer'],
  'disputed>delivered': ['seller'],
};
const ACTORS: readonly OrderActor[] = ['buyer', 'seller', 'system'];

describe('F4.3a-SM OrderStateMachine', () => {
  const pairs = ORDER_STATUSES.flatMap((from) =>
    ORDER_STATUSES.filter((to) => to !== from).map(
      (to) => [from, to] as [OrderStatus, OrderStatus],
    ),
  );

  it('F4.3a-SM tabloda 15 geçiş + başlangıç (submitted) var', () => {
    expect(Object.keys(TABLE)).toHaveLength(15);
    expect(OrderStateMachine.initial).toBe('submitted');
  });

  it.each(pairs)('F4.3a-SM %s → %s tablo ile aynı', (from, to) => {
    const actors = TABLE[`${from}>${to}`] ?? [];
    expect(OrderStateMachine.canTransition(from, to)).toBe(actors.length > 0);
    for (const actor of ACTORS) {
      const allowed = actors.includes(actor);
      expect(OrderStateMachine.canTransition(from, to, actor)).toBe(allowed);
      if (allowed) {
        expect(() => {
          OrderStateMachine.assertTransition(from, to, actor);
        }).not.toThrow();
      } else {
        expect(() => {
          OrderStateMachine.assertTransition(from, to, actor);
        }).toThrow(DomainError);
      }
    }
  });

  it('F4.3a-SM bitiş durumlarından çıkış yok', () => {
    for (const end of ['delivered', 'rejected', 'cancelled'] as const) {
      for (const to of ORDER_STATUSES) {
        expect(OrderStateMachine.canTransition(end, to)).toBe(false);
      }
    }
  });

  it('F4.3a-SM izinsiz geçiş INVALID_STATE_TRANSITION kodunu taşır', () => {
    try {
      OrderStateMachine.assertTransition('submitted', 'shipped', 'seller');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('INVALID_STATE_TRANSITION');
    }
  });
});
