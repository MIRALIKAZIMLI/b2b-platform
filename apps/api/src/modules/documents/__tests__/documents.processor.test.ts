// F4.7-AC6 kuyruk tüketicisi (birim): olay → iş yönlendirmesi, iş yükünde yalnız kimlik, bilinmeyen
// iş atlanır. İşin kendisi (yeniden deneme, failed) entegrasyon testinde (order-document.int).
import { describe, expect, it, vi } from 'vitest';
import { DocumentsProcessor } from '../documents.processor';

const BUSINESS = '01937f6c-0000-7000-8000-000000000001';
const USER = '01937f6c-0000-7000-8000-000000000002';
const DOCUMENT = '01937f6c-0000-7000-8000-000000000003';
const ORDER = '01937f6c-0000-7000-8000-000000000004';

function setup() {
  const job = {
    run: vi.fn(() => Promise.resolve('ready' as const)),
    prerender: vi.fn(() => Promise.resolve('ready' as const)),
  };
  const log = { info: vi.fn(), warn: vi.fn() };
  return { job, log, processor: new DocumentsProcessor(job, log) };
}

describe('F4.7 documents kuyruğu', () => {
  it('F4.7-AC6 document.requested → run (isteyen işletme + kullanıcı)', async () => {
    const { job, log, processor } = setup();
    await processor.process({
      name: 'document.requested',
      data: { businessIds: [BUSINESS], payload: { documentId: DOCUMENT, userId: USER } },
    });
    expect(job.run).toHaveBeenCalledWith(
      { businessId: BUSINESS, userId: USER, documentId: DOCUMENT },
      log,
    );
    expect(JSON.stringify(log.info.mock.calls)).not.toMatch(/address|voen|phone/i);
  });

  it('F4.7-AC6 yeniden deneme işi deneme sayısıyla run', async () => {
    const { job, processor } = setup();
    await processor.process({
      name: 'document.render_retry',
      data: { businessId: BUSINESS, userId: USER, documentId: DOCUMENT, attempt: 2 },
    });
    expect(job.run).toHaveBeenCalledWith(
      { businessId: BUSINESS, userId: USER, documentId: DOCUMENT, attempt: 2 },
      expect.anything(),
    );
  });

  it('F4.7-AC7 order.document_prerender → prerender (satıcı + onaylayan)', async () => {
    const { job, processor } = setup();
    await processor.process({
      name: 'order.document_prerender',
      data: { businessIds: [BUSINESS], payload: { orderId: ORDER, userId: USER } },
    });
    expect(job.prerender).toHaveBeenCalledWith(
      { businessId: BUSINESS, userId: USER, orderId: ORDER },
      expect.anything(),
    );
  });

  it('F4.7-AC6 yükte fazla alan veya bozuk kimlik reddedilir; bilinmeyen iş atlanır', async () => {
    const { job, log, processor } = setup();
    await expect(
      processor.process({
        name: 'document.render_retry',
        data: { businessId: BUSINESS, userId: USER, documentId: 'x', attempt: 1 },
      }),
    ).rejects.toThrow();
    await processor.process({ name: 'başka', data: {} });
    expect(job.run).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledOnce();
  });
});
