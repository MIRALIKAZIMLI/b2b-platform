// F4.5 sipariş iptali: düğme kararı ve gerekçe şeması (state-machines §3; T1).
import { describe, expect, it } from 'vitest';
import { orderCancelAllowed } from '../order-view';
import { ORDER_STATUSES, orderCancelSchema } from '../orders';

const perms = (...codes: string[]) => codes.map((code) => ({ code }));

describe('order cancel', () => {
  it('F4.5-AC1 perakendeci yalnız submitted siparişi orders.cancel_own ile iptal eder', () => {
    const allowed = ORDER_STATUSES.filter((status) =>
      orderCancelAllowed('buyer', status, perms('orders.cancel_own')),
    );
    expect(allowed).toEqual(['submitted']);
    expect(orderCancelAllowed('buyer', 'submitted', perms('orders.view'))).toBe(false);
    // Toptancı izni perakendeci tarafında işe yaramaz.
    expect(orderCancelAllowed('buyer', 'submitted', perms('orders.cancel'))).toBe(false);
  });

  it('F4.5-AC2 toptancı yalnız approved / preparing siparişi orders.cancel ile iptal eder', () => {
    const allowed = ORDER_STATUSES.filter((status) =>
      orderCancelAllowed('seller', status, perms('orders.cancel')),
    );
    expect(allowed).toEqual(['approved', 'preparing']);
    expect(orderCancelAllowed('seller', 'approved', perms('orders.cancel_own'))).toBe(false);
  });

  it('F4.5-AC2 gerekçe zorunlu, kırpılır, en çok 500 karakter', () => {
    expect(orderCancelSchema.parse({ reason: '  stok yok  ' })).toEqual({ reason: 'stok yok' });
    expect(orderCancelSchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(orderCancelSchema.safeParse({}).success).toBe(false);
    expect(orderCancelSchema.safeParse({ reason: 'a'.repeat(501) }).success).toBe(false);
    expect(orderCancelSchema.safeParse({ reason: 'x', extra: 1 }).success).toBe(false);
  });
});
