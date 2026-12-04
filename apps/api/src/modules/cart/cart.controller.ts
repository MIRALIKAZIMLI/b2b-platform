import { Body, Controller, Get, Headers, Inject, Put, Query } from '@nestjs/common';
import { cartItemPutSchema, cartQuerySchema, type CartView } from '@b2b/shared';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { CartService } from './cart.service';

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
}
