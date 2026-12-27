// Kiracı audit okuması (F6.2, US-057 AC2). İşletme yalnız `TenantContext`'ten (`withTenantTx`
// `app.business_id`'yi ayarlar; DEFINER işletmeyi parametreden değil bağlamdan alır).
import { Inject, Injectable } from '@nestjs/common';
import type { AuditLogPageView, AuditLogQuery } from '@b2b/shared';
import { SettingsService } from '../../modules/settings';
import { Clock } from '../clock';
import { withTenantTx } from '../db';
import type { TenantContext } from '../tenant-context';
import { auditTenantPageTx, decodeAuditCursor, resolveAuditRange } from './audit-read';

/** Ayar okuma yeteneği (birim testte sahtesi verilir). */
export interface AuditReadSettingsPort {
  get(key: 'audit.max_range_days'): Promise<number>;
}

@Injectable()
export class AuditReadService {
  constructor(
    @Inject(SettingsService) private readonly settings: AuditReadSettingsPort,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async list(tenant: TenantContext, query: AuditLogQuery): Promise<AuditLogPageView> {
    // Ayar işlemin dışında okunur (kendi bağlantısı; iç içe işlem yok).
    const maxDays = await this.settings.get('audit.max_range_days');
    const range = resolveAuditRange(query, this.clock.now(), maxDays);
    const cursor = query.cursor === undefined ? undefined : decodeAuditCursor(query.cursor);
    return await withTenantTx(tenant, async (tx) =>
      auditTenantPageTx(tx, {
        actions: query.action,
        actorUserId: query.actorUserId,
        range,
        cursor,
        limit: query.limit,
      }),
    );
  }
}
