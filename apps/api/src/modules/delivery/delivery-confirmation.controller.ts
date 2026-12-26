import { Body, Controller, Headers, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { orderDisputeSchema, type OrderDetailView, orderResolveDisputeSchema } from '@b2b/shared';
import { z } from 'zod';
import { type AuditHttpRequest, requestAuditContext } from '../../core/audit';
import { RequirePermission } from '../../core/auth/access-decorators';
import { DomainError } from '../../core/errors/domain-error';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { FilesService } from '../files';
import { OrderViewsService } from '../orders';
import { DeliveryConfirmationService } from './delivery-confirmation.service';
import { DisputeResolutionService } from './dispute-resolution.service';

const idSchema = z.uuid();
// openapi `IdempotencyKey` (16–64); F5.4 itiraz çözümünde zorunlu (para; çift dokunuş tek sonuç).
const idempotencyKeySchema = z.object({ 'Idempotency-Key': z.string().min(16).max(64) });

/**
 * Teslim onayı ve itiraz (openapi `POST /api/v1/orders/{id}/confirm-delivery`, `/dispute`; F5.3a,
 * US-048 AC1–AC2) ve itiraz çözümü (`/resolve-dispute`; F5.4, AC4). Onay ve itiraz perakendecinin
 * `orders.confirm_delivery` (`all` / `branch`) yetkilisi. Yanıt
 * güncel sipariş (`Order`). İsteğe bağlı `Idempotency-Key` genel interceptor'la (çift dokunuş).
 */
@Controller('api/v1/orders')
export class DeliveryConfirmationController {
  constructor(
    @Inject(DeliveryConfirmationService)
    private readonly confirmations: DeliveryConfirmationService,
    @Inject(DisputeResolutionService) private readonly resolutions: DisputeResolutionService,
    @Inject(OrderViewsService) private readonly views: OrderViewsService,
    @Inject(FilesService) private readonly files: Pick<FilesService, 'readyFile'>,
  ) {}

  @Post(':id/confirm-delivery')
  @HttpCode(200)
  @RequirePermission('orders.confirm_delivery')
  async confirm(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Req() req: AuditHttpRequest,
  ): Promise<OrderDetailView> {
    const orderId = idSchema.parse(id);
    await this.confirmations.confirm(tenant, orderId, requestAuditContext(req));
    return await this.views.detail(tenant, orderId);
  }

  @Post(':id/dispute')
  @HttpCode(201)
  @RequirePermission('orders.confirm_delivery')
  async dispute(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<OrderDetailView> {
    const orderId = idSchema.parse(id);
    const input = orderDisputeSchema.parse(body);
    // Dosya doğrulaması işlem dışında (FilesService kendi bağlantısını açar); DB bekçisi ikinci kez denetler.
    if (input.fileId !== undefined) await this.assertPhoto(tenant, input.fileId);
    await this.confirmations.dispute(tenant, orderId, input, requestAuditContext(req));
    return await this.views.detail(tenant, orderId);
  }

  /**
   * `POST /orders/{id}/resolve-dispute` (F5.4, US-048 AC4). Toptancının `orders.resolve_dispute`
   * (`all`) yetkilisi; `Idempotency-Key` zorunlu (yoksa `422`). Yanıt güncel sipariş (`Order`).
   */
  @Post(':id/resolve-dispute')
  @HttpCode(200)
  @RequirePermission('orders.resolve_dispute')
  async resolveDispute(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() req: AuditHttpRequest,
  ): Promise<OrderDetailView> {
    idempotencyKeySchema.parse({ 'Idempotency-Key': idempotencyKey });
    const orderId = idSchema.parse(id);
    const input = orderResolveDisputeSchema.parse(body);
    await this.resolutions.resolve(tenant, orderId, input, requestAuditContext(req));
    return await this.views.detail(tenant, orderId);
  }

  /** Bu perakendecinin `dispute_photo` amaçlı `ready` dosyası değilse `422 VALIDATION_FAILED`. */
  private async assertPhoto(tenant: TenantContext, fileId: string): Promise<void> {
    try {
      await this.files.readyFile(tenant, fileId, 'dispute_photo');
    } catch (error) {
      if (error instanceof DomainError && ['NOT_FOUND', 'FILE_INVALID'].includes(error.code)) {
        throw new DomainError('VALIDATION_FAILED', { fileId: ['invalid'] });
      }
      throw error;
    }
  }
}
