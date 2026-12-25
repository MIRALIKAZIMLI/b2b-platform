// Otomatik teslim onayı ve onay hatırlatması (F5.3a; US-048 AC3, R62; K1 = A; Mimar E1, E4).
// Worker'da `delivery` kuyruğunda `delivery.auto_confirm_interval_minutes` aralıkla çalışır. Aynı anda
// tek kopya (Redis kilidi, `ScheduledJobRunner`); kilit düşse bile her sipariş alıcı bağlamında
// FOR UPDATE ile kilitlenip yeniden denetlendiğinden bir kez onaylanır, bir kez borç yazılır.
// Her sipariş kendi işleminde (E4): biri hata verirse (ör. cari bekçisi) yalnız o sipariş atlanır,
// bu çalışmada yeniden seçilmez ve bir sonraki turda tekrar denenir. Log yalnız kimlik ve kod içerir.
// Hatırlatma: `delivery_claim_confirm_reminders` satırı işaretler ve şube onaylayıcılarını döndürür;
// işaret ve outbox olayı aynı işlemde, böylece iki kopya aynı hatırlatmayı iki kez yazamaz.
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { Clock } from '../../../core/clock';
import { withSystemTx } from '../../../core/db';
import { DomainError } from '../../../core/errors/domain-error';
import { ScheduledJobRunner, type ScheduledJobOutcome } from '../../../core/ops-metrics';
import { OutboxWriter } from '../../../core/outbox';
import { QUEUE_MAP } from '../../../infrastructure/queue';
import { SettingsService } from '../../settings';
import { DeliveryConfirmationService } from '../delivery-confirmation.service';
import { DeliveryRepository } from '../delivery.repository';

/** BullMQ iş adı ve zamanlayıcı kimliği; aynı zamanda kilit ve `ops_metrics` adı. */
export const AUTO_CONFIRM_JOB = 'delivery.auto_confirm';

export type AutoConfirmQueue = Pick<Queue, 'upsertJobScheduler'>;

/** Sipariş başına hata kaydı (yalnız kimlik ve kod; kişisel veri yok). */
export interface AutoConfirmFailureLog {
  warn(obj: Record<string, unknown>, msg: string): void;
}

@Injectable()
export class AutoConfirmJob {
  constructor(
    @Inject(DeliveryRepository)
    private readonly repository: Pick<
      DeliveryRepository,
      'dueAutoConfirmsTx' | 'claimConfirmRemindersTx'
    >,
    @Inject(DeliveryConfirmationService)
    private readonly confirmations: Pick<DeliveryConfirmationService, 'autoConfirm'>,
    @Inject(OutboxWriter) private readonly outbox: Pick<OutboxWriter, 'write'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ScheduledJobRunner) private readonly runner: Pick<ScheduledJobRunner, 'run'>,
  ) {}

  /** Süresi dolan onay bekleyen teslimatları onaylar, sonra hatırlatmaları yazar; onaylanan sayı. */
  async run(log: AutoConfirmFailureLog): Promise<ScheduledJobOutcome> {
    const lockSeconds = await this.settings.get('delivery.auto_confirm_lock_seconds');
    const batchSize = await this.settings.get('delivery.auto_confirm_batch_size');
    return await this.runner.run(AUTO_CONFIRM_JOB, lockSeconds, async () => {
      // Tek çalışma içinde sabit an: çalışma sırasında süresi dolanlar bir sonraki turda.
      const now = this.clock.now();
      const failed = new Set<string>();
      let confirmed = 0;
      for (;;) {
        const due = await withSystemTx((tx) =>
          this.repository.dueAutoConfirmsTx(tx, now, batchSize, [...failed]),
        );
        for (const row of due) {
          try {
            if (await this.confirmations.autoConfirm(row, now)) confirmed += 1;
            else failed.add(row.orderId); // yarışı kaybetti: bu çalışmada yeniden seçme
          } catch (error) {
            failed.add(row.orderId);
            log.warn(
              {
                event: 'delivery.auto_confirm_failed',
                orderId: row.orderId,
                code: errorCode(error),
              },
              'otomatik onay atlandı',
            );
          }
        }
        if (due.length < batchSize) break;
      }
      await this.remind(now, batchSize);
      return confirmed;
    });
  }

  private async remind(now: Date, batchSize: number): Promise<void> {
    for (;;) {
      const claimed = await withSystemTx(async (tx) => {
        const rows = await this.repository.claimConfirmRemindersTx(tx, now, batchSize);
        for (const row of rows) {
          await this.outbox.write(tx, {
            type: 'order.confirm_reminder',
            aggregateType: 'order',
            aggregateId: row.orderId,
            businessIds: [row.sellerId, row.buyerId],
            payload: {
              orderId: row.orderId,
              sellerId: row.sellerId,
              buyerId: row.buyerId,
              userId: row.userId,
              hours: row.hoursLeft,
            },
          });
        }
        return new Set(rows.map((row) => row.orderId)).size;
      });
      if (claimed < batchSize) return;
    }
  }
}

function errorCode(error: unknown): string {
  if (error instanceof DomainError) return error.code;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : 'UNKNOWN';
}

/** Dakikalık aralık → BullMQ `every` (ms). */
export function autoConfirmEveryMs(minutes: number): number {
  return minutes * 60_000;
}

/**
 * Worker açılışında zamanlayıcıyı kurar veya günceller (tek kimlik, birden çok worker paylaşır).
 * Aralık değişikliği bir sonraki worker açılışında geçerli olur.
 */
@Injectable()
export class AutoConfirmSchedule implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE_MAP) private readonly queues: Readonly<Record<string, AutoConfirmQueue>>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = this.queues.delivery;
    if (queue === undefined) throw new Error('delivery kuyruğu kayıtlı değil');
    const minutes = await this.settings.get('delivery.auto_confirm_interval_minutes');
    await queue.upsertJobScheduler(
      AUTO_CONFIRM_JOB,
      { every: autoConfirmEveryMs(minutes) },
      { name: AUTO_CONFIRM_JOB, data: {} },
    );
  }
}
