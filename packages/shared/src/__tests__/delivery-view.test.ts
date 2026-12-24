import { describe, expect, it } from 'vitest';
import {
  canAssignCourier,
  canViewDeliveries,
  courierAssignErrorTarget,
  deliveryStatusTone,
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
});
