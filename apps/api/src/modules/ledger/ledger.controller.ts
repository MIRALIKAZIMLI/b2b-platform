import { Body, Controller, Get, Headers, Inject, Post, Query, Req } from '@nestjs/common';
import {
  ledgerAdjustmentSchema,
  type LedgerBalanceListView,
  ledgerBalancesQuerySchema,
  ledgerEntriesQuerySchema,
  type LedgerEntryPageView,
  type LedgerEntryView,
  ledgerOpeningBalanceSchema,
} from '@b2b/shared';
import { z } from 'zod';
import { type AuditHttpRequest, requestAuditContext } from '../../core/audit';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { LedgerService } from './ledger.service';

// openapi `IdempotencyKey` (16–64); açılış ve düzeltmede zorunlu (çift tıklama tek kayıt).
const idempotencyHeaderSchema = z.object({ 'Idempotency-Key': z.string().min(16).max(64) });

/** Cari (openapi `ledger` etiketi; F5.6a, US-050). Kapsam servis katmanında (`ledgerScope`). */
@Controller('api/v1/ledger')
export class LedgerController {
  constructor(@Inject(LedgerService) private readonly ledger: LedgerService) {}

  /** US-050 AC3: karşı taraf × para birimi bakiyesi (iki taraf). */
  @Get('balances')
  @RequirePermission('ledger.view')
  async balances(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<LedgerBalanceListView> {
    return await this.ledger.balances(tenant, ledgerBalancesQuerySchema.parse(query));
  }

  /** US-050 AC2: hareketler, devir, yürüyen bakiye. */
  @Get('entries')
  @RequirePermission('ledger.view')
  async entries(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<LedgerEntryPageView> {
    return await this.ledger.entries(tenant, ledgerEntriesQuerySchema.parse(query));
  }

  /** S5 = A: açılış bakiyesi (çift + para birimi başına bir kez). */
  @Post('opening-balances')
  @RequirePermission('ledger.adjust')
  async openingBalance(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<LedgerEntryView> {
    idempotencyHeaderSchema.parse({ 'Idempotency-Key': idempotencyKey });
    return await this.ledger.postOpeningBalance(
      tenant,
      ledgerOpeningBalanceSchema.parse(body),
      requestAuditContext(req),
    );
  }

  /** S6 = A: elle cari düzeltmesi. */
  @Post('adjustments')
  @RequirePermission('ledger.adjust')
  async adjustment(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<LedgerEntryView> {
    idempotencyHeaderSchema.parse({ 'Idempotency-Key': idempotencyKey });
    return await this.ledger.postAdjustment(
      tenant,
      ledgerAdjustmentSchema.parse(body),
      requestAuditContext(req),
    );
  }
}
