// F5.1a-AC5 teslimat durum makinesi (state-machines §4, test-strategy §3.3; R59): tablodan üretilen
// test. Her izinli geçiş ve tarafı geçer; her izinsiz geçiş `INVALID_STATE_TRANSITION`. Sipariş
// tarafındaki yeni geçişler (`preparing → ready_to_ship`, `ready_to_ship → shipped`) F4.3a-SM tablo
// testinde; burada F5.1a'nın kullandığı çiftler ayrıca sınanır.
import { DELIVERY_STATUSES, type DeliveryStatus } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../core/errors/domain-error';
import { OrderStateMachine } from '../../orders';
import { type DeliveryActor, DeliveryStateMachine } from '../delivery.state-machine';
import { deliveryProvider } from '../providers';

/** state-machines §4 geçiş tablosu (+ V3 yeniden atama, US-047 AC4 deneme kaydı). */
const TABLE: Readonly<Record<string, readonly DeliveryActor[]>> = {
  'assigned>assigned': ['seller'],
  'assigned>in_transit': ['courier'],
  'in_transit>in_transit': ['courier'],
  'in_transit>delivered_pending': ['courier', 'seller'],
  'delivered_pending>confirmed': ['buyer', 'system'],
  'delivered_pending>disputed': ['buyer'],
  'disputed>resolved': ['seller'],
  // F5.2a (S2 = B): sipariş iptaliyle teslimat da iptal (toptancı, aynı işlemde).
  'assigned>cancelled': ['seller'],
  'in_transit>cancelled': ['seller'],
};
const ACTORS: readonly DeliveryActor[] = ['seller', 'courier', 'buyer', 'system'];

describe('F5.1a-AC5 DeliveryStateMachine', () => {
  const pairs = DELIVERY_STATUSES.flatMap((from) =>
    DELIVERY_STATUSES.map((to) => [from, to] as [DeliveryStatus, DeliveryStatus]),
  );

  it('F5.1a-AC5 tabloda 9 geçiş; ilk durum own_courier assigned, manual_carrier in_transit', () => {
    expect(Object.keys(TABLE)).toHaveLength(9);
    expect(DeliveryStateMachine.initial).toEqual({
      own_courier: 'assigned',
      manual_carrier: 'in_transit',
    });
    expect(deliveryProvider('own_courier')?.initialStatus).toBe('assigned');
    // F5.5: dış kargo sağlayıcısı eklendi (ilk durum in_transit).
    expect(deliveryProvider('manual_carrier')?.initialStatus).toBe('in_transit');
  });

  it.each(pairs)('F5.1a-AC5 %s → %s tablo ile aynı', (from, to) => {
    const actors = TABLE[`${from}>${to}`] ?? [];
    expect(DeliveryStateMachine.canTransition(from, to)).toBe(actors.length > 0);
    for (const actor of ACTORS) {
      const allowed = actors.includes(actor);
      expect(DeliveryStateMachine.canTransition(from, to, actor)).toBe(allowed);
      if (allowed) {
        expect(() => {
          DeliveryStateMachine.assertTransition(from, to, actor);
        }).not.toThrow();
      } else {
        expect(() => {
          DeliveryStateMachine.assertTransition(from, to, actor);
        }).toThrow(DomainError);
      }
    }
  });

  it('F5.1a-AC5 bitiş durumlarından çıkış yok; izinsiz geçiş INVALID_STATE_TRANSITION', () => {
    for (const end of ['confirmed', 'resolved', 'cancelled'] as const) {
      for (const to of DELIVERY_STATUSES) {
        expect(DeliveryStateMachine.canTransition(end, to)).toBe(false);
      }
    }
    try {
      DeliveryStateMachine.assertTransition('in_transit', 'assigned', 'seller');
      expect.unreachable();
    } catch (error) {
      expect((error as DomainError).code).toBe('INVALID_STATE_TRANSITION');
    }
  });

  it('F5.1a-AC5 F5.1a sipariş geçişleri: yalnız preparing → ready_to_ship ve ready_to_ship → shipped (satıcı tarafı)', () => {
    expect(OrderStateMachine.canTransition('preparing', 'ready_to_ship', 'seller')).toBe(true);
    expect(OrderStateMachine.canTransition('ready_to_ship', 'shipped', 'seller')).toBe(true);
    for (const from of ['submitted', 'approved', 'shipped', 'cancelled'] as const) {
      expect(() => {
        OrderStateMachine.assertTransition(from, 'ready_to_ship', 'seller');
      }).toThrow(DomainError);
    }
    for (const actor of ['buyer', 'system'] as const) {
      expect(OrderStateMachine.canTransition('preparing', 'ready_to_ship', actor)).toBe(false);
      expect(OrderStateMachine.canTransition('ready_to_ship', 'shipped', actor)).toBe(false);
    }
    // F5.2a (S2 = B): kargocu atanmış sipariş artık toptancı tarafından iptal edilebilir (yalnız satıcı).
    expect(OrderStateMachine.canTransition('ready_to_ship', 'cancelled', 'seller')).toBe(true);
    expect(OrderStateMachine.canTransition('ready_to_ship', 'cancelled', 'buyer')).toBe(false);
  });

  it('F5.5-AC4 dış kargo: ilk durum in_transit; preparing → shipped ve in_transit → delivered_pending satıcı tarafı; in_transit → cancelled satıcı', () => {
    expect(DeliveryStateMachine.initial.manual_carrier).toBe('in_transit');
    expect(OrderStateMachine.canTransition('preparing', 'shipped', 'seller')).toBe(true);
    expect(OrderStateMachine.canTransition('preparing', 'shipped', 'buyer')).toBe(false);
    expect(DeliveryStateMachine.canTransition('in_transit', 'delivered_pending', 'seller')).toBe(
      true,
    );
    expect(DeliveryStateMachine.canTransition('in_transit', 'delivered_pending', 'buyer')).toBe(
      false,
    );
    expect(
      DeliveryStateMachine.canTransition('delivered_pending', 'delivered_pending', 'seller'),
    ).toBe(false);
    expect(DeliveryStateMachine.canTransition('in_transit', 'cancelled', 'seller')).toBe(true);
  });
});
