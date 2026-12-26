// F5.7b tahsilat ekranı kuralları (web + mobil ortak). Sunucu yine doğrular (F5.7a).
import { describe, expect, it } from 'vitest';
import { visibleMenu } from '../menu';
import {
  canCollectPayment,
  canManageCourierCash,
  canReviewPayments,
  canViewMyCash,
  canViewPayments,
  checkCashCollected,
  checkPaymentForm,
  paymentCreateScope,
  paymentReceivedAt,
  paymentReviewAction,
  paymentStatusTone,
  paymentSubmitErrorTarget,
  paymentToday,
} from '../payment-view';
import { paymentCreateSchema } from '../payments';

const BUYER = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b';
const ME = '0190a1b2-c3d4-7e5f-8a6b-000000000001';
const OTHER = '0190a1b2-c3d4-7e5f-8a6b-000000000002';
const ZONE = 'Asia/Baku';
// Bakü 2026-12-26 14:00 (UTC+4).
const NOW = new Date('2026-12-26T10:00:00Z');

const perm = (code: string, scope = 'all') => ({ code, scope });
const form = (partial: Partial<Parameters<typeof checkPaymentForm>[0]> = {}) => ({
  buyerId: BUYER,
  amount: '120,50',
  method: 'cash' as const,
  date: '2026-12-26',
  note: '',
  ...partial,
});
const ctx = { currency: 'AZN', now: NOW, timeZone: ZONE };

describe('F5.7b tahsilat görünürlüğü', () => {
  it('F5.7b-AC1 "Tahsilat gir" kapsamı: all → hemen cariye, assigned → onaya gider, izin yok → düğme yok', () => {
    expect(paymentCreateScope([perm('ledger.payment.create')])).toBe('all');
    expect(paymentCreateScope([perm('ledger.payment.create', 'assigned')])).toBe('assigned');
    expect(paymentCreateScope([perm('ledger.view')])).toBeNull();
  });

  it('F5.7b-AC1 onay düğmeleri yalnız ledger.payment.review ile ve bekleyen kayıtta; kendi kaydında bilgi (M2)', () => {
    const reviewer = [perm('ledger.payment.review'), perm('ledger.payment.create')];
    const pending = { status: 'pending_review' as const, enteredByUserId: OTHER };
    expect(paymentReviewAction(reviewer, pending, ME)).toBe('buttons');
    expect(paymentReviewAction(reviewer, { ...pending, enteredByUserId: ME }, ME)).toBe('own');
    expect(paymentReviewAction(reviewer, { ...pending, status: 'posted' }, ME)).toBe('none');
    expect(paymentReviewAction(reviewer, { ...pending, status: 'rejected' }, ME)).toBe('none');
    expect(paymentReviewAction([perm('ledger.payment.create', 'assigned')], pending, ME)).toBe(
      'none',
    );
    expect(canReviewPayments(reviewer)).toBe(true);
    expect(canReviewPayments([perm('ledger.payment.create', 'assigned')])).toBe(false);
  });

  it('F5.7b-AC1 menü: Tahsilatlar (giriş ya da onay), Kargocu nakdi (courier_cash.manage); mobil Üzerimdeki nakit ve Tahsilat gir', () => {
    const keys = (codes: string[]) => visibleMenu('seller', codes).map((item) => item.key);
    expect(keys(['ledger.payment.review', 'ledger.view'])).toContain('payments');
    expect(keys(['ledger.payment.create', 'ledger.view'])).toEqual(
      expect.arrayContaining(['payments', 'collect_payment']),
    );
    expect(keys(['ledger.view'])).not.toContain('payments');
    // Kargocu şablonu: kapıda tahsilat için ledger.payment.create var, ledger.view yok.
    const courier = keys(['delivery.update_own', 'orders.view', 'ledger.payment.create']);
    expect(courier).not.toContain('payments');
    expect(courier).not.toContain('collect_payment');
    expect(courier).toContain('my_cash');
    expect(keys(['ledger.courier_cash.manage'])).toContain('courier_cash');
    expect(keys(['ledger.view'])).not.toContain('courier_cash');
    expect(keys(['delivery.update_own'])).toContain('my_cash');
    expect(keys(['delivery.view'])).not.toContain('my_cash');
    const mobileOnly = visibleMenu('seller', [
      'delivery.update_own',
      'ledger.payment.create',
      'ledger.view',
    ])
      .filter((item) => item.mobileOnly === true)
      .map((item) => item.key);
    expect(mobileOnly).toEqual(expect.arrayContaining(['my_cash', 'collect_payment']));
    const rep = [perm('ledger.payment.create', 'assigned'), perm('ledger.view', 'assigned')];
    expect(canViewPayments(rep)).toBe(true);
    expect(canCollectPayment(rep)).toBe(true);
    expect(canViewPayments([perm('ledger.payment.create', 'assigned')])).toBe(false);
    expect(canCollectPayment([perm('ledger.payment.create', 'assigned')])).toBe(false);
    expect(canViewPayments([perm('ledger.view')])).toBe(false);
    expect(canManageCourierCash([perm('ledger.courier_cash.manage')])).toBe(true);
    expect(canViewMyCash([perm('delivery.update_own', 'assigned')])).toBe(true);
    expect(canViewMyCash([perm('ledger.view')])).toBe(false);
  });

  it('F5.7b rozet tonları ve 409 bilgisi', () => {
    expect(paymentStatusTone('pending_review')).toBe('amber');
    expect(paymentStatusTone('posted')).toBe('emerald');
    expect(paymentStatusTone('rejected')).toBe('rose');
    expect(paymentSubmitErrorTarget('INVALID_STATE_TRANSITION')).toBe('already_decided');
    expect(paymentSubmitErrorTarget('VALIDATION_FAILED')).toBe('form');
    expect(paymentSubmitErrorTarget('LEDGER_PAIR_NOT_FOUND')).toBe('general');
  });
});

