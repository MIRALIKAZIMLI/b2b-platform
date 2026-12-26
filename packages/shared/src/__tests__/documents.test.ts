// F4.7 sipariş belgesi istemci kuralları (US-044): hangi durumda düğme, hata anahtarı, yoklama akışı.
import { describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_POLL_INTERVAL_MS,
  DOCUMENT_POLL_TIMEOUT_MS,
  type DocumentRefView,
  documentErrorKey,
  orderDocumentAllowed,
  orderDocumentVisible,
  runDocumentRequest,
  statementButtonState,
  statementErrorKey,
  statementRangeDays,
  statementRequestSchema,
} from '../documents';

const pending: DocumentRefView = { id: 'd1', status: 'pending', downloadUrl: null };
const ready: DocumentRefView = { id: 'd1', status: 'ready', downloadUrl: 'https://x/d1.pdf' };

function clock() {
  let at = 0;
  return {
    now: () => at,
    sleep: vi.fn((ms: number) => {
      at += ms;
      return Promise.resolve();
    }),
  };
}

describe('F4.7 sipariş belgesi (istemci)', () => {
  it('F4.7-AC1b belge yalnız onaylı ve sonraki durumlarda istenir', () => {
    expect(orderDocumentAllowed('approved')).toBe(true);
    expect(orderDocumentAllowed('delivered')).toBe(true);
    expect(orderDocumentAllowed('submitted')).toBe(false);
    expect(orderDocumentAllowed('rejected')).toBe(false);
    expect(orderDocumentAllowed('cancelled')).toBe(false);
  });

  it('F4.7-AC1b hata kodu → tek çeviri anahtarı', () => {
    expect(documentErrorKey('ORDER_DOCUMENT_NOT_AVAILABLE')).toBe(
      'orders.document.error.not_available',
    );
    expect(documentErrorKey('PERMISSION_DENIED')).toBe('orders.document.error.no_access');
    expect(documentErrorKey('NOT_FOUND')).toBe('orders.document.error.not_found');
    expect(documentErrorKey('INTERNAL_ERROR')).toBe('orders.document.error.failed');
  });

  it('F4.7-AC1 hazır belge hemen açılır; pending yoklanır', async () => {
    const c = clock();
    const poll = vi.fn().mockResolvedValueOnce(pending).mockResolvedValueOnce(ready);
    const outcome = await runDocumentRequest({
      request: () => Promise.resolve(pending),
      poll,
      ...c,
    });
    expect(outcome).toEqual({ kind: 'ready', url: 'https://x/d1.pdf' });
    expect(poll).toHaveBeenCalledTimes(2);
    expect(c.sleep).toHaveBeenCalledWith(DOCUMENT_POLL_INTERVAL_MS);
  });

  it('F4.7-AC6 failed veya süre dolunca tek hata; istek hatası koda göre', async () => {
    const c = clock();
    expect(
      await runDocumentRequest({
        request: () => Promise.resolve(pending),
        poll: () => Promise.resolve({ ...pending, status: 'failed' }),
        ...c,
      }),
    ).toEqual({ kind: 'error', messageKey: 'orders.document.error.failed' });
    const slow = clock();
    const poll = vi.fn(() => Promise.resolve(pending));
    expect(
      await runDocumentRequest({ request: () => Promise.resolve(pending), poll, ...slow }),
    ).toEqual({ kind: 'error', messageKey: 'orders.document.error.failed' });
    expect(poll).toHaveBeenCalledTimes(DOCUMENT_POLL_TIMEOUT_MS / DOCUMENT_POLL_INTERVAL_MS);
    expect(
      await runDocumentRequest({
        request: () =>
          Promise.reject(Object.assign(new Error('x'), { code: 'ORDER_DOCUMENT_NOT_AVAILABLE' })),
        poll,
        ...clock(),
      }),
    ).toEqual({ kind: 'error', messageKey: 'orders.document.error.not_available' });
  });

  it('F4.7 ekran kapanınca yoklama durur', async () => {
    let closed = false;
    const poll = vi.fn(() => Promise.resolve(pending));
    const c = clock();
    const outcome = await runDocumentRequest({
      request: () => Promise.resolve(pending),
      poll,
      now: c.now,
      sleep: () => {
        closed = true;
        return Promise.resolve();
      },
      aborted: () => closed,
    });
    expect(outcome).toEqual({ kind: 'aborted' });
    expect(poll).not.toHaveBeenCalled();
  });
});

