// Platform audit okuması (F6.2, US-057; M1, M2). Platform bağlamı (`withPlatformTx`) yalnız bu
// modülde açılır (c4 §3.7). DEFINER `audit_log_platform_page` platform rolünü ayrıca denetler.
import { Inject, Injectable } from '@nestjs/common';
import type { AdminAuditLogQuery, AuditLogPageView } from '@b2b/shared';
import { auditPlatformPageTx, decodeAuditCursor, resolveAuditRange } from '../../core/audit';
import { Clock } from '../../core/clock';
import { withPlatformTx } from '../../core/db';
import { SettingsService } from '../settings';

export interface AuditAdminSettingsPort {
  get(key: 'audit.max_range_days'): Promise<number>;
}

@Injectable()
export class AuditAdminService {
  constructor(
    @Inject(SettingsService) private readonly settings: AuditAdminSettingsPort,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async list(ctx: { userId: string }, query: AdminAuditLogQuery): Promise<AuditLogPageView> {
    const maxDays = await this.settings.get('audit.max_range_days');
    const range = resolveAuditRange(query, this.clock.now(), maxDays);
    const cursor = query.cursor === undefined ? undefined : decodeAuditCursor(query.cursor);
    return await withPlatformTx(ctx, async (tx) =>
      auditPlatformPageTx(tx, query.businessId, {
        actions: query.action,
        actorUserId: query.actorUserId,
        range,
        cursor,
        limit: query.limit,
      }),
    );
  }
}