describe('F5.7b tahsilat formu', () => {
  it.each([
    ['', 'amount_required'],
    ['abc', 'amount_format'],
    ['1.234', 'amount_format'],
    ['0', 'amount_positive'],
    ['0,00', 'amount_positive'],
    ['-5', 'amount_format'],
    ['1234567890123', 'amount_too_large'],
  ])('F5.7b-AC2 tutar %j → %s', (amount, error) => {
    const check = checkPaymentForm(form({ amount }), ctx);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.amount).toBe(error);
  });

  it.each([
    ['', 'date_required'],
    ['26.12.2026', 'date_invalid'],
    ['2026-02-30', 'date_invalid'],
    ['2026-12-27', 'date_future'],
  ])('F5.7b-AC2 tarih %j → %s', (date, error) => {
    const check = checkPaymentForm(form({ date }), ctx);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.date).toBe(error);
  });

  it('F5.7b-AC2 yöntem ve müşteri zorunlu, not ≤ 500', () => {
    const check = checkPaymentForm(form({ method: '', buyerId: '', note: 'x'.repeat(501) }), ctx);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.errors).toEqual({
        method: 'method_required',
        buyerId: 'buyer_required',
        note: 'note_too_long',
      });
    }
  });

  it('F5.7b-AC2 geçerli form sunucu şemasından geçer; bugün → şu an, geçmiş gün → o günün 12:00 (Bakü)', () => {
    const today = checkPaymentForm(form({ note: '  kasa  ' }), ctx);
    expect(today).toEqual({
      ok: true,
      body: {
        buyerId: BUYER,
        amount: '120.5',
        currency: 'AZN',
        method: 'cash',
        receivedAt: NOW.toISOString(),
        note: 'kasa',
      },
    });
    if (today.ok) expect(paymentCreateSchema.safeParse(today.body).success).toBe(true);
    const past = checkPaymentForm(form({ date: '2026-12-01', method: 'card' }), ctx);
    expect(past.ok && past.body.receivedAt).toBe('2026-12-01T08:00:00.000Z');
    expect(past.ok && 'note' in past.body).toBe(false);
    expect(paymentToday(new Date('2026-12-26T20:30:00Z'), ZONE)).toBe('2026-12-27');
    expect(paymentReceivedAt('2026-12-27', new Date('2026-12-26T20:30:00Z'), ZONE)).toBe(
      '2026-12-26T20:30:00.000Z',
    );
  });

  it('F5.7b-AC2 kapıda nakit: kapalıysa gövdede yok; açıksa > 0 ve sipariş para birimi', () => {
    expect(checkCashCollected(false, '', 'AZN')).toEqual({ ok: true, cash: undefined });
    expect(checkCashCollected(true, '', 'AZN')).toEqual({ ok: false, error: 'amount_required' });
    expect(checkCashCollected(true, '0', 'AZN')).toEqual({ ok: false, error: 'amount_positive' });
    expect(checkCashCollected(true, '45,10', 'USD')).toEqual({
      ok: true,
      cash: { amount: '45.1', currency: 'USD' },
    });
  });
});
