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
  Res,
} from '@nestjs/common';
import {
  courierDeliveryListQuerySchema,
  deliveryDeliveredSchema,
  deliveryFailedSchema,
  type CourierDeliveryListView,
  type CourierListView,
  deliveryAssignSchema,
  deliveryListQuerySchema,
  type DeliveryListView,
  type DeliveryView,
} from '@b2b/shared';
import { z } from 'zod';
import { type AuditHttpRequest, requestAuditContext } from '../../core/audit';
import { RequirePermission } from '../../core/auth/access-decorators';
import { DomainError } from '../../core/errors/domain-error';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { DeliveryService } from './delivery.service';

const idSchema = z.uuid();
// openapi `IdempotencyKey` (16–64); "Teslim ettim"de zorunlu (çevrimdışı kuyruk tekrar gönderir).
const idempotencyKeySchema = z.string().min(16).max(64);

/** Yanıt durum kodunu ayarlayan en küçük arayüz (Fastify reply). */
interface StatusReply {
  status(code: number): unknown;
}

/**
 * Kargocu atama (openapi `POST /api/v1/orders/{id}/delivery`; F5.1a, US-046 AC1). Yalnız siparişin
 * satıcısı; başka işletmenin veya kapsam dışı sipariş `404`. İlk atama `201`, yeniden atama `200`.
 */
@Controller('api/v1/orders')
export class OrderDeliveryController {
  constructor(@Inject(DeliveryService) private readonly deliveries: DeliveryService) {}

  @Post(':id/delivery')
  @RequirePermission('delivery.assign')
  async assign(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<DeliveryView> {
    const result = await this.deliveries.assign(
      tenant,
      idSchema.parse(id),
      deliveryAssignSchema.parse(body),
      requestAuditContext(req),
    );
    reply.status(result.created ? 201 : 200);
    return result.delivery;
  }
}

/** Teslimatlar (openapi `delivery` etiketi; F5.1a). Kargocu uçları yalnız kendi teslimatı (R57). */
@Controller('api/v1/deliveries')
export class DeliveriesController {
  constructor(@Inject(DeliveryService) private readonly deliveries: DeliveryService) {}

  /** F5.1b toptancı listesi; `delivery.view` (all / warehouse). */
  @Get()
  @RequirePermission('delivery.view')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<DeliveryListView> {
    return await this.deliveries.list(tenant, deliveryListQuerySchema.parse(query));
  }

  /** E2: atanabilir kargocular (ad; telefon yok). */
  @Get('couriers')
  @RequirePermission('delivery.assign')
  async couriers(@CurrentTenant() tenant: TenantContext): Promise<CourierListView> {
    return await this.deliveries.couriers(tenant);
  }

  /** US-046 AC3: kargocunun teslim edilmemiş teslimatları (S1 = A tutar). */
  @Get('mine')
  @RequirePermission('delivery.update_own')
  async mine(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
  ): Promise<CourierDeliveryListView> {
    return await this.deliveries.mine(tenant, courierDeliveryListQuerySchema.parse(query));
  }

  /** US-046 AC2: "Yola çıktım" (stok düşer, sipariş `shipped`). */
  @Post(':id/depart')
  @HttpCode(200)
  @RequirePermission('delivery.update_own')
  async depart(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<DeliveryView> {
    return await this.deliveries.depart(tenant, idSchema.parse(id));
  }

  /** US-047 AC1–AC3: "Teslim ettim" (kanıt; sipariş onay bekler). `Idempotency-Key` zorunlu. */
  @Post(':id/delivered')
  @HttpCode(200)
  @RequirePermission('delivery.update_own')
  async delivered(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ): Promise<DeliveryView> {
    z.object({ 'Idempotency-Key': idempotencyKeySchema }).parse({
      'Idempotency-Key': idempotencyKey,
    });
    return await this.deliveries.delivered(
      tenant,
      idSchema.parse(id),
      deliveryDeliveredSchema.parse(body ?? {}),
    );
  }

  /**
   * F5.5 (US-049 AC2): dış kargo "Teslim edildi" (toptancı; `delivery.assign` kapsamı). Gövde yok,
   * zaman sunucunun. İsteğe bağlı `Idempotency-Key` genel interceptor'la.
   */
  @Post(':id/carrier-delivered')
  @HttpCode(200)
  @RequirePermission('delivery.assign')
  async carrierDelivered(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<DeliveryView> {
    // F5.7a (Mimar C2): dış kargo yolu nakit almaz; kapıda tahsilat yalnız kendi kargocunun `/delivered`'ı.
    if (typeof body === 'object' && body !== null && 'cashCollected' in body) {
      throw new DomainError('VALIDATION_FAILED', { reason: 'CASH_COLLECTION_OWN_COURIER_ONLY' });
    }
    return await this.deliveries.carrierDelivered(
      tenant,
      idSchema.parse(id),
      requestAuditContext(req),
    );
  }

  /** US-047 AC4: "Teslim edilemedi" (deneme kaydı; sipariş `shipped` kalır). */
  @Post(':id/failed')
  @HttpCode(200)
  @RequirePermission('delivery.update_own')
  async failed(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DeliveryView> {
    return await this.deliveries.failed(
      tenant,
      idSchema.parse(id),
      deliveryFailedSchema.parse(body),
    );
  }
}
