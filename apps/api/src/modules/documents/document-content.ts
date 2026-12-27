// Belge içeriğini kurar (F4.7): sipariş + satırlar + taraflar → `OrderDocumentModel` + özet.
// API (istekte "aynı belge var mı") ve worker (PDF'i yazarken) aynı fonksiyonu kullanır.
import { Inject, Injectable } from '@nestjs/common';
import { DOCUMENT_LANGUAGES, type DocumentLanguage } from '@b2b/shared';
import type { Tx } from '../../core/db';
import { DOCUMENT_MESSAGES, type DocumentMessageKey, I18nService } from '../i18n';
import { type DocumentOrderRow, DocumentsRepository } from './documents.repository';
import {
  buildOrderDocumentModel,
  type OrderDocumentModel,
  orderDocumentHash,
} from './order-document.model';

const MESSAGE_KEYS = Object.keys(DOCUMENT_MESSAGES) as DocumentMessageKey[];

export function asDocumentLanguage(value: string): DocumentLanguage {
  return (DOCUMENT_LANGUAGES as readonly string[]).includes(value)
    ? (value as DocumentLanguage)
    : 'az';
}

export interface DocumentContent {
  readonly model: OrderDocumentModel;
  readonly hash: string;
}

@Injectable()
export class DocumentContentBuilder {
  constructor(
    @Inject(DocumentsRepository) private readonly repository: DocumentsRepository,
    @Inject(I18nService) private readonly i18n: Pick<I18nService, 'text'>,
  ) {}

  /** Taraflar okunamazsa (çağıran taraf değil) `undefined`. */
  async buildTx(
    tx: Tx,
    order: DocumentOrderRow,
    language: DocumentLanguage,
  ): Promise<DocumentContent | undefined> {
    const parties = await this.repository.partiesTx(tx, order.id);
    if (parties === undefined) return undefined;
    const items = await this.repository.itemsTx(tx, order.id);
    const labels = await this.labels(language);
    const model = buildOrderDocumentModel({
      language,
      labels,
      order,
      items,
      parties,
      cancelled: order.status === 'cancelled',
    });
    return { model, hash: orderDocumentHash(model) };
  }

  /** Metinler `ui_translations`'tan (admin düzenleyebilir); satır yoksa seed metni. */
  private async labels(
    language: DocumentLanguage,
  ): Promise<Readonly<Record<DocumentMessageKey, string>>> {
    const entries = await Promise.all(
      MESSAGE_KEYS.map(
        async (key) =>
          [key, (await this.i18n.text(key, language)) ?? DOCUMENT_MESSAGES[key][language]] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<DocumentMessageKey, string>;
  }
}
