// Sipariş tabloları (F4.3a, US-042; data-model §4.12; ADR-0015). `orders`, `order_items`,
// `order_status_history` iki işletmenin ortak P tablolarıdır (satıcı veya alıcı okur; bu adımda
// yalnız alıcı ekler, güncelleme F4.4a). `seller_sequences` satıcının T tablosudur; numara yalnız
// DEFINER `order_next_number` ile. Modüller arası FK'lar (işletme, şube, bağlantı, ambalaj, varyant,
// kullanıcı), RLS, guard ve DEFINER'lar migration'da elle (drizzle/0049_orders.sql).
import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const sellerSequences = pgTable(
  'seller_sequences',
  {
    sellerId: uuid('seller_id').notNull(),
    kind: text('kind').notNull(),
    year: smallint('year').notNull(),
    nextValue: integer('next_value').notNull(),
  },
  (table) => [
    primaryKey({ name: 'seller_sequences_pk', columns: [table.sellerId, table.kind, table.year] }),
    check('seller_sequences_kind_check', sql`${table.kind} in ('order')`),
    check('seller_sequences_next_value_check', sql`${table.nextValue} > 0`),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey(),
    number: text('number').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    connectionId: uuid('connection_id').notNull(),
    cartId: uuid('cart_id'),
    currencyCode: char('currency_code', { length: 3 }).notNull(),
    languageCode: char('language_code', { length: 2 }).notNull(),
    status: text('status').notNull(),
    vatIncluded: boolean('vat_included').notNull(),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
    discountTotal: numeric('discount_total', { precision: 14, scale: 2 }).notNull(),
    vatTotal: numeric('vat_total', { precision: 14, scale: 2 }).notNull(),
    total: numeric('total', { precision: 14, scale: 2 }).notNull(),
    paymentTermDays: integer('payment_term_days').notNull(),
    /** 🔒 Şube adresi, konum, iletişim adı ve telefonu (K2 = A: gönderen kullanıcı). */
    deliverySnapshot: jsonb('delivery_snapshot').notNull(),
    submittedByUserId: uuid('submitted_by_user_id').notNull(),
    branchApprovedByUserId: uuid('branch_approved_by_user_id'),
    createdBySellerUserId: uuid('created_by_seller_user_id'),
    sellerDecidedByUserId: uuid('seller_decided_by_user_id'),
    /**
     * F4.4a (T2, S3 = A): onayda satıcının varsayılan deposu; rezervasyon (miktarlı modda) bu
     * depodan, depo sorumlusunun kapsamı (`orders.prepare` `warehouse`) buna göre.
     */
    fulfillmentWarehouseId: uuid('fulfillment_warehouse_id'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    autoConfirmed: boolean('auto_confirmed').notNull().default(false),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    rejectReason: text('reject_reason'),
    einvoiceNumber: text('einvoice_number'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique('orders_seller_number_uq').on(table.sellerId, table.number),
    // Satır ve geçmiş tablolarının bileşik FK hedefi (aynı taraflar).
    unique('orders_id_parties_uq').on(table.id, table.sellerId, table.buyerId),
    // F4.4a: `stock_movements.order_id` bileşik FK hedefi (hareket siparişin satıcısında).
    unique('orders_id_seller_uq').on(table.id, table.sellerId),
    index('orders_seller_status_idx').on(table.sellerId, table.status, table.submittedAt.desc()),
    index('orders_buyer_status_idx').on(table.buyerId, table.status, table.submittedAt.desc()),
    index('orders_branch_idx').on(table.branchId, table.submittedAt.desc()),
    check(
      'orders_status_check',
      sql`${table.status} in ('submitted', 'approved', 'rejected', 'cancelled', 'preparing', 'ready_to_ship', 'shipped', 'delivered_pending_confirmation', 'disputed', 'delivered')`,
    ),
    check('orders_number_check', sql`${table.number} ~ '^[0-9]{4}-[0-9]{6,}$'`),
    check('orders_currency_check', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check('orders_language_check', sql`${table.languageCode} ~ '^[a-z]{2}$'`),
    check(
      'orders_amounts_check',
      sql`${table.subtotal} >= 0 and ${table.discountTotal} >= 0 and ${table.vatTotal} >= 0 and ${table.total} >= 0`,
    ),
    check('orders_payment_term_check', sql`${table.paymentTermDays} >= 0`),
    check(
      'orders_reject_reason_check',
      sql`${table.rejectReason} is null or length(${table.rejectReason}) <= 500`,
    ),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    packagingId: uuid('packaging_id').notNull(),
    /** Ürün adı tüm dillerde (US-042 AC2; belge dili isteyenin dili, V8). */
    nameSnapshot: jsonb('name_snapshot').notNull(),
    unitCode: text('unit_code').notNull(),
    baseQtyPerUnit: numeric('base_qty_per_unit', { precision: 14, scale: 3 }).notNull(),
    qtyOrdered: numeric('qty_ordered', { precision: 14, scale: 3 }).notNull(),
    qtyApproved: numeric('qty_approved', { precision: 14, scale: 3 }),
    /**
     * F5.4 (US-048 AC4, E1): itiraz kabulünde teslim edilen miktar; null = onaylı miktar teslim edildi.
     * Yalnız azalır (V11); `qty_approved` ve `line_total` değişmez (#115 N2).
     */
    qtyDelivered: numeric('qty_delivered', { precision: 14, scale: 3 }),
    /** İndirimler sonrası birim fiyat (`ResolvedPrice.finalUnitPrice`). */
    unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
    /** İndirimler öncesi birim fiyat (`ResolvedPrice.unitPrice`). */
    baseUnitPrice: numeric('base_unit_price', { precision: 14, scale: 4 }).notNull(),
    priceSource: text('price_source').notNull(),
    tierDiscountPct: numeric('tier_discount_pct', { precision: 5, scale: 2 })
      .notNull()
      .default('0'),
    branchDiscountPct: numeric('branch_discount_pct', { precision: 5, scale: 2 })
      .notNull()
      .default('0'),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
    vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull(),
    vatIncluded: boolean('vat_included').notNull(),
    lotNo: text('lot_no'),
    expiryDate: date('expiry_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_items_order_fk',
      columns: [table.orderId, table.sellerId, table.buyerId],
      foreignColumns: [orders.id, orders.sellerId, orders.buyerId],
    }),
    // F4.4a: `order_item_changes` bileşik FK hedefi (değişiklik satırın kendi siparişinde).
    unique('order_items_id_order_uq').on(table.id, table.orderId),
    index('order_items_order_idx').on(table.orderId),
    index('order_items_variant_idx').on(table.variantId),
    index('order_items_packaging_idx').on(table.packagingId),
    check('order_items_qty_check', sql`${table.qtyOrdered} > 0`),
    check(
      'order_items_qty_approved_check',
      sql`${table.qtyApproved} is null or (${table.qtyApproved} >= 0 and ${table.qtyApproved} <= ${table.qtyOrdered})`,
    ),
    check(
      'order_items_qty_delivered_check',
      sql`${table.qtyDelivered} is null or (${table.qtyApproved} is not null and ${table.qtyDelivered} >= 0 and ${table.qtyDelivered} <= ${table.qtyApproved})`,
    ),
    check(
      'order_items_amounts_check',
      sql`${table.unitPrice} >= 0 and ${table.baseUnitPrice} >= 0 and ${table.lineTotal} >= 0 and ${table.baseQtyPerUnit} > 0`,
    ),
    check(
      'order_items_pct_check',
      sql`${table.tierDiscountPct} between 0 and 100 and ${table.branchDiscountPct} between 0 and 100 and ${table.vatRate} between 0 and 100`,
    ),
    check(
      'order_items_price_source_check',
      sql`${table.priceSource} in ('branch_price', 'customer_price', 'price_list', 'default_list')`,
    ),
  ],
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    actorUserId: uuid('actor_user_id'),
    actorType: text('actor_type').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_status_history_order_fk',
      columns: [table.orderId, table.sellerId, table.buyerId],
      foreignColumns: [orders.id, orders.sellerId, orders.buyerId],
    }),
    index('order_status_history_order_idx').on(table.orderId, table.createdAt),
    check('order_status_history_actor_check', sql`${table.actorType} in ('user', 'system')`),
    check(
      'order_status_history_actor_user_check',
      sql`${table.actorType} = 'system' or ${table.actorUserId} is not null`,
    ),
    check(
      'order_status_history_note_check',
      sql`${table.note} is null or length(${table.note}) <= 500`,
    ),
  ],
);