describe('F5.8 ekstre ve iptal bandı (istemci)', () => {
  it('F5.8-AC119 iptal edilen sipariş yalnız önce onaylanmışsa belge alır (Mimar C4)', () => {
    expect(orderDocumentAllowed('cancelled')).toBe(false);
    expect(orderDocumentAllowed('cancelled', null)).toBe(false);
    expect(orderDocumentAllowed('cancelled', '2026-12-20T08:00:00Z')).toBe(true);
    const can = [{ code: 'documents.generate' }];
    expect(orderDocumentVisible('cancelled', can, '2026-12-20T08:00:00Z')).toBe(true);
    expect(orderDocumentVisible('cancelled', [], '2026-12-20T08:00:00Z')).toBe(false);
  });

  it('US-052-AC1 gövde: from ≤ to, tarih biçimi, fazladan alan yok; gün sayısı iki uç dahil', () => {
    const id = '0193f8a2-0000-7000-8000-000000000001';
    expect(
      statementRequestSchema.safeParse({ counterpartyId: id, from: '2026-12-01', to: '2026-12-01' })
        .success,
    ).toBe(true);
    expect(
      statementRequestSchema.safeParse({ counterpartyId: id, from: '2026-12-02', to: '2026-12-01' })
        .success,
    ).toBe(false);
    expect(
      statementRequestSchema.safeParse({ counterpartyId: id, from: '2026-12', to: '2026-12-01' })
        .success,
    ).toBe(false);
    expect(
      statementRequestSchema.safeParse({
        counterpartyId: id,
        from: '2026-12-01',
        to: '2026-12-01',
        sellerId: id,
      }).success,
    ).toBe(false);
    expect(statementRangeDays('2026-12-01', '2026-12-01')).toBe(1);
    expect(statementRangeDays('2025-12-25', '2026-12-25')).toBe(366);
    expect(statementRangeDays('2024-02-28', '2024-03-01')).toBe(3);
  });

  it('US-052-AC1 "Ekstre" düğmesi (Mimar E6): documents.generate + ledger.view; aralık seçili değilse pasif', () => {
    const both = [{ code: 'documents.generate' }, { code: 'ledger.view' }];
    const range = { from: '2026-12-01', to: '2026-12-25' };
    expect(statementButtonState(both, range)).toBe('ready');
    expect(statementButtonState([{ code: 'ledger.view' }], range)).toBe('hidden');
    expect(statementButtonState([{ code: 'documents.generate' }], range)).toBe('hidden');
    expect(statementButtonState(both, { from: '', to: '' })).toBe('needs_range');
    expect(statementButtonState(both, { from: '2026-12-26', to: '2026-12-25' })).toBe(
      'needs_range',
    );
  });

  it('US-052-AC1 ekstre hata kodu → tek çeviri anahtarı; yoklama akışı ekstre anahtarını kullanır', async () => {
    expect(statementErrorKey('VALIDATION_FAILED')).toBe('ledger.statement.error.range');
    expect(statementErrorKey('PERMISSION_DENIED')).toBe('ledger.statement.error.no_access');
    expect(statementErrorKey('NOT_FOUND')).toBe('ledger.statement.error.not_found');
    expect(statementErrorKey(undefined)).toBe('ledger.statement.error.failed');
    const c = clock();
    const outcome = await runDocumentRequest({
      request: () => Promise.reject(Object.assign(new Error('x'), { code: 'VALIDATION_FAILED' })),
      poll: () => Promise.resolve(pending),
      sleep: c.sleep,
      now: c.now,
      errorKey: statementErrorKey,
    });
    expect(outcome).toEqual({ kind: 'error', messageKey: 'ledger.statement.error.range' });
  });
});
