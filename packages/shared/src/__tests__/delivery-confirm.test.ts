// F5.3b teslim onayı ve itiraz ekran kararları (US-048 AC1, AC2, AC5; F5.3b-AC1, AC2, AC4).
import { describe, expect, it } from 'vitest';
import {
  buildDisputeBody,
  canConfirmDelivery,
  canDispute,
  checkDisputeForm,
  confirmTimeLeft,
  createSingleFlight,
  deliveryDecisionErrorTarget,
  failedAttemptCancelAllowed,
} from '../order-view';
import { pushRoute } from '../connections';
import { ORDER_STATUSES } from '../orders';

const NOW = new Date('2026-12-25T10:00:00.000Z');
const BUYER = [{ code: 'orders.view' }, { code: 'orders.confirm_delivery' }];
const SELLER = [{ code: 'orders.view' }, { code: 'orders.cancel' }];
const IN_TIME = '2026-12-27T10:00:00.000Z';

describe('delivery confirm', () => {
  it('F5.3b-AC1 düğmeler yalnız onay bekleyen durumda, izinle ve süre içinde (tablo)', () => {
    for (const status of ORDER_STATUSES) {
      const expected = status === 'delivered_pending_confirmation';
      expect(canConfirmDelivery('buyer', { status, autoConfirmAt: IN_TIME }, BUYER, NOW)).toBe(
        expected,
      );
      expect(canDispute('buyer', { status, autoConfirmAt: IN_TIME }, BUYER, NOW)).toBe(expected);
    }
  });

  it('F5.3b-AC1 toptancıda düğme yok; izin yoksa yok; süre dolduysa yok', () => {
    const pending = { status: 'delivered_pending_confirmation', autoConfirmAt: IN_TIME } as const;
    expect(canConfirmDelivery('seller', pending, [...BUYER, ...SELLER], NOW)).toBe(false);
    expect(canConfirmDelivery('buyer', pending, [{ code: 'orders.view' }], NOW)).toBe(false);
    const expired = { ...pending, autoConfirmAt: '2026-12-25T10:00:00.000Z' };
    expect(canConfirmDelivery('buyer', expired, BUYER, NOW)).toBe(false);
    // Süre bilinmiyorsa görünür (sunucu 409 ile reddeder).
    expect(
      canConfirmDelivery(
        'buyer',
        { status: 'delivered_pending_confirmation', autoConfirmAt: null },
        BUYER,
        NOW,
      ),
    ).toBe(true);
  });

  it('US-048-AC5 kalan süre dakika düzeyinde, yukarı yuvarlanır', () => {
    expect(confirmTimeLeft('2026-12-27T10:00:00.000Z', NOW)).toEqual({
      totalMinutes: 2880,
      hours: 48,
      minutes: 0,
    });
    expect(confirmTimeLeft('2026-12-25T11:30:30.000Z', NOW)).toEqual({
      totalMinutes: 91,
      hours: 1,
      minutes: 31,
    });
    expect(confirmTimeLeft('2026-12-25T10:00:59.000Z', NOW)?.totalMinutes).toBe(1);
    expect(confirmTimeLeft('2026-12-25T09:00:00.000Z', NOW)?.totalMinutes).toBe(0);
    expect(confirmTimeLeft(null, NOW)).toBeNull();
    expect(confirmTimeLeft('bozuk', NOW)).toBeNull();
  });

  it('US-048-AC2 itiraz doğrulaması: tür zorunlu, açıklama 1–1000 (kırpılmış)', () => {
    expect(checkDisputeForm({ type: null, description: 'x' })).toBe('type_required');
    expect(checkDisputeForm({ type: 'missing', description: '   ' })).toBe('description_required');
    expect(checkDisputeForm({ type: 'damaged', description: 'a'.repeat(1001) })).toBe(
      'description_too_long',
    );
    expect(checkDisputeForm({ type: 'damaged', description: ` ${'a'.repeat(1000)} ` })).toBeNull();
    expect(checkDisputeForm({ type: 'not_received', description: 'Gəlmədi' })).toBeNull();
  });

  it('US-048-AC2 itiraz gövdesi kırpılır; fotoğraf yoksa fileId gitmez', () => {
    expect(
      buildDisputeBody({ type: 'missing', description: '  2 ədəd əksik ' }, undefined),
    ).toEqual({ type: 'missing', description: '2 ədəd əksik' });
    expect(buildDisputeBody({ type: 'damaged', description: 'sınıq' }, 'f1')).toEqual({
      type: 'damaged',
      description: 'sınıq',
      fileId: 'f1',
    });
    expect(() => buildDisputeBody({ type: null, description: 'x' }, undefined)).toThrow();
  });

  it('F5.3b-AC2 çift tıklama tek istek; iş bitince yeniden açılır', () => {
    const flight = createSingleFlight();
    let sent = 0;
    expect(flight.run(() => (sent += 1))).toBe(true);
    expect(flight.run(() => (sent += 1))).toBe(false);
    expect(sent).toBe(1);
    flight.release();
    expect(flight.run(() => (sent += 1))).toBe(true);
    expect(sent).toBe(2);
  });

  it('F5.3b-AC2 409 bilgi + yenile, 422 forma, diğeri genel', () => {
    expect(deliveryDecisionErrorTarget('INVALID_STATE_TRANSITION')).toBe('refresh');
    expect(deliveryDecisionErrorTarget('VALIDATION_FAILED')).toBe('form');
    expect(deliveryDecisionErrorTarget('FILE_INVALID')).toBe('form');
    expect(deliveryDecisionErrorTarget('INTERNAL_ERROR')).toBe('general');
  });

  it('F5.3b-AC4 toptancı iptal düğmesi yalnız denemeli kendi kargocu yolunda', () => {
    const own = (attemptCount: number) => ({
      status: 'shipped' as const,
      delivery: { provider: 'own_courier', attemptCount },
    });
    expect(failedAttemptCancelAllowed('seller', own(1), SELLER)).toBe(true);
    expect(failedAttemptCancelAllowed('seller', own(0), SELLER)).toBe(false);
    expect(failedAttemptCancelAllowed('buyer', own(1), SELLER)).toBe(false);
    expect(failedAttemptCancelAllowed('seller', own(1), [{ code: 'orders.view' }])).toBe(false);
    expect(failedAttemptCancelAllowed('seller', { ...own(1), status: 'preparing' }, SELLER)).toBe(
      false,
    );
    expect(
      failedAttemptCancelAllowed(
        'seller',
        { status: 'shipped', delivery: { provider: 'manual_carrier', attemptCount: 1 } },
        SELLER,
      ),
    ).toBe(false);
    expect(
      failedAttemptCancelAllowed('seller', { status: 'shipped', delivery: null }, SELLER),
    ).toBe(false);
  });

  it('F5.3b-AC5 teslim bildirimleri sipariş detayını açar', () => {
    const id = '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a7b';
    for (const type of [
      'order_delivered_pending',
      'order_confirm_reminder',
      'order_delivered',
      'order_disputed',
      'order_dispute_resolved',
    ]) {
      expect(pushRoute({ type, id }, 'buyer')).toEqual({
        area: 'buyer',
        path: 'orders',
        orderId: id,
      });
      expect(pushRoute({ type, id }, 'seller')).toEqual({
        area: 'seller',
        path: 'orders',
        orderId: id,
      });
    }
    expect(pushRoute({ type: 'order_delivered_pending', id: 'bozuk' }, 'buyer')).toBeUndefined();
  });
});
