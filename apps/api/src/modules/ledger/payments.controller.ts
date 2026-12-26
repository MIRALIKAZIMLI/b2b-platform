import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  type CourierCashListView,
  courierCashMineQuerySchema,
  courierCashQuerySchema,
  type CourierCashView,
  paymentCreateSchema,
  type PaymentListView,
  paymentReviewSchema,
  paymentsQuerySchema,
  type PaymentView,
} from '@b2b/shared';
import { z } from 'zod';
import { type AuditHttpRequest, requestAuditContext } from '../../core/audit';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { PaymentsService } from './payments.service';

// openapi `/payments` POST: `Idempotency-Key` zorunlu (16–64; çift tıklama tek ödeme, R66).
const idempotencyHeaderSchema = z.object({ 'Idempotency-Key': z.string().min(16).max(64) });
const idSchema = z.uuid();

/** Tahsilat (openapi `ledger` etiketi; F5.7a, US-051 AC1, AC4). Kapsam servis katmanında. */
@Controller('api/v1/payments')
export class PaymentsController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  /** US-051 AC1 (`all` → `posted`), AC4 (`assigned` temsilci → `pending_review`). */
  @Post()
  @RequirePermission('ledger.payment.create')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<PaymentView> {
    idempotencyHeaderSchema.parse({ 'Idempotency-Key': idempotencyKey });
    return await this.payments.create(
      tenant,
      paymentCreateSchema.parse(body),
      requestAuditContext(req),
    );
  }

  /** Muhasebe onay kuyruğu, temsilci girişleri, perakendecinin `posted` ödemeleri. */
  @Get()
  @RequirePermission('ledger.view')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<PaymentListView> {
    return await this.payments.list(tenant, paymentsQuerySchema.parse(query));
  }

  /** US-051 AC4: temsilci tahsilatına karar (M2: giren kendi kaydına karar veremez). */
  @Post(':id/review')
  @HttpCode(200)
  @RequirePermission('ledger.payment.review')
  async review(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<PaymentView> {
    return await this.payments.review(
      tenant,
      idSchema.parse(id),
      paymentReviewSchema.parse(body),
      requestAuditContext(req),
    );
  }
}

/** Kargocu nakdi (F5.7a, US-051 AC2, AC3). */
@Controller('api/v1/courier-cash')
export class CourierCashController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  @Get()
  @RequirePermission('ledger.courier_cash.manage')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<CourierCashListView> {
    return await this.payments.courierCash(tenant, courierCashQuerySchema.parse(query));
  }

  /** F5.7b (#134 E8): kargocunun kendi nakdi ("Üzerimdeki nakit"); yalnız kendi üyeliği. */
  @Get('mine')
  @RequirePermission('delivery.update_own')
  async mine(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<CourierCashListView> {
    return await this.payments.courierCashMine(tenant, courierCashMineQuerySchema.parse(query));
  }

  /** US-051 AC3: nakit teslim alındı (`held → handed_over`, bir kez). */
  @Post(':id/hand-over')
  @HttpCode(200)
  @RequirePermission('ledger.courier_cash.manage')
  async handOver(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Req() req: AuditHttpRequest,
  ): Promise<CourierCashView> {
    return await this.payments.handOver(tenant, idSchema.parse(id), requestAuditContext(req));
  }
}
