// Tahsilat ve kargocu nakdi (F5.7a; data-model §4.14 `payments`, `courier_cash`; state-machines §7;
// US-051; S3 = A; Mimar M1–M3, C1). `payments` satıcı–alıcı çiftinin P tablosu (alıcı yalnız `posted`
// ödemeyi görür); `courier_cash` satıcının T tablosu. Teslimat / üyelik / kullanıcı FK'ları, RLS, kolon
// izinleri, bekçiler, ertelenmiş kısıtlar ve `ledger_entries.payment_id` FK'sı migration'da elle
// (drizzle/0061_payments.sql). Satır silinmez; ödeme yalnız `pending_review → posted | rejected`,
// nakit yalnız `held → handed_over` değişir.
import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { businesses } from '../businesses';

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => businesses.id),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => businesses.id),
    currencyCode: char('currency_code', { length: 3 }).notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    method: text('method').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    status: text('status').notNull(),
    enteredByUserId: uuid('entered_by_user_id').notNull(),
    reviewedByUserId: uuid('reviewed_by_user_id'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    /** Kapıda tahsilat (US-051 AC2): teslimat başına bir kez. */
    deliveryId: uuid('delivery_id'),
    provider: text('provider').notNull().default('manual'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('payments_delivery_uq')
      .on(table.deliveryId)
      .where(sql`${table.deliveryId} is not null`),
    index('payments_seller_status_idx').on(table.sellerId, table.status, table.receivedAt),
    index('payments_buyer_status_idx').on(table.buyerId, table.status),
    check('payments_method_check', sql`${table.method} in ('cash', 'bank_transfer', 'card')`),
    check(
      'payments_status_check',
      sql`${table.status} in ('pending_review', 'posted', 'rejected')`,
    ),
    check('payments_amount_check', sql`${table.amount} > 0`),
    check('payments_currency_check', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check('payments_pair_check', sql`${table.sellerId} <> ${table.buyerId}`),
    check('payments_provider_check', sql`${table.provider} = 'manual'`),
    check(
      'payments_note_check',
      sql`${table.note} is null or (char_length(${table.note}) between 1 and 500 and ${table.note} = btrim(${table.note}))`,
    ),
    check(
      'payments_review_note_check',
      sql`${table.reviewNote} is null or (char_length(${table.reviewNote}) between 1 and 500 and ${table.reviewNote} = btrim(${table.reviewNote}))`,
    ),
    check(
      'payments_delivery_cash_check',
      sql`${table.deliveryId} is null or ${table.method} = 'cash'`,
    ),
    check(
      'payments_review_check',
      sql`(${table.reviewedByUserId} is null) = (${table.reviewedAt} is null)`,
    ),
  ],
);

export const courierCash = pgTable(
  'courier_cash',
  {
    id: uuid('id').primaryKey(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => businesses.id),
    courierMembershipId: uuid('courier_membership_id').notNull(),
    paymentId: uuid('payment_id').notNull(),
    deliveryId: uuid('delivery_id').notNull(),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => businesses.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull(),
    status: text('status').notNull(),
    handedOverAt: timestamp('handed_over_at', { withTimezone: true }),
    confirmedBy: uuid('confirmed_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('courier_cash_payment_uq').on(table.paymentId),
    index('courier_cash_seller_status_idx').on(
      table.sellerId,
      table.status,
      table.courierMembershipId,
    ),
    check('courier_cash_status_check', sql`${table.status} in ('held', 'handed_over')`),
    check('courier_cash_amount_check', sql`${table.amount} > 0`),
    check('courier_cash_currency_check', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check(
      'courier_cash_handover_check',
      sql`(${table.status} = 'handed_over') = (${table.handedOverAt} is not null and ${table.confirmedBy} is not null)`,
    ),
  ],
);
