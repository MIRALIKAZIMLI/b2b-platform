import { describe, expect, it } from 'vitest';
import { reorderSummary, reorderVisible, type ReorderResultView } from '../reorder';

const ID = '01900000-0000-7000-8000-000000000001';

describe('F4.8 tekrar sipariş (shared)', () => {
  it('F4.8-AC5: özet eklenen ve yuvarlanan sayısını, eklenemeyenleri gerekçe sırasıyla verir', () => {
    const result: ReorderResultView = {
      branchId: ID,
      added: [
        { packagingId: ID, name: 'Çay', qty: '6', rounded: true, kept: false },
        { packagingId: ID, name: 'Şəkər', qty: '2', rounded: false, kept: true },
      ],
      skipped: [
        { packagingId: ID, name: 'Un', reason: 'cart_limit' },
        { packagingId: ID, name: 'Yağ', reason: 'not_available' },
        { packagingId: ID, name: '', reason: 'no_price' },
        { packagingId: ID, name: 'Düyü', reason: 'not_available' },
      ],
    };
    expect(reorderSummary(result)).toEqual({
      addedCount: 2,
      roundedCount: 1,
      skipped: [
        { name: 'Yağ', messageKey: 'orders.reorder.reason.not_available' },
        { name: 'Düyü', messageKey: 'orders.reorder.reason.not_available' },
        { name: '—', messageKey: 'orders.reorder.reason.no_price' },
        { name: 'Un', messageKey: 'orders.reorder.reason.cart_limit' },
      ],
    });
  });

  it('F4.8-AC5: düğme yalnız perakendecide ve cart.edit izniyle görünür', () => {
    expect(reorderVisible('buyer', [{ code: 'cart.edit' }])).toBe(true);
    expect(reorderVisible('buyer', [{ code: 'orders.view' }])).toBe(false);
    expect(reorderVisible('seller', [{ code: 'cart.edit' }])).toBe(false);
  });
});
