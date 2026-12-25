import { describe, expect, it } from 'vitest';
import {
  canAssignCourier,
  canViewDeliveries,
  carrierDeliveredAllowed,
  courierAssignErrorTarget,
  deliveryStatusTone,
  manualCarrierCancelAllowed,
} from '../order-view';

const assign = [{ code: 'delivery.assign' }];

describe('F5.1b teslimat görünümü', () => {
  it('F5.1b-AC1: preparing siparişte delivery.assign izinli toptancı atama düğmesini görür', () => {
    expect(canAssignCourier('seller', { status: 'preparing', delivery: null }, assign)).toBe(
      'assign',
    );
  });

  it('F5.1b-AC2: ready_to_ship + assigned iken değiştirme; in_transit ve sonrasında düğme yok', () => {
    expect(
      canAssignCourier(
        'seller',
        { status: 'ready_to_ship', delivery: { status: 'assigned' } },
        assign,
      ),
    ).toBe('change');
    expect(
      canAssignCourier('seller', { status: 'shipped', delivery: { status: 'in_transit' } }, assign),
    ).toBeNull();
    expect(
      canAssignCourier(
        'seller',
        { status: 'ready_to_ship', delivery: { status: 'in_transit' } },
        assign,
      ),
    ).toBeNull();
  });

  it('F5.1b-AC3: izin yoksa ya da perakendeci tarafıysa düğme ve menü yok', () => {
    expect(canAssignCourier('seller', { status: 'preparing', delivery: null }, [])).toBeNull();
    expect(canAssignCourier('buyer', { status: 'preparing', delivery: null }, assign)).toBeNull();
    expect(canViewDeliveries([{ code: 'orders.view' }])).toBe(false);
    expect(canViewDeliveries([{ code: 'delivery.view' }])).toBe(true);
  });

  it('F5.1b-AC4: COURIER_NOT_ELIGIBLE alana, INVALID_STATE_TRANSITION yenilemeye iner', () => {
    expect(courierAssignErrorTarget('COURIER_NOT_ELIGIBLE')).toBe('field');
    expect(courierAssignErrorTarget('INVALID_STATE_TRANSITION')).toBe('refresh');
    expect(courierAssignErrorTarget('NOT_FOUND')).toBe('general');
  });

  it('F5.1b: teslimat rozet rengi sipariş rozetleriyle aynı ton kümesinden', () => {
    expect(deliveryStatusTone('assigned')).toBe('indigo');
    expect(deliveryStatusTone('in_transit')).toBe('violet');
    expect(deliveryStatusTone('confirmed')).toBe('emerald');
    expect(deliveryStatusTone('disputed')).toBe('rose');
  });

  it('F5.5-AC6: Teslim edildi ve dış kargo iptali yalnız toptancıda, izinle, shipped + manual_carrier yoldayken', () => {
    const manual = {
      status: 'shipped',
      delivery: { provider: 'manual_carrier', status: 'in_transit' },
    } as const;
    const own = {
      status: 'shipped',
      delivery: { provider: 'own_courier', status: 'in_transit' },
    } as const;
    expect(carrierDeliveredAllowed('seller', manual, assign)).toBe(true);
    expect(carrierDeliveredAllowed('seller', own, assign)).toBe(false);
    expect(carrierDeliveredAllowed('buyer', manual, assign)).toBe(false);
    expect(carrierDeliveredAllowed('seller', manual, [{ code: 'orders.view' }])).toBe(false);
    expect(
      carrierDeliveredAllowed(
        'seller',
        {
          status: 'delivered_pending_confirmation',
          delivery: { provider: 'manual_carrier', status: 'delivered_pending' },
        },
        assign,
      ),
    ).toBe(false);
    const cancel = [{ code: 'orders.cancel' }];
    expect(manualCarrierCancelAllowed('seller', manual, cancel)).toBe(true);
    expect(manualCarrierCancelAllowed('seller', own, cancel)).toBe(false);
    expect(manualCarrierCancelAllowed('buyer', manual, cancel)).toBe(false);
    expect(manualCarrierCancelAllowed('seller', manual, assign)).toBe(false);
  });
});
