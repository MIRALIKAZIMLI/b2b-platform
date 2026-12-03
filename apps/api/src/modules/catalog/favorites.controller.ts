import { Controller, Delete, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { FavoritesService } from './favorites.service';

const idSchema = z.uuid();

/**
 * Favoriler (openapi `PUT|DELETE /api/v1/favorites/{productId}`; F3.14, US-045 AC2). İzin
 * `catalog.browse` (yetenek `buyer`); toptancı 403. Liste `GET /browse/products?favorites=true`.
 */
@Controller('api/v1/favorites')
export class FavoritesController {
  constructor(@Inject(FavoritesService) private readonly favorites: FavoritesService) {}

  @Put(':productId')
  @HttpCode(204)
  @RequirePermission('catalog.browse')
  async add(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.favorites.add(tenant, idSchema.parse(productId));
  }

  @Delete(':productId')
  @HttpCode(204)
  @RequirePermission('catalog.browse')
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.favorites.remove(tenant, idSchema.parse(productId));
  }
}
