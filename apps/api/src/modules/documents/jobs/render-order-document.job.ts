// Belge PDF üretimi (F4.7 sipariş belgesi, US-044; F5.8 ekstre, US-052; NFR-16). Ekstre aynı iş
// ve aynı yeniden deneme yolundan geçer, içerik `StatementContentBuilder`'dan. Worker'da `documents` kuyruğunda:
// `document.requested` (API isteği) ve `order.document_prerender` (V16: onayda sipariş dilinde ön
// üretim). Kiracı bağlamı iş yükündeki işletme + kullanıcı (isteyen); her okuma ve yazma
// `withTenantTx` ile. İçerik veritabanından yeniden kurulur (`DocumentContentBuilder`), PDF yazılır,
// özel depoya `order_document` dosyası olarak konur, belge `ready` olur.
// Hata: yerleşim hatası kalıcıdır (`RENDER_FAILED`, yeniden deneme yok); depo veya veritabanı hatası
// geçicidir, `documents.render_retry_delays_seconds` beklemeleriyle yeniden denenir, liste bitince
// `STORAGE_FAILED`. Loga yalnız kimlik, deneme sayısı ve hata türü yazılır (adres, VÖEN yok).
import { Inject, Injectable } from '@nestjs/common';
import type { DocumentFailureCode } from '@b2b/shared';
import { Clock } from '../../../core/clock';
import { type Tx, withTenantTx } from '../../../core/db';
import { IdGenerator } from '../../../core/id-generator';
import { FilesService } from '../../files';
import { SettingsService } from '../../settings';
import { asDocumentLanguage, DocumentContentBuilder } from '../document-content';
import { DocumentsRepository } from '../documents.repository';
import { DocumentRenderError, RenderPdf } from '../order-document.renderer';
import { StatementContentBuilder } from '../statement-content';
import { DocumentJobs } from './document-jobs';

export const DOCUMENT_REQUESTED_EVENT = 'document.requested';
export const DOCUMENT_PRERENDER_EVENT = 'order.document_prerender';

const SECOND_MS = 1000;

export type RenderOutcome = 'ready' | 'failed' | 'retry' | 'skipped';

export interface RenderJobLog {
  warn(obj: Record<string, unknown>, msg: string): void;
}

interface PreparedDocument {
  readonly purpose: 'order_document' | 'statement';
  readonly render: () => Promise<Buffer>;
}

export interface RenderJobInput {
  readonly businessId: string;
  readonly userId: string;
  readonly documentId: string;
  /** Önceki başarısız deneme sayısı (ilk çalışma 0). */
  readonly attempt?: number;
}

@Injectable()
export class RenderOrderDocumentJob {
  constructor(
    @Inject(DocumentsRepository) private readonly repository: DocumentsRepository,
    @Inject(DocumentContentBuilder) private readonly content: DocumentContentBuilder,
    @Inject(FilesService) private readonly files: Pick<FilesService, 'storeGenerated'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(DocumentJobs) private readonly jobs: Pick<DocumentJobs, 'addRenderRetry'>,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(RenderPdf) private readonly renderPdf: Pick<RenderPdf, 'render' | 'renderStatement'>,
    @Inject(StatementContentBuilder) private readonly statements: StatementContentBuilder,
  ) {}

  /** Belge yoksa veya artık `pending` değilse atlanır (tekrar gelen olay, başka işçi bitirdi). */
  async run(input: RenderJobInput, log: RenderJobLog): Promise<RenderOutcome> {
    const attempt = input.attempt ?? 0;
    const ctx = { businessId: input.businessId, userId: input.userId };
    let failure = 'STORAGE_FAILED' as DocumentFailureCode;
    try {
      const prepared = await withTenantTx(ctx, (tx) => this.prepareTx(tx, input));
      if (prepared === undefined) return 'skipped';

      let body: Buffer;
      try {
        body = await prepared.render();
      } catch (error) {
        if (!(error instanceof DocumentRenderError)) throw error;
        failure = 'RENDER_FAILED';
        throw error;
      }
      const fileId = await this.files.storeGenerated(ctx, {
        purpose: prepared.purpose,
        contentType: 'application/pdf',
        body,
      });
      const marked = await withTenantTx(ctx, (tx) =>
        this.repository.markReadyTx(tx, input.documentId, fileId, this.clock.now()),
      );
      return marked ? 'ready' : 'skipped';
    } catch (error) {
      if (failure !== 'RENDER_FAILED' && (await this.scheduleRetry(input, attempt, log))) {
        return 'retry';
      }
      log.warn(
        {
          event: 'documents.render_failed',
          documentId: input.documentId,
          attempt,
          failureCode: failure,
          errorType: error instanceof Error ? error.name : 'unknown',
        },
        'sipariş belgesi üretilemedi',
      );
      await withTenantTx(ctx, (tx) =>
        this.repository.markFailedTx(tx, input.documentId, failure, this.clock.now()),
      );
      return 'failed';
    }
  }

