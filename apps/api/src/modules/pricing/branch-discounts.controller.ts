// Şube fiyatlandırması uçları (F3.8; US-036; openapi `pricing`). Okuma `pricing.view` (temsilci
// yalnız atandığı müşteri), yazma `pricing.manage`; perakendeci 403. Şube fiyatının kendisi
// `/customer-prices?branchId=` ile yazılır (`CustomerPricesController`).
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  branchDiscountCreateSchema,
  type BranchDiscountPage,
  branchDiscountsQuerySchema,
  branchDiscountUpdateSchema,
  type BranchDiscountView,
  branchPricingQuerySchema,
  type BranchPricingView,
} from '@b2b/shared';
import { z } from 'zod';
import { type AuditHttpRequest, requestAuditContext } from '../../core/audit';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { BranchDiscountsService } from './branch-discounts.service';
import { BranchPricingService } from './branch-pricing.service';

const idSchema = z.uuid();

/** `GET /branch-pricing` (R31): perakendecinin şubeleri, şube fiyatı anahtarı ve plan hakkı. */
@Controller('api/v1/branch-pricing')
export class BranchPricingController {
  constructor(@Inject(BranchPricingService) private readonly branches: BranchPricingService) {}

  @Get()
  @RequirePermission('pricing.view')
  async summary(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<BranchPricingView> {
    return await this.branches.summary(tenant, branchPricingQuerySchema.parse(query));
  }
}

/** Şube indirimi kuralları (US-036 AC2). */
@Controller('api/v1/branch-discounts')
export class BranchDiscountsController {
  constructor(@Inject(BranchDiscountsService) private readonly discounts: BranchDiscountsService) {}

  @Get()
  @RequirePermission('pricing.view')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<BranchDiscountPage> {
    return await this.discounts.list(tenant, branchDiscountsQuerySchema.parse(query));
  }

  /** `Idempotency-Key` desteklenir (genel önleyici). */
  @Post()
  @HttpCode(201)
  @RequirePermission('pricing.manage')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<BranchDiscountView> {
    return await this.discounts.create(
      tenant,
      branchDiscountCreateSchema.parse(body),
      requestAuditContext(req),
    );
  }

  @Patch(':id')
  @RequirePermission('pricing.manage')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<BranchDiscountView> {
    return await this.discounts.update(
      tenant,
      idSchema.parse(id),
      branchDiscountUpdateSchema.parse(body),
      requestAuditContext(req),
    );
  }

  @Delete(':id')
  @RequirePermission('pricing.manage')
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Req() req: AuditHttpRequest,
  ): Promise<{ id: string }> {
    return await this.discounts.remove(tenant, idSchema.parse(id), requestAuditContext(req));
  }
}
