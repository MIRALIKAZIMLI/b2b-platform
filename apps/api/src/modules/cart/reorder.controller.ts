import { Controller, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import type { ReorderResultView } from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { CartService } from './cart.service';

const idSchema = z.uuid();

/**
 * Tekrar sipariş (openapi `POST /api/v1/orders/{id}/reorder`; F4.8, US-045 AC1). Uç `orders`
 * yolundadır ama sepete yazar: bağımlılık yönü `cart → orders` (c4 §2), bu yüzden `cart` modülünde.
 * İzin `cart.edit` (yetenek `buyer`; toptancı 403). Idempotency-Key gerekmez (K2 = A: ikinci çağrı
 * aynı sonucu verir).
 */
@Controller('api/v1/orders')
export class ReorderController {
  constructor(@Inject(CartService) private readonly cart: CartService) {}

  @Post(':id/reorder')
  @HttpCode(200)
  @RequirePermission('cart.edit')
  async reorder(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<ReorderResultView> {
    return await this.cart.reorder(tenant, idSchema.parse(id), acceptLanguage);
  }
}
