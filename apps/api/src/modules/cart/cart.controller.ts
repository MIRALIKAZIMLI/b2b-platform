import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Put, Query } from '@nestjs/common';
import {
  cartItemPutSchema,
  cartQuerySchema,
  cartSubmitSchema,
  type CartView,
  type SubmitResultView,
} from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { CartService } from './cart.service';

// openapi `IdempotencyKey` (16–64); gönderimde zorunlu (F4 §6 madde 8, R55).
const idempotencyKeySchema = z.string().min(16).max(64);

/**
 * Şube sepeti (openapi `GET /api/v1/cart`, `PUT /api/v1/cart/items`; F4.1a, US-040). İzin
 * `cart.edit` (yetenek `buyer`); toptancı 403. `branch` kapsamlı üye yalnız kendi şubesi (başka
 * şube 404), `all` kapsamlı (İşletme Admini, S7 = A) her şube.
 */
@Controller('api/v1/cart')
export class CartController {
  constructor(@Inject(CartService) private readonly cart: CartService) {}

  @Get()
  @RequirePermission('cart.edit')
  async get(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<CartView> {
    return await this.cart.get(tenant, cartQuerySchema.parse(query), acceptLanguage);
  }

  @Put('items')
  @RequirePermission('cart.edit')
  async putItem(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<CartView> {
    return await this.cart.putItem(tenant, cartItemPutSchema.parse(body), acceptLanguage);
  }

  /**
   * F4.3a (US-042, US-041 AC4): onay gerekmeyen şubede sepet toptancı başına siparişlere bölünür.
   * İzin `cart.submit`; `Idempotency-Key` zorunlu (aynı anahtarla tekrar aynı yanıt, R55).
   */
  @Post('submit')
  @HttpCode(200)
  @RequirePermission('cart.submit')
  async submit(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<SubmitResultView> {
    z.object({ 'Idempotency-Key': idempotencyKeySchema }).parse({
      'Idempotency-Key': idempotencyKey,
    });
    return await this.cart.submit(tenant, cartSubmitSchema.parse(body), acceptLanguage);
  }
}