  /**
   * Belge türüne göre içerik (veritabanından yeniden kurulur) ve yerleşim. F5.8 ekstre: dönem ve
   * çift belge satırından; taraf, çağıran işletme (isteyen) satıcı mı alıcı mı.
   */
  private async prepareTx(tx: Tx, input: RenderJobInput): Promise<PreparedDocument | undefined> {
    const document = await this.repository.findTx(tx, input.documentId);
    if (document?.status !== 'pending') return undefined;
    const language = asDocumentLanguage(document.languageCode);
    if (document.type === 'statement') {
      if (document.periodFrom === null || document.periodTo === null) return undefined;
      const built = await this.statements.buildTx(
        tx,
        {
          businessId: input.businessId,
          sellerId: document.sellerId,
          buyerId: document.buyerId,
          from: document.periodFrom,
          to: document.periodTo,
        },
        language,
      );
      if (built === undefined) return undefined;
      return {
        purpose: 'statement',
        render: () => this.renderPdf.renderStatement(built.model),
      };
    }
    if (document.orderId === null) return undefined;
    const order = await this.repository.findOrderTx(tx, document.orderId, null);
    if (order === undefined) return undefined;
    const built = await this.content.buildTx(tx, order, language);
    if (built === undefined) return undefined;
    return { purpose: 'order_document', render: () => this.renderPdf.render(built.model) };
  }

  /**
   * V16: onaylanan siparişin belgesi sipariş dilinde (satıcı bağlamı, onaylayan adına) açılır ve
   * hemen üretilir. Aynı içerikli belge varsa yeni satır açılmaz.
   */
  async prerender(
    input: { readonly businessId: string; readonly userId: string; readonly orderId: string },
    log: RenderJobLog,
  ): Promise<RenderOutcome> {
    const ctx = { businessId: input.businessId, userId: input.userId };
    const documentId = await withTenantTx(ctx, async (tx) => {
      const order = await this.repository.findOrderTx(tx, input.orderId, null);
      if (order === undefined) return undefined;
      const language = asDocumentLanguage(order.languageCode);
      const built = await this.content.buildTx(tx, order, language);
      if (built === undefined) return undefined;
      const id = this.ids.next();
      const inserted = await this.repository.insertTx(tx, {
        id,
        order,
        languageCode: language,
        contentHash: built.hash,
        userId: input.userId,
        now: this.clock.now(),
      });
      return inserted ? id : undefined;
    });
    if (documentId === undefined) return 'skipped';
    return await this.run({ ...input, documentId }, log);
  }

  /** Geçici hata: sıradaki bekleme varsa yeniden deneme eklenir (`true`); yoksa `false`. */
  private async scheduleRetry(
    input: RenderJobInput,
    attempt: number,
    log: RenderJobLog,
  ): Promise<boolean> {
    const delays = await this.settings.get('documents.render_retry_delays_seconds');
    const delay = delays[attempt];
    if (delay === undefined) return false;
    try {
      await this.jobs.addRenderRetry(
        {
          businessId: input.businessId,
          userId: input.userId,
          documentId: input.documentId,
          attempt: attempt + 1,
        },
        delay * SECOND_MS,
      );
      return true;
    } catch (error) {
      log.warn(
        {
          event: 'documents.retry_enqueue_failed',
          documentId: input.documentId,
          attempt,
          errorType: error instanceof Error ? error.name : 'unknown',
        },
        'belge yeniden denemesi kuyruğa eklenemedi',
      );
      return false;
    }
  }
}
