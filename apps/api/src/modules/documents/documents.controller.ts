import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { type DocumentRefView, statementRequestSchema } from '@b2b/shared';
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
 * Sipariş belgesi ve ekstre (openapi `POST /api/v1/orders/{id}/document`, `POST /api/v1/statements`,
 * `GET /api/v1/documents/{id}`; F4.7, US-044; F5.8, US-052). İzin `documents.generate` (iki taraf); kapsam dışı / başka işletme `404`.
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

  /**
   * F5.8 ekstre (US-052 AC1): hazırsa `200` + süreli bağlantı; üretiliyorsa `202` + `pending`.
   * Kapı `documents.generate`, kapsam `ledger.view` (Mimar E6). Aynı gövde aynı belge (idempotent).
   */
  @Post('statements')
  @HttpCode(200)
  @RequirePermission('documents.generate')
  async statement(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) reply: StatusReply,
  ): Promise<DocumentRefView> {
    const result = await this.documents.requestStatement(
      tenant,
      statementRequestSchema.parse(body),
      acceptLanguage,
    );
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
