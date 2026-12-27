import { Controller, Get, Inject, Query } from '@nestjs/common';
import { type AuditLogPageView, auditLogQuerySchema } from '@b2b/shared';
import { RequirePermission } from '../auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../tenant-context';
import { AuditReadService } from './audit-read.service';

/**
 * openapi `GET /api/v1/audit-logs` (F6.2, US-057 AC2; M1). İşletme admini (ve `audit.view` verilen
 * rol) yalnız kendi işletmesinin kayıtlarını görür. Yalnız okuma: PUT/PATCH/DELETE yok (AC3).
 */
@Controller('api/v1/audit-logs')
export class AuditController {
  constructor(@Inject(AuditReadService) private readonly audit: AuditReadService) {}

  @Get()
  @RequirePermission('audit.view')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<AuditLogPageView> {
    return await this.audit.list(tenant, auditLogQuerySchema.parse(query));
  }
}
