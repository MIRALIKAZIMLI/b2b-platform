import { Body, Controller, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { orderApproveSchema, type OrderDecisionView, orderRejectSchema } from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { OrdersService } from './orders.service';

// openapi `IdempotencyKey` (16–64); onayda zorunlu (F4 §6 madde 8, R55).
const idempotencyKeySchema = z.string().min(16).max(64);
const idSchema = z.uuid();

/**
 * Toptancının sipariş kararı (openapi `POST /api/v1/orders/{id}/approve|reject|prepare`; F4.4a,
 * US-043). Yalnız siparişin satıcısı; başka işletmenin veya olmayan sipariş `404`. Liste ve
 * detay F4.6a, iptal F4.5.
 */
@Controller('api/v1/orders')
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  /** US-043 AC1, AC2, AC4; US-039 AC2. İzin `orders.approve`; `Idempotency-Key` zorunlu. */
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('orders.approve')
  async approve(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ): Promise<OrderDecisionView> {
    z.object({ 'Idempotency-Key': idempotencyKeySchema }).parse({
      'Idempotency-Key': idempotencyKey,
    });
    return await this.orders.approve(
      tenant,
      idSchema.parse(id),
      orderApproveSchema.parse(body ?? {}),
    );
  }

  /** US-043 AC3. İzin `orders.approve` (state-machines §3); gerekçe zorunlu. */
  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermission('orders.approve')
  async reject(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<OrderDecisionView> {
    return await this.orders.reject(tenant, idSchema.parse(id), orderRejectSchema.parse(body));
  }

  /** US-043 AC5. İzin `orders.prepare` (`warehouse` kapsamı yalnız kendi deposu). */
  @Post(':id/prepare')
  @HttpCode(200)
  @RequirePermission('orders.prepare')
  async prepare(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<OrderDecisionView> {
    return await this.orders.prepare(tenant, idSchema.parse(id));
  }
}
