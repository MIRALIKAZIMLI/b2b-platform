// F4.7 sipariş belgesi istemci kuralları (US-044): hangi durumda düğme, hata anahtarı, yoklama akışı.
import { describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_POLL_INTERVAL_MS,
  DOCUMENT_POLL_TIMEOUT_MS,
  type DocumentRefView,
  documentErrorKey,
  orderDocumentAllowed,
  runDocumentRequest,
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
