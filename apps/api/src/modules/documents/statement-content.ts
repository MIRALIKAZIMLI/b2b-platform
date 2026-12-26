// Ekstre içeriğini kurar (F5.8, US-052 AC1; Mimar E1, C1, C2): taraflar (DEFINER) + cari kaynağı
// (`LedgerService.statementSourceTx`, `/ledger/entries` ile aynı hesap) + sipariş numaraları →
// `StatementModel` + özet. API (istekte "aynı ekstre var mı") ve worker (PDF'i yazarken) aynı
// fonksiyonu kullanır. Taraf: çağıran işletme çiftin satıcısı mı alıcısı mı (belge satırından).
import { Inject, Injectable } from '@nestjs/common';
import type { DocumentLanguage } from '@b2b/shared';
import type { Tx } from '../../core/db';
import { I18nService, STATEMENT_MESSAGES, type StatementMessageKey } from '../i18n';
import { LedgerService } from '../ledger';
import { DocumentsRepository } from './documents.repository';
import { buildStatementModel, type StatementModel, statementHash } from './statement.model';

const MESSAGE_KEYS = Object.keys(STATEMENT_MESSAGES) as StatementMessageKey[];

export interface StatementContent {
  readonly model: StatementModel;
  readonly hash: string;
}

export interface StatementSubject {
  /** Çağıran işletme (bağlam). */
  readonly businessId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  /** Satıcının günü, dahil. */
  readonly from: string;
  readonly to: string;
}

@Injectable()
export class StatementContentBuilder {
  constructor(
    @Inject(DocumentsRepository) private readonly repository: DocumentsRepository,
    @Inject(LedgerService) private readonly ledger: Pick<LedgerService, 'statementSourceTx'>,
    @Inject(I18nService) private readonly i18n: Pick<I18nService, 'text'>,
  ) {}

  /** Çift okunamazsa (çağıran taraf değil, bağlantı kaydı yok) `undefined`. */
  async buildTx(
    tx: Tx,
    subject: StatementSubject,
    language: DocumentLanguage,
  ): Promise<StatementContent | undefined> {
    const parties = await this.repository.statementPartiesTx(tx, subject.sellerId, subject.buyerId);
    if (parties === undefined) return undefined;
    const side = subject.businessId === subject.sellerId ? 'seller' : 'buyer';
    const source = await this.ledger.statementSourceTx(tx, {
      businessId: subject.businessId,
      side,
      counterpartyId: side === 'seller' ? subject.buyerId : subject.sellerId,
      from: subject.from,
      to: subject.to,
    });
    if (source === undefined) return undefined;
    const orderIds = [
      ...new Set(
        source.entries.map((entry) => entry.orderId).filter((id): id is string => id !== null),
      ),
    ];
    const numbers = await this.repository.orderNumbersTx(tx, orderIds);
    const labels = await this.labels(language);
    const model = buildStatementModel({
      language,
      labels,
      from: subject.from,
      to: subject.to,
      parties,
      carry: source.carry,
      entries: source.entries.map((entry) => ({
        currency: entry.currency,
        type: entry.type,
        debit: entry.debit,
        credit: entry.credit,
        orderNumber: entry.orderId === null ? null : (numbers.get(entry.orderId) ?? null),
        note: entry.note,
        postedAt: entry.postedAt,
        runningBalance: entry.runningBalance,
      })),
    });
    return { model, hash: statementHash(model) };
  }

  /** Metinler `ui_translations`'tan (admin düzenleyebilir); satır yoksa seed metni. */
  private async labels(
    language: DocumentLanguage,
  ): Promise<Readonly<Record<StatementMessageKey, string>>> {
    const entries = await Promise.all(
      MESSAGE_KEYS.map(
        async (key) =>
          [
            key,
            (await this.i18n.text(key, language)) ?? STATEMENT_MESSAGES[key][language],
          ] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<StatementMessageKey, string>;
  }
}
