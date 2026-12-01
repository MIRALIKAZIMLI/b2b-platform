// `catalog` kuyruğunun tüketicisi (worker, F3.4a): ürün görseli küçültme işi. İş verisi outbox
// zarfıdır: yükte yalnız kimlikler, kiracı `businessIds[0]` (satıcı; kart K11). Geçici hatada
// worker'ın eklediği `product_image.resize_retry` işi de burada (F3.4b). F3.12a2: ürün arama
// belgesi yenileme (`product.search_changed`) ve gece tam yeniden indeksleme.
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';
import { InjectPinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { RESIZE_RETRY_JOB, resizeRetrySchema } from './jobs/catalog-jobs';
import { RESIZE_IMAGE_EVENT, ResizeImageJob } from './jobs/resize-image.job';
import { ProductReindexService } from './search/product-reindex.service';
import {
  PRODUCT_SEARCH_CHANGED_EVENT,
  PRODUCT_SEARCH_REINDEX_JOB,
  productSearchChangedJobSchema,
} from './search/product-search-events';
import { ProductSearchIndexer } from './search/product-search-indexer';

/**
 * Aynı anda tek görsel (Müfettiş 27 #79): 40 MP bir görselin çözümü yüzlerce MB tutar; worker
 * bellek tepesi tek işle sınırlanır. Worker açılışında sabittir (BullMQ seçeneği).
 */
export const CATALOG_WORKER_CONCURRENCY = 1;

export interface CatalogJobLog {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
}

const imageAddedJobSchema = z.object({
  businessIds: z.tuple([z.uuid()]),
  payload: z.object({ imageId: z.uuid(), productId: z.uuid() }),
});

@Processor('catalog', { concurrency: CATALOG_WORKER_CONCURRENCY })
export class CatalogProcessor extends WorkerHost {
  constructor(
    @Inject(ResizeImageJob) private readonly resize: Pick<ResizeImageJob, 'run'>,
    @InjectPinoLogger(CatalogProcessor.name) private readonly log: CatalogJobLog,
    @Inject(ProductSearchIndexer)
    private readonly searchIndexer: Pick<ProductSearchIndexer, 'refresh'>,
    @Inject(ProductReindexService)
    private readonly searchReindex: Pick<ProductReindexService, 'run'>,
  ) {
    super();
  }

  async process(job: Pick<Job, 'name' | 'data'>): Promise<void> {
    if (job.name === RESIZE_IMAGE_EVENT) {
      const data = imageAddedJobSchema.parse(job.data);
      await this.runResize({ businessId: data.businessIds[0], imageId: data.payload.imageId });
      return;
    }
    if (job.name === RESIZE_RETRY_JOB) {
      await this.runResize(resizeRetrySchema.parse(job.data));
      return;
    }
    if (job.name === PRODUCT_SEARCH_CHANGED_EVENT) {
      const data = productSearchChangedJobSchema.parse(job.data);
      await this.searchIndexer.refresh([data.payload.productId]);
      return;
    }
    if (job.name === PRODUCT_SEARCH_REINDEX_JOB) {
      const outcome = await this.searchReindex.run();
      this.log.info(
        { event: PRODUCT_SEARCH_REINDEX_JOB, ...outcome },
        'ürün indeksi yeniden kuruldu',
      );
      return;
    }
    this.log.warn({ event: 'catalog.unknown_job', jobName: job.name }, 'bilinmeyen iş, atlandı');
  }

  private async runResize(input: {
    readonly businessId: string;
    readonly imageId: string;
    readonly attempt?: number;
  }): Promise<void> {
    const outcome = await this.resize.run(input, this.log);
    this.log.info(
      {
        event: 'catalog.image_resized',
        imageId: input.imageId,
        attempt: input.attempt ?? 0,
        outcome,
      },
      'ürün görseli işi',
    );
  }
}
