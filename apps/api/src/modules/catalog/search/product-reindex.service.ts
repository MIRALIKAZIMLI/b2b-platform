// Ürün indeksinin tam yeniden kurulması (F3.12a2, ADR-0011 §1, §4): ayarlardan parti boyu ve kilit
// süresi; aynı anda tek çalışma (Redis kilidi). Gece işi ve `search:reindex` komutu bunu çağırır.
// Takastan sonra doldurma sırasında değişen ürünler yeniden işlenir (Müfettiş 15 M1 kalıbı).
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUE_MAP } from '../../../infrastructure/queue';
import { REDIS_CLIENT, type RedisLockClient, withRedisLock } from '../../../infrastructure/redis';
import type { RebuildTracker } from '../../../infrastructure/search';
import { SettingsService } from '../../settings';
import {
  PRODUCT_SEARCH_REINDEX_JOB,
  PRODUCT_SEARCH_REINDEX_LOCK_KEY,
} from './product-search-events';
import { ProductSearchIndexer, ProductSearchRebuildTracker } from './product-search-indexer';

export type ProductReindexOutcome =
  { readonly status: 'done'; readonly indexed: number } | { readonly status: 'locked' };

@Injectable()
export class ProductReindexService {
  constructor(
    @Inject(ProductSearchIndexer)
    private readonly indexer: Pick<ProductSearchIndexer, 'rebuild' | 'refresh'>,
    @Inject(ProductSearchRebuildTracker) private readonly tracker: Pick<RebuildTracker, 'drain'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(REDIS_CLIENT) private readonly redis: RedisLockClient,
  ) {}

  async run(): Promise<ProductReindexOutcome> {
    const lockSeconds = await this.settings.get('catalog.search_reindex_lock_seconds');
    const batchSize = await this.settings.get('catalog.search_reindex_batch_size');
    const result = await withRedisLock(
      this.redis,
      PRODUCT_SEARCH_REINDEX_LOCK_KEY,
      lockSeconds,
      async () => {
        const rebuilt = await this.indexer.rebuild(batchSize);
        await this.indexer.refresh(await this.tracker.drain(), { track: false });
        return rebuilt;
      },
    );
    return result.acquired
      ? { status: 'done', indexed: result.value.indexed }
      : { status: 'locked' };
  }
}

export type ProductReindexScheduleQueue = Pick<Queue, 'upsertJobScheduler'>;

/**
 * Gece zamanlayıcısı: worker açılışında `catalog.search_reindex_hour_utc`:00 UTC ile kurulur veya
 * güncellenir (aynı kimlik; birden çok worker tek zamanlayıcı paylaşır).
 */
@Injectable()
export class ProductReindexSchedule implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE_MAP)
    private readonly queues: Readonly<Record<string, ProductReindexScheduleQueue>>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = this.queues.catalog;
    if (queue === undefined) throw new Error('catalog kuyruğu kayıtlı değil');
    const hour = await this.settings.get('catalog.search_reindex_hour_utc');
    await queue.upsertJobScheduler(
      PRODUCT_SEARCH_REINDEX_JOB,
      { pattern: `0 ${String(hour)} * * *`, tz: 'UTC' },
      { name: PRODUCT_SEARCH_REINDEX_JOB, data: {} },
    );
  }
}
