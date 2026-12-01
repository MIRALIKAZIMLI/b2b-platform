import { Controller, Get, Headers, Inject, Query } from '@nestjs/common';
import { type BrowseOptions, type BrowseProductPage, browseProductsQuerySchema } from '@b2b/shared';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { BrowseService } from './browse.service';

/**
 * Perakendecinin ürün listesi (openapi `GET /api/v1/browse/products`; F3.12a, US-032). İzin
 * `catalog.browse` (yetenek `buyer`); toptancı 403. Yalnız aktif bağlantılı toptancıların ürünleri.
 */
@Controller('api/v1/browse')
export class BrowseController {
  constructor(@Inject(BrowseService) private readonly browse: BrowseService) {}

  @Get('products')
  @RequirePermission('catalog.browse')
  async products(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): Promise<BrowseProductPage> {
    return await this.browse.list(tenant, browseProductsQuerySchema.parse(query), acceptLanguage);
  }

  /** F3.12b: şube ve bağlı toptancı seçenekleri (openapi `GET /api/v1/browse/options`). */
  @Get('options')
  @RequirePermission('catalog.browse')
  async options(@CurrentTenant() tenant: TenantContext): Promise<BrowseOptions> {
    return await this.browse.options(tenant);
  }
}
