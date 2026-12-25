// `delivery` kuyruğunun tüketicisi (worker, F5.3a): otomatik onay ve onay hatırlatması işi.
// Hata fırlatılırsa BullMQ işi yeniden dener; loga kişisel veri yazılmaz (yalnız sayı, kimlik, kod).
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';
import { InjectPinoLogger } from 'nestjs-pino';
import { AUTO_CONFIRM_JOB, AutoConfirmJob } from './auto-confirm.job';

export interface DeliveryJobLog {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
}

@Processor('delivery')
export class DeliveryProcessor extends WorkerHost {
  constructor(
    @Inject(AutoConfirmJob) private readonly autoConfirm: Pick<AutoConfirmJob, 'run'>,
    @InjectPinoLogger(DeliveryProcessor.name) private readonly log: DeliveryJobLog,
  ) {
    super();
  }

  async process(job: Pick<Job, 'name'>): Promise<void> {
    if (job.name === AUTO_CONFIRM_JOB) {
      const outcome = await this.autoConfirm.run(this.log);
      this.log.info({ event: AUTO_CONFIRM_JOB, ...outcome }, 'otomatik teslim onayı');
      return;
    }
    this.log.warn({ event: 'delivery.unknown_job', jobName: job.name }, 'bilinmeyen iş, atlandı');
  }
}
