// F4.6b sipariş ekran kararları (US-043 AC1–AC5; Müfettiş #114 notları).
import { describe, expect, it } from 'vitest';
import {
  approveErrorLines,
  buildApproveLines,
  checkApproveForm,
  formatOrderQty,
  initialApproveEdits,
  ORDER_LIST_TABS,
  orderActions,
  orderDayRange,
  orderLineState,
  orderSide,
  orderStatusTone,
} from '../order-view';
import { ORDER_STATUSES } from '../orders';

const ITEMS = [
  { id: 'a', qtyOrdered: '10.000' },
  { id: 'b', qtyOrdered: '2.500' },
];
const SELLER = [{ code: 'orders.view' }, { code: 'orders.approve' }, { code: 'orders.prepare' }];

describe('order-view', () => {
  it('F4.6b-AC1 sekmeler her durumu tam bir kez kapsar (Hamısı hariç)', () => {
    const covered = [
      ...ORDER_LIST_TABS.new,
      ...ORDER_LIST_TABS.in_progress,
      ...ORDER_LIST_TABS.delivered,
      ...ORDER_LIST_TABS.closed,
    ];
    expect([...covered].sort()).toEqual([...ORDER_STATUSES].sort());
    expect(ORDER_LIST_TABS.all).toEqual([]);
    for (const status of ORDER_STATUSES) expect(orderStatusTone(status)).toBeTypeOf('string');
    expect(orderStatusTone('submitted')).toBe('amber');
    expect(orderStatusTone('delivered')).toBe('emerald');
  });

  it('F4.6b-AC1 gün süzgeci saat diliminde gün başı ve gün sonu olur', () => {
    const range = orderDayRange('2026-12-01', '2026-12-09', 'Asia/Baku');
    expect(range.from).toBe('2026-12-01T00:00:00.000+04:00');
    expect(range.to).toBe('2026-12-09T23:59:59.999+04:00');
    expect(orderDayRange('', 'x', 'Asia/Baku')).toEqual({ from: undefined, to: undefined });
  });

  it('F4.6b-AC1 alan ile uyuşmayan satır ayıklanır (iki yetenekli işletme, #114)', () => {
    const order = { sellerId: 's', buyerId: 'b' };
    expect(orderSide(order, 's')).toBe('seller');
    expect(orderSide(order, 'b')).toBe('buyer');
    expect(orderSide(order, 'x')).toBeNull();
    expect(orderSide(order, undefined)).toBeNull();
  });

  it('F4.6b-AC5 qtyApproved boş ile 0 ayrı gösterilir', () => {
    expect(orderLineState({ qtyOrdered: '10.000', qtyApproved: null })).toBe('pending');
    expect(orderLineState({ qtyOrdered: '10.000', qtyApproved: '10.000' })).toBe('approved');
    expect(orderLineState({ qtyOrdered: '10.000', qtyApproved: '4.000' })).toBe('reduced');
    expect(orderLineState({ qtyOrdered: '10.000', qtyApproved: '0.000' })).toBe('removed');
    expect(formatOrderQty('10.000')).toBe('10');
    expect(formatOrderQty('2.500')).toBe('2.5');
    expect(formatOrderQty('7')).toBe('7');
  });

  it('F4.6b-AC2 F4.6b-AC3 F4.6b-AC4 düğmeler taraf, durum ve izne göre', () => {
    expect(orderActions('seller', 'submitted', SELLER)).toEqual({
      approve: true,
      reject: true,
      prepare: false,
    });
    expect(orderActions('seller', 'approved', SELLER)).toEqual({
      approve: false,
      reject: false,
      prepare: true,
    });
    // Depo sorumlusu: yalnız hazırlık.
    expect(orderActions('seller', 'submitted', [{ code: 'orders.prepare' }]).approve).toBe(false);
    expect(orderActions('seller', 'approved', [{ code: 'orders.prepare' }]).prepare).toBe(true);
    expect(orderActions('seller', 'preparing', SELLER)).toEqual({
      approve: false,
      reject: false,
      prepare: false,
    });
    expect(orderActions('buyer', 'submitted', SELLER).approve).toBe(false);
  });

  it('F4.6b-AC2 değişmeyen form tam onaydır (satır gönderilmez)', () => {
    const edits = initialApproveEdits(ITEMS);
    expect(edits.get('a')?.qty).toBe('10');
    expect(checkApproveForm(ITEMS, edits)).toMatchObject({ allRemoved: false, changedCount: 0 });
    expect(buildApproveLines(ITEMS, edits)).toBeUndefined();
  });

  it('F4.6b-AC2 kısmi onay: yalnız değişen satır, gerekçe ve lot ile', () => {
    const edits = initialApproveEdits(ITEMS);
    edits.set('a', { qty: '4', reason: ' Stok azdır ', lotNo: '', expiryDate: '' });
    edits.set('b', { qty: '2.5', reason: 'yox sayılır', lotNo: 'L-7', expiryDate: '2027-01-31' });
    expect(checkApproveForm(ITEMS, edits).changedCount).toBe(1);
    expect(buildApproveLines(ITEMS, edits)).toEqual([
      { itemId: 'a', qtyApproved: '4', reason: 'Stok azdır' },
      { itemId: 'b', qtyApproved: '2.500', lotNo: 'L-7', expiryDate: '2027-01-31' },
    ]);
  });

  it('F4.6b-AC2 artırma, geçersiz miktar ve tarih alanda; hepsi 0 ise red önerilir', () => {
    const edits = initialApproveEdits(ITEMS);
    edits.set('a', { qty: '11', reason: '', lotNo: '', expiryDate: '' });
    edits.set('b', { qty: '1,5', reason: '', lotNo: '', expiryDate: '' });
    const check = checkApproveForm(ITEMS, edits);
    expect(check.fields.get('a')).toEqual({ field: 'qty', error: 'qty_increase' });
    expect(check.fields.get('b')).toEqual({ field: 'qty', error: 'invalid_qty' });

    edits.set('a', { qty: '0', reason: '', lotNo: '', expiryDate: '2027-02-30' });
    edits.set('b', { qty: '0', reason: '', lotNo: '', expiryDate: '' });
    const empty = checkApproveForm(ITEMS, edits);
    expect(empty.allRemoved).toBe(true);
    expect(empty.fields.get('a')).toEqual({ field: 'expiryDate', error: 'invalid_date' });
  });

  it('F4.6b-AC6 onay hatası satıra iner', () => {
    expect(
      approveErrorLines('STOCK_INSUFFICIENT', {
        lines: [{ itemId: 'a', availableQty: '3' }, { bad: true }],
      }),
    ).toEqual([{ itemId: 'a', availableQty: '3' }]);
    expect(approveErrorLines('QTY_NOT_MULTIPLE', { itemId: 'b', orderMultiple: '6' })).toEqual([
      { itemId: 'b', orderMultiple: '6' },
    ]);
    expect(approveErrorLines('ORDER_QTY_INCREASE_NOT_ALLOWED', { itemId: 'a' })).toEqual([
      { itemId: 'a' },
    ]);
    expect(approveErrorLines('INTERNAL_ERROR', undefined)).toEqual([]);
  });
});
