import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
  AUDIT_ADMIN_READ_ROLES,
  adminAuditLogQuerySchema,
  type AuditLogPageView,
} from '@b2b/shared';
import { RequirePlatformRole } from '../../core/auth/access-decorators';
import { CurrentSession, type SessionAuth } from '../identity';
import { AuditAdminService } from './audit-admin.service';

/** openapi `GET /api/v1/admin/audit-logs` (F6.2, US-057; M1, M2). Yalnız okuma. */
@Controller('api/v1/admin')
export class AuditAdminController {
  constructor(@Inject(AuditAdminService) private readonly audit: AuditAdminService) {}

  @Get('audit-logs')
  @RequirePlatformRole(...AUDIT_ADMIN_READ_ROLES)
  async list(
    @CurrentSession() auth: SessionAuth,
    @Query() query: unknown,
  ): Promise<AuditLogPageView> {
    return await this.audit.list({ userId: auth.userId }, adminAuditLogQuerySchema.parse(query));
  }
}
