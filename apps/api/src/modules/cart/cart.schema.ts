// Şube sepeti (F4.1a, US-040; data-model §4.11 `cart`; ADR-0015). Perakendecinin T tabloları
// (`buyer_id`). Şube başına tek sepet; kalemler satıcının ambalajına kimlikle başvurur ama yalnız
// görünür ambalaja yazılır (DEFINER `buyer_cart_packagings`, R42). Sepete fiyat yazılmaz; yalnız
// "fiyat değişti" işareti için son görülen birim fiyat (V5). Modüller arası FK'lar (işletme, şube,
// ambalaj, kullanıcı), RLS, arşiv tetikleyicisi migration'da elle (drizzle/0048_cart.sql).
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const CART_APPROVAL_ACTIONS = ['submitted', 'approved', 'returned'] as const;
export type CartApprovalAction = (typeof CART_APPROVAL_ACTIONS)[number];

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').primaryKey(),
    buyerId: uuid('buyer_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    status: text('status').notNull().default('open'),
    submittedByUserId: uuid('submitted_by_user_id'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    returnNote: text('return_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique('carts_branch_uq').on(table.branchId),
    // Kalemlerin bileşik FK hedefi (kalem aynı perakendecinin sepetinde olmalı).
    unique('carts_id_buyer_uq').on(table.id, table.buyerId),
    check('carts_status_check', sql`${table.status} in ('open', 'pending_approval')`),
    check(
      'carts_return_note_check',
      sql`${table.returnNote} is null or length(${table.returnNote}) <= 500`,
    ),
  ],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').primaryKey(),
    cartId: uuid('cart_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    packagingId: uuid('packaging_id').notNull(),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    /** V5: satır eklendiğinde/son değiştirildiğinde görülen son birim fiyat (fiyat yoksa null). */
    lastSeenUnitPrice: numeric('last_seen_unit_price', { precision: 14, scale: 4 }),
    addedByUserId: uuid('added_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'cart_items_cart_fk',
      columns: [table.cartId, table.buyerId],
      foreignColumns: [carts.id, carts.buyerId],
    }).onDelete('cascade'),
    unique('cart_items_cart_packaging_uq').on(table.cartId, table.packagingId),
    index('cart_items_packaging_idx').on(table.packagingId),
    index('cart_items_buyer_idx').on(table.buyerId),
    check('cart_items_qty_check', sql`${table.qty} > 0`),
    check(
      'cart_items_last_seen_price_check',
      sql`${table.lastSeenUnitPrice} is null or ${table.lastSeenUnitPrice} >= 0`,
    ),
  ],
);

/**
 * F4.2a (US-041; data-model §4.11 `cart_approvals`): sepetin onay geçmişi; yalnız ekleme. Sepet
 * silinince (arşiv, kalıcı silme) cascade ile gider.
 */
export const cartApprovals = pgTable(
  'cart_approvals',
  {
    id: uuid('id').primaryKey(),
    cartId: uuid('cart_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    action: text('action').notNull(),
    userId: uuid('user_id').notNull(),
    note: text('note'),
    orderIds: uuid('order_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'cart_approvals_cart_fk',
      columns: [table.cartId, table.buyerId],
      foreignColumns: [carts.id, carts.buyerId],
    }).onDelete('cascade'),
    index('cart_approvals_cart_idx').on(table.cartId, table.createdAt),
    check(
      'cart_approvals_action_check',
      sql`${table.action} in ('submitted', 'approved', 'returned')`,
    ),
    check('cart_approvals_note_check', sql`${table.note} is null or length(${table.note}) <= 500`),
  ],
);
