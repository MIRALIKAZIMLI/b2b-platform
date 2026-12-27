// Sipariş belgesi ve ekstre istekleri (F4.7, US-044; F5.8, US-052; openapi
// `POST /orders/{id}/document`, `POST /statements`, `GET /documents/{id}`). İzin `documents.generate`; kapsam `orderScope(…, 'documents.generate')`
// (satıcıda all / assigned, alıcıda all / branch; kapsam dışı `404`). Belge içerik özetiyle tekildir
// (plan T4): hazırsa aynısı döner, yoksa `pending` satır + outbox `document.requested` (worker).
// `failed` belge yeni istekte yeniden kuyruğa alınır. Hesap ve içerik yalnız sunucuda.
import { Inject, Injectable } from '@nestjs/common';
import {
  type DocumentRefView,
  type DocumentStatus,
  orderDocumentAllowed,
  type StatementRequest,
  statementRangeDays,
} from '@b2b/shared';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import { FilesService } from '../files';
import { I18nService } from '../i18n';
import { LedgerService } from '../ledger';
import { orderScope } from '../orders';
import { SettingsService } from '../settings';
import { asDocumentLanguage, DocumentContentBuilder } from './document-content';
import { type DocumentRow, DocumentsRepository } from './documents.repository';
import { StatementContentBuilder } from './statement-content';

interface Found {
  readonly id: string;
  readonly status: DocumentStatus;
  readonly file: { readonly bucket: 'public' | 'private'; readonly objectKey: string } | undefined;
}

