// Teslimat tablosu (F5.1a, US-046; data-model §4.13; state-machines §4). İki işletmenin ortak P
// tablosu: siparişin satıcısı veya alıcısı okur; yalnız satıcı ekler ve günceller (kolon izinli).
// Siparişe ve kargocu üyeliğine bileşik FK'lar, RLS, `deliveries_guard` ve DEFINER'lar migration'da
// elle (drizzle/0055_deliveries.sql). F5.2a/F5.3a/F5.5 kolonları tabloyla gelir; bekçi bu adımda boş tutar.
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    provider: text('provider').notNull(),
    courierMembershipId: uuid('courier_membership_id'),
    carrierName: text('carrier_name'),
    trackingNo: text('tracking_no'),
    status: text('status').notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull(),
    departedAt: timestamp('departed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    autoConfirmAt: timestamp('auto_confirm_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    locationMismatch: boolean('location_mismatch').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('deliveries_order_uq').on(table.orderId),
    index('deliveries_courier_status_idx').on(table.courierMembershipId, table.status),
    index('deliveries_seller_status_idx').on(table.sellerId, table.status, table.assignedAt),
    index('deliveries_buyer_idx').on(table.buyerId),
    index('deliveries_auto_confirm_idx')
      .on(table.autoConfirmAt)
      .where(sql`${table.status} = 'delivered_pending'`),
    check('deliveries_provider_check', sql`${table.provider} in ('own_courier', 'manual_carrier')`),
    check(
      'deliveries_status_check',
      sql`${table.status} in ('assigned', 'in_transit', 'delivered_pending', 'confirmed', 'disputed', 'resolved')`,
    ),
    check(
      'deliveries_courier_check',
      sql`${table.provider} <> 'own_courier' or ${table.courierMembershipId} is not null`,
    ),
  ],
);
