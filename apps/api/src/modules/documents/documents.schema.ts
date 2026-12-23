// Belge tablosu (F4.7, US-044; data-model §4.15). İki işletmenin ortak P tablosu: siparişin
// satıcısı veya alıcısı okur, ekler ve durumunu günceller (yalnız `status, file_id, failure_code,
// updated_at`; silme yok, NFR-68). Siparişe FK (`orders` bileşik anahtarı), dosya ve kullanıcı FK'ları,
// RLS, `documents_guard` ve DEFINER'lar migration'da elle (drizzle/0054_documents.sql).
import { sql } from 'drizzle-orm';
import {
  char,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    type: text('type').notNull(),
    orderId: uuid('order_id'),
    periodFrom: date('period_from'),
    periodTo: date('period_to'),
    languageCode: char('language_code', { length: 2 }).notNull(),
    contentHash: char('content_hash', { length: 64 }).notNull(),
    fileId: uuid('file_id'),
    status: text('status').notNull(),
    failureCode: text('failure_code'),
    requestedByUserId: uuid('requested_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('documents_order_content_uq')
      .on(table.orderId, table.languageCode, table.contentHash)
      .where(sql`${table.type} = 'order_document'`),
    index('documents_seller_idx').on(table.sellerId),
    index('documents_buyer_idx').on(table.buyerId),
    check('documents_type_check', sql`${table.type} in ('order_document', 'statement')`),
    check(
      'documents_order_check',
      sql`${table.type} <> 'order_document' or ${table.orderId} is not null`,
    ),
    check('documents_status_check', sql`${table.status} in ('pending', 'ready', 'failed')`),
    check('documents_file_check', sql`(${table.status} = 'ready') = (${table.fileId} is not null)`),
    check(
      'documents_failure_check',
      sql`(${table.status} = 'failed') = (${table.failureCode} is not null)
        and (${table.failureCode} is null or ${table.failureCode} in ('RENDER_FAILED', 'STORAGE_FAILED'))`,
    ),
    check('documents_language_check', sql`${table.languageCode} ~ '^[a-z]{2}$'`),
    check('documents_content_hash_check', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
