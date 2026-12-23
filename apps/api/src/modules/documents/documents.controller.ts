import { Controller, Get, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { DocumentRefView } from '@b2b/shared';
import { z } from 'zod';
import { RequirePermission } from '../../core/auth/access-decorators';
import { CurrentTenant, type TenantContext } from '../../core/tenant-context';
import { DocumentsService } from './documents.service';

const idSchema = z.uuid();

/** `202` için yanıt durum kodu (Fastify reply). */
interface StatusReply {
  status(code: number): unknown;
}

/**
 * Sipariş belgesi (openapi `POST /api/v1/orders/{id}/document`, `GET /api/v1/documents/{id}`;
 * F4.7, US-044). İzin `documents.generate` (iki taraf); kapsam dışı / başka işletme `404`.
 */
@Controller('api/v1')
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  /** Hazırsa `200` + süreli bağlantı; üretiliyorsa `202` + `pending`. Gövde yok, idempotent. */
  @Post('orders/:id/document')
  @HttpCode(200)
  @RequirePermission('documents.generate')
  async request(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<DocumentRefView> {
    const result = await this.documents.request(tenant, idSchema.parse(id), acceptLanguage);
    if (!result.ready) reply.status(202);
    return result.document;
  }

  @Get('documents/:id')
  @RequirePermission('documents.generate')
  async get(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<DocumentRefView> {
    return await this.documents.get(tenant, idSchema.parse(id));
  }
}