export interface DocumentRequestResult {
  /** `true` → `200` (hazır), `false` → `202` (üretiliyor). */
  readonly ready: boolean;
  readonly document: DocumentRefView;
}

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DocumentsRepository) private readonly repository: DocumentsRepository,
    @Inject(DocumentContentBuilder) private readonly content: DocumentContentBuilder,
    @Inject(StatementContentBuilder) private readonly statements: StatementContentBuilder,
    @Inject(LedgerService)
    private readonly ledger: Pick<LedgerService, 'statementCounterpartyVisibleTx'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(FilesService) private readonly files: Pick<FilesService, 'objectReadUrl'>,
    @Inject(I18nService) private readonly i18n: Pick<I18nService, 'language'>,
    @Inject(OutboxWriter) private readonly outbox: Pick<OutboxWriter, 'write'>,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async request(
    tenant: TenantContext,
    orderId: string,
    acceptLanguage: string | undefined,
  ): Promise<DocumentRequestResult> {
    const language = asDocumentLanguage(await this.i18n.language(acceptLanguage));
    const scope = orderScope(tenant, 'documents.generate');
    const found = await withTenantTx(tenant, async (tx): Promise<Found> => {
      const order = await this.repository.findOrderTx(tx, orderId, {
        businessId: tenant.businessId,
        scope,
      });
      if (order === undefined) throw new DomainError('NOT_FOUND');
      if (!orderDocumentAllowed(order.status, order.approvedAt)) {
        throw new DomainError('ORDER_DOCUMENT_NOT_AVAILABLE', { status: order.status });
      }
      const built = await this.content.buildTx(tx, order, language);
      if (built === undefined) throw new DomainError('NOT_FOUND');

      const now = this.clock.now();
      const id = this.ids.next();
      const inserted = await this.repository.insertTx(tx, {
        id,
        order,
        languageCode: language,
        contentHash: built.hash,
        userId: tenant.userId,
        now,
      });
      if (inserted) {
        await this.enqueueTx(tx, tenant, id);
        return { id, status: 'pending', file: undefined };
      }
      // Aynı içerik daha önce (veya eşzamanlı başka istekle) istenmiş.
      const existing = await this.repository.findByContentTx(tx, order.id, language, built.hash);
      if (existing === undefined) throw new DomainError('NOT_FOUND');
      if (
        existing.status === 'failed' &&
        (await this.repository.retryFailedTx(tx, existing.id, now))
      ) {
        await this.enqueueTx(tx, tenant, existing.id);
        return { id: existing.id, status: 'pending', file: undefined };
      }
      return await this.foundTx(tx, existing);
    });
    const document = await this.view(tenant, found);
    return { ready: document.status === 'ready', document };
  }

  /**
   * F5.8 `POST /statements` (US-052 AC1; Mimar E6, C1, C2). Kapı `documents.generate` (uç), kapsam
   * `ledger.view` (temsilcide yalnız atandığı müşteri; görünmeyen karşı taraf `404`). Dönem satıcının
   * günü; en uzun `documents.statement_max_days` (aşarsa `422`). Aynı çift, dönem, dil ve içerik tek
   * belge (hazırsa `200`); yoksa `pending` satır + outbox `document.requested` (iş yükünde yalnız kimlik).
   */
  async requestStatement(
    tenant: TenantContext,
    body: StatementRequest,
    acceptLanguage: string | undefined,
  ): Promise<DocumentRequestResult> {
    const language = asDocumentLanguage(await this.i18n.language(acceptLanguage));
    // Ayar işlemin dışında okunur (kendi bağlantısı; Mimar C1).
    const maxDays = await this.settings.get('documents.statement_max_days');
    if (statementRangeDays(body.from, body.to) > maxDays) {
      throw new DomainError('VALIDATION_FAILED', { reason: 'STATEMENT_RANGE_TOO_LONG', maxDays });
    }
    const found = await withTenantTx(tenant, async (tx): Promise<Found> => {
      const { visible, side } = await this.ledger.statementCounterpartyVisibleTx(
        tx,
        tenant,
        body.counterpartyId,
      );
      if (!visible) throw new DomainError('NOT_FOUND');
      const subject = {
        businessId: tenant.businessId,
        sellerId: side === 'seller' ? tenant.businessId : body.counterpartyId,
        buyerId: side === 'seller' ? body.counterpartyId : tenant.businessId,
        from: body.from,
        to: body.to,
      };
      const built = await this.statements.buildTx(tx, subject, language);
      if (built === undefined) throw new DomainError('NOT_FOUND');

      const now = this.clock.now();
      const id = this.ids.next();
      const key = {
        sellerId: subject.sellerId,
        buyerId: subject.buyerId,
        from: subject.from,
        to: subject.to,
        languageCode: language,
        contentHash: built.hash,
      };
      if (await this.repository.insertStatementTx(tx, { ...key, id, userId: tenant.userId, now })) {
        await this.enqueueTx(tx, tenant, id);
        return { id, status: 'pending', file: undefined };
      }
      const existing = await this.repository.findStatementByContentTx(tx, key);
      if (existing === undefined) throw new DomainError('NOT_FOUND');
      if (
        existing.status === 'failed' &&
        (await this.repository.retryFailedTx(tx, existing.id, now))
      ) {
        await this.enqueueTx(tx, tenant, existing.id);
        return { id: existing.id, status: 'pending', file: undefined };
      }
      return await this.foundTx(tx, existing);
    });
    const document = await this.view(tenant, found);
    return { ready: document.status === 'ready', document };
  }

  async get(tenant: TenantContext, documentId: string): Promise<DocumentRefView> {
    const scope = orderScope(tenant, 'documents.generate');
    const found = await withTenantTx(tenant, async (tx) => {
      const row =
        (await this.repository.findInScopeTx(tx, documentId, tenant.businessId, scope)) ??
        (await this.statementInScopeTx(tx, tenant, documentId));
      if (row === undefined) throw new DomainError('NOT_FOUND');
      return await this.foundTx(tx, row);
    });
    return await this.view(tenant, found);
  }

  /** F5.8: ekstre belgesi, karşı tarafı çağıranın `ledger.view` kapsamındaysa (değilse yok). */
  private async statementInScopeTx(
    tx: Tx,
    tenant: TenantContext,
    documentId: string,
  ): Promise<DocumentRow | undefined> {
    const row = await this.repository.findTx(tx, documentId);
    if (row?.type !== 'statement') return undefined;
    const counterpartyId = row.sellerId === tenant.businessId ? row.buyerId : row.sellerId;
    const { visible, side } = await this.ledger.statementCounterpartyVisibleTx(
      tx,
      tenant,
      counterpartyId,
    );
    const mine = side === 'seller' ? row.sellerId : row.buyerId;
    return visible && mine === tenant.businessId ? row : undefined;
  }

  /** Hazır belgenin dosya nesnesi (işlem içinde); bağlantı işlem bittikten sonra kurulur. */
  private async foundTx(tx: Tx, row: DocumentRow): Promise<Found> {
    if (row.status !== 'ready') return { id: row.id, status: row.status, file: undefined };
    // `ready` belgenin dosyası her zaman var (guard); yoksa üretiliyor gibi görünür.
    const file = await this.repository.fileRefTx(tx, row.id);
    return file === undefined
      ? { id: row.id, status: 'pending', file: undefined }
      : { id: row.id, status: 'ready', file };
  }

  private async view(tenant: TenantContext, found: Found): Promise<DocumentRefView> {
    if (found.file === undefined) {
      return { id: found.id, status: found.status, downloadUrl: null };
    }
    const downloadUrl = await this.files.objectReadUrl(found.file, tenant.businessId);
    return { id: found.id, status: 'ready', downloadUrl };
  }

  private async enqueueTx(tx: Tx, tenant: TenantContext, documentId: string): Promise<void> {
    await this.outbox.write(tx, {
      type: 'document.requested',
      aggregateType: 'document',
      aggregateId: documentId,
      businessIds: [tenant.businessId],
      payload: { documentId, userId: tenant.userId },
    });
  }
}
