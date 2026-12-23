import { Module } from '@nestjs/common';
import { OutboxModule } from '../../core/outbox';
import { FilesModule, FilesWorkerModule } from '../files';
import { I18nModule } from '../i18n';
import { SettingsModule } from '../settings';
import { DocumentContentBuilder } from './document-content';
import { DocumentsController } from './documents.controller';
import { DocumentsProcessor } from './documents.processor';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService } from './documents.service';
import { BullDocumentJobs, DocumentJobs } from './jobs/document-jobs';
import { RenderOrderDocumentJob } from './jobs/render-order-document.job';
import { RenderPdf } from './order-document.renderer';

/**
 * Sipariş belgesi (c4 §2 `documents`; F4.7, US-044). Bağımlılık yönü documents → orders, files,
 * i18n (c4 §1). API: istek ve durum ucu; PDF worker'da üretilir.
 */
@Module({
  imports: [OutboxModule, FilesModule, I18nModule],
  controllers: [DocumentsController],
  providers: [DocumentsRepository, DocumentContentBuilder, DocumentsService],
})
export class DocumentsModule {}

/** Worker (F4.7): `documents` kuyruğu tüketicisi. Depo ve kuyruklar global modüllerden gelir. */
@Module({
  imports: [FilesWorkerModule, I18nModule, SettingsModule],
  providers: [
    DocumentsRepository,
    DocumentContentBuilder,
    RenderPdf,
    RenderOrderDocumentJob,
    DocumentsProcessor,
    { provide: DocumentJobs, useClass: BullDocumentJobs },
  ],
})
export class DocumentsWorkerModule {}
