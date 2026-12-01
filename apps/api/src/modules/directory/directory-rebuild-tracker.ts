// Dizin yeniden indekslemesinin kirli kümesi (F2.11a, Müfettiş 15 M1). Mantık `RebuildTracker`'da.
import { Inject, Injectable } from '@nestjs/common';
import { REDIS_CLIENT } from '../../infrastructure/redis';
import { RebuildTracker, type RebuildTrackerRedis } from '../../infrastructure/search';
import { DIRECTORY_REINDEX_DIRTY_KEY, DIRECTORY_REINDEX_LOCK_KEY } from './directory-events';

@Injectable()
export class DirectoryRebuildTracker extends RebuildTracker {
  constructor(@Inject(REDIS_CLIENT) redis: RebuildTrackerRedis) {
    super(redis, DIRECTORY_REINDEX_LOCK_KEY, DIRECTORY_REINDEX_DIRTY_KEY);
  }
}
