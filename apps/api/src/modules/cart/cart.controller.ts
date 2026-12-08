import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  cartApproveSchema,
  cartItemPutSchema,
  cartQuerySchema,
  cartReturnSchema,
  cartSubmitSchema,
  type CartView,
  type SubmitPendingView,
  type SubmitResultView,
} from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { CartService } from './cart.service';

// openapi `IdempotencyKey` (16–64); gönderimde zorunlu (F4 §6 madde 8, R55).
const idempotencyKeySchema = z.string().min(16).max(64);

function requireIdempotencyKey(value: string | undefined): void {
  z.object({ 'Idempotency-Key': idempotencyKeySchema }).parse({ 'Idempotency-Key': value });
}

/** `202` için yanıt durum kodu (Fastify reply; idempotens kaydı bu kodu saklar). */
interface StatusReply {
  status(code: number): unknown;
}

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
   * F4.3a (US-042, US-041 AC4): onay gerekmeyen şubede sepet toptancı başına siparişlere bölünür
   * (`200`). F4.2a (US-041 AC1): onay gerekiyorsa sepet onaya gider (`202`; K1 = A: bu şubenin
   * onaylayıcısının gönderimi onaya düşmez). İzin `cart.submit`; `Idempotency-Key` zorunlu (R55).
   */
  @Post('submit')
  @HttpCode(200)
  @RequirePermission('cart.submit')
  async submit(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<SubmitResultView | SubmitPendingView> {
    requireIdempotencyKey(idempotencyKey);
    const outcome = await this.cart.submit(tenant, cartSubmitSchema.parse(body), acceptLanguage);
    if (outcome.kind === 'pending') reply.status(202);
    return outcome.result;
  }

  /**
   * F4.2a (US-041 AC2): şube admini onaylar ve gönderir. İzin `cart.approve`; `Idempotency-Key`
   * zorunlu (R55).
   */
  @Post('approve')
  @HttpCode(200)
  @RequirePermission('cart.approve')
  async approve(
    @CurrentTenant() tenant: TenantContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<SubmitResultView> {
    requireIdempotencyKey(idempotencyKey);
    return await this.cart.approve(tenant, cartApproveSchema.parse(body), acceptLanguage);
  }

  /** F4.2a (US-041 AC3): şube admini notla geri gönderir. İzin `cart.approve`. */
  @Post('return')
  @HttpCode(200)
  @RequirePermission('cart.approve')
  async returnCart(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<CartView> {
    return await this.cart.returnCart(tenant, cartReturnSchema.parse(body), acceptLanguage);
  }
}