/**
 * Kısmi onayın satır değişiklikleri (F4.4a, US-043 AC2; P, yalnız ekleme). Satıcı ekler, iki taraf
 * okur. Modüller arası FK (kullanıcı), RLS ve guard migration'da (drizzle/0051_order_approval.sql).
 */
export const orderItemChanges = pgTable(
  'order_item_changes',
  {
    id: uuid('id').primaryKey(),
    orderItemId: uuid('order_item_id').notNull(),
    orderId: uuid('order_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    oldQty: numeric('old_qty', { precision: 14, scale: 3 }).notNull(),
    newQty: numeric('new_qty', { precision: 14, scale: 3 }).notNull(),
    reason: text('reason'),
    /** F5.4 (Mimar E7): `approval` (F4.4a kısmi onay) ya da `dispute` (itiraz kabulü). */
    kind: text('kind').notNull().default('approval'),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_item_changes_order_fk',
      columns: [table.orderId, table.sellerId, table.buyerId],
      foreignColumns: [orders.id, orders.sellerId, orders.buyerId],
    }),
    foreignKey({
      name: 'order_item_changes_item_fk',
      columns: [table.orderItemId, table.orderId],
      foreignColumns: [orderItems.id, orderItems.orderId],
    }),
    index('order_item_changes_order_idx').on(table.orderId),
    check(
      'order_item_changes_qty_check',
      sql`${table.newQty} >= 0 and ${table.newQty} < ${table.oldQty}`,
    ),
    check('order_item_changes_kind_check', sql`${table.kind} in ('approval', 'dispute')`),
    check(
      'order_item_changes_reason_check',
      sql`${table.reason} is null or char_length(${table.reason}) between 1 and 500`,
    ),
  ],
);
