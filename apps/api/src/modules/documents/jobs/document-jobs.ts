// `documents` kuyruğuna worker'ın kendi eklediği işler (F4.7): geçici hatada (depo, veritabanı)
// belge üretiminin gecikmeli yeniden denemesi. İş verisi yalnız kimlik taşır (R53).
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { z } from 'zod';
import { QUEUE_MAP } from '../../../infrastructure/queue';

export const RENDER_RETRY_JOB = 'document.render_retry';

export const renderRetrySchema = z.strictObject({
  businessId: z.uuid(),
  userId: z.uuid(),
  documentId: z.uuid(),
  /** Önceki başarısız deneme sayısı (ilk yeniden deneme 1). */
  attempt: z.number().int().min(1),
});
export type RenderRetryJob = z.infer<typeof renderRetrySchema>;

export abstract class DocumentJobs {
  /** İşi `delayMs` sonra çalışacak şekilde ekler; aynı `jobId` ikinci kez eklenmez. */
  abstract addRenderRetry(data: RenderRetryJob, delayMs: number): Promise<void>;
}

@Injectable()
export class BullDocumentJobs extends DocumentJobs {
  constructor(@Inject(QUEUE_MAP) private readonly queues: Readonly<Record<string, Queue>>) {
    super();
  }

  async addRenderRetry(data: RenderRetryJob, delayMs: number): Promise<void> {
    const queue = this.queues.documents;
    if (queue === undefined) throw new Error('documents kuyruğu kayıtlı değil');
    await queue.add(RENDER_RETRY_JOB, data, {
      delay: delayMs,
      jobId: `document-retry-${data.documentId}-${String(data.attempt)}`,
    });
  }
}
