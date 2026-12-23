// `documents` kuyruğunun tüketicisi (worker, F4.7): `document.requested` (API isteği),
// `order.document_prerender` (onayda ön üretim, V16) ve worker'ın eklediği yeniden deneme işi.
// İş verisi outbox zarfıdır: yükte yalnız kimlik, kiracı `businessIds[0]` (isteyen işletme).
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';
import { InjectPinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { RENDER_RETRY_JOB, renderRetrySchema } from './jobs/document-jobs';
import {
  DOCUMENT_PRERENDER_EVENT,
  DOCUMENT_REQUESTED_EVENT,
  RenderOrderDocumentJob,
} from './jobs/render-order-document.job';

/** Aynı anda iki belge (PDF üretimi kısa ve bellek dostu; NFR-16 kuyruk beklemesini sınırlar). */
export const DOCUMENTS_WORKER_CONCURRENCY = 2;

export interface DocumentsJobLog {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
}

const requestedSchema = z.object({
  businessIds: z.tuple([z.uuid()]),
  payload: z.object({ documentId: z.uuid(), userId: z.uuid() }),
});

const prerenderSchema = z.object({
  businessIds: z.tuple([z.uuid()]),
  payload: z.object({ orderId: z.uuid(), userId: z.uuid() }),
});

@Processor('documents', { concurrency: DOCUMENTS_WORKER_CONCURRENCY })
export class DocumentsProcessor extends WorkerHost {
  constructor(
    @Inject(RenderOrderDocumentJob)
    private readonly renderJob: Pick<RenderOrderDocumentJob, 'run' | 'prerender'>,
    @InjectPinoLogger(DocumentsProcessor.name) private readonly log: DocumentsJobLog,
  ) {
    super();
  }

  async process(job: Pick<Job, 'name' | 'data'>): Promise<void> {
    if (job.name === DOCUMENT_REQUESTED_EVENT) {
      const data = requestedSchema.parse(job.data);
      const outcome = await this.renderJob.run(
        {
          businessId: data.businessIds[0],
          userId: data.payload.userId,
          documentId: data.payload.documentId,
        },
        this.log,
      );
      this.log.info(
        { event: 'documents.rendered', documentId: data.payload.documentId, outcome },
        'sipariş belgesi işlendi',
      );
      return;
    }
    if (job.name === RENDER_RETRY_JOB) {
      const data = renderRetrySchema.parse(job.data);
      const outcome = await this.renderJob.run(data, this.log);
      this.log.info(
        {
          event: 'documents.rendered',
          documentId: data.documentId,
          attempt: data.attempt,
          outcome,
        },
        'sipariş belgesi işlendi',
      );
      return;
    }
    if (job.name === DOCUMENT_PRERENDER_EVENT) {
      const data = prerenderSchema.parse(job.data);
      const outcome = await this.renderJob.prerender(
        {
          businessId: data.businessIds[0],
          userId: data.payload.userId,
          orderId: data.payload.orderId,
        },
        this.log,
      );
      this.log.info(
        { event: 'documents.prerendered', orderId: data.payload.orderId, outcome },
        'sipariş belgesi önceden üretildi',
      );
      return;
    }
    this.log.warn({ event: 'documents.unknown_job', jobName: job.name }, 'bilinmeyen iş, atlandı');
  }
}
