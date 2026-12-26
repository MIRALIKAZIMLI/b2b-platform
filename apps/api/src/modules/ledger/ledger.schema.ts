// Cari kayıtları (F5.6a; data-model §4.14, ADR-0020; US-050; R63–R65, R68). Satıcı–alıcı çiftinin
// ortak P tablosu: taraflar okur, yalnız satıcı ekler; kayıt asla güncellenmez ya da silinmez
// (`app_user`'a UPDATE/DELETE izni yok, `ledger_entries_immutable` tetikleyicisi). RLS, bekçi,
// çift şartı ve DEFINER `ledger_counterparties` migration'da elle (drizzle/0058_ledger.sql).
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  char,
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { businesses } from '../businesses';
import { orders } from '../orders';

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').primaryKey(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => businesses.id),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => businesses.id),
    currencyCode: char('currency_code', { length: 3 }).notNull(),
    type: text('type').notNull(),
    debit: numeric('debit', { precision: 14, scale: 2 }).notNull().default('0'),
    credit: numeric('credit', { precision: 14, scale: 2 }).notNull().default('0'),
    orderId: uuid('order_id').references(() => orders.id),
    paymentId: uuid('payment_id'),
    reversesEntryId: uuid('reverses_entry_id').references((): AnyPgColumn => ledgerEntries.id),
    dueDate: date('due_date'),
    note: text('note'),
    postedAt: timestamp('posted_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('ledger_entries_pair_posted_idx').on(
      table.sellerId,
      table.buyerId,
      table.currencyCode,
      table.postedAt,
    ),
    index('ledger_entries_buyer_idx').on(table.buyerId),
    // R63: bir siparişin borcu tek kez (F5.3a yazar).
    uniqueIndex('ledger_entries_order_delivered_uq')
      .on(table.orderId)
      .where(sql`${table.type} = 'order_delivered'`),
    // S5 = A: çift + para birimi başına tek açılış bakiyesi.
    uniqueIndex('ledger_entries_opening_uq')
      .on(table.sellerId, table.buyerId, table.currencyCode)
      .where(sql`${table.type} = 'opening_balance'`),
    // Bir kayıt en çok bir kez ters çevrilir.
    uniqueIndex('ledger_entries_reverses_uq').on(table.reversesEntryId),
    // F5.7a: ödeme başına tek alacak (`payment_id` FK'sı 0061'de elle; döngüsel içe aktarma yok).
    uniqueIndex('ledger_entries_payment_uq')
      .on(table.paymentId)
      .where(sql`${table.type} = 'payment'`),
    check(
      'ledger_entries_type_check',
      sql`${table.type} in ('order_delivered', 'payment', 'adjustment', 'reversal', 'opening_balance')`,
    ),
    check('ledger_entries_currency_check', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check('ledger_entries_pair_check', sql`${table.sellerId} <> ${table.buyerId}`),
    check(
      'ledger_entries_amount_check',
      sql`${table.debit} >= 0 and ${table.credit} >= 0 and ((${table.debit} > 0) <> (${table.credit} > 0))`,
    ),
    check(
      'ledger_entries_note_check',
      sql`${table.note} is null or (char_length(${table.note}) between 1 and 500 and ${table.note} = btrim(${table.note}))`,
    ),
    check(
      'ledger_entries_reversal_check',
      sql`(${table.type} = 'reversal') = (${table.reversesEntryId} is not null)`,
    ),
  ],
);
