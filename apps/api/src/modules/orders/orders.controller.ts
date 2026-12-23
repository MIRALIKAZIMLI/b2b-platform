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
} from '@nestjs/common';
import {
  orderApproveSchema,
  orderCancelSchema,
  type OrderDecisionView,
  type OrderDetailView,
  orderListQuerySchema,
  type OrderListView,
  orderRejectSchema,
} from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { OrderViewsService } from './order-views.service';
import { OrdersService } from './orders.service';

// openapi `IdempotencyKey` (16–64); onayda zorunlu (F4 §6 madde 8, R55).
const idempotencyKeySchema = z.string().min(16).max(64);
const idSchema = z.uuid();

/**
 * Toptancının sipariş kararı (openapi `POST /api/v1/orders/{id}/approve|reject|prepare`; F4.4a,
 * US-043). Yalnız siparişin satıcısı; başka işletmenin veya olmayan sipariş `404`. Liste ve
 * detay (F4.6a) iki taraf için `orders.view` kapsamıyla; iptal (F4.5) iki taraf için.
 */
@Controller('api/v1/orders')
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(OrderViewsService) private readonly views: OrderViewsService,
  ) {}

  /** F4.6a: satıcı veya alıcı bakışı; kapsam `orders.view` (all / branch / assigned / warehouse). */
  @Get()
  @RequirePermission('orders.view')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<OrderListView> {
    return await this.views.list(tenant, orderListQuerySchema.parse(query));
  }

  /** F4.6a: satırlar, değişiklik gerekçeleri, durum geçmişi; kapsam dışı `404`. */
  @Get(':id')
  @RequirePermission('orders.view')
  async detail(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<OrderDetailView> {
    return await this.views.detail(tenant, idSchema.parse(id));
  }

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

  /**
   * F4.5 (state-machines §3). Perakendeci `orders.cancel_own` (`submitted`), toptancı
   * `orders.cancel` (`approved` / `preparing`; stok geri bırakılır). Gerekçe zorunlu.
   */
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission('orders.cancel', 'orders.cancel_own')
  async cancel(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<OrderDecisionView> {
    return await this.orders.cancel(tenant, idSchema.parse(id), orderCancelSchema.parse(body));
  }
}
