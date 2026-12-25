// Teslimat tablosu (F5.1a, US-046; data-model §4.13; state-machines §4). İki işletmenin ortak P
// tablosu: siparişin satıcısı veya alıcısı okur; yalnız satıcı ekler ve günceller (kolon izinli).
// Siparişe ve kargocu üyeliğine bileşik FK'lar, RLS, `deliveries_guard` ve DEFINER'lar migration'da
// elle (drizzle/0055_deliveries.sql). F5.2a/F5.3a/F5.5 kolonları tabloyla gelir; bekçi bu adımda boş tutar.
// F5.2a (drizzle/0056_delivery_proofs.sql): `cancelled` durumu, `assigned_by`, teslim kanıtı ve
// "teslim edilemedi" denemeleri (P; yalnız ekleme). FK'lar, RLS, bekçiler ve DEFINER'lar elle.
// F5.5 (drizzle/0057_manual_carrier.sql): dış kargo CHECK'i, `seller_delivered` kanıtı; bekçiler elle.
// F5.3a (drizzle/0059_delivery_confirmation.sql): onay hatırlatması kolonları (K1 = A) ve itirazlar
// (`disputes`, P). FK'lar, RLS, bekçiler, ertelenmiş "borçsuz teslim yok" kısıtı ve DEFINER'lar elle.
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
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
    assignedBy: uuid('assigned_by'),
    /** F5.3a (K1 = A): "onaylamayı unutmayın" hatırlatma anı (sunucu kayıt anı + ayar); yoksa boş. */
    confirmReminderAt: timestamp('confirm_reminder_at', { withTimezone: true }),
    /** F5.3a: hatırlatma gönderildi (yalnız DEFINER `delivery_claim_confirm_reminders` yazar). */
    confirmReminderSentAt: timestamp('confirm_reminder_sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('deliveries_order_uq').on(table.orderId),
    unique('deliveries_id_parties_uq').on(table.id, table.sellerId, table.buyerId),
    index('deliveries_courier_status_idx').on(table.courierMembershipId, table.status),
    index('deliveries_seller_status_idx').on(table.sellerId, table.status, table.assignedAt),
    index('deliveries_buyer_idx').on(table.buyerId),
    index('deliveries_auto_confirm_idx')
      .on(table.autoConfirmAt)
      .where(sql`${table.status} = 'delivered_pending'`),
    index('deliveries_confirm_reminder_idx')
      .on(table.confirmReminderAt)
      .where(sql`${table.status} = 'delivered_pending' and ${table.confirmReminderSentAt} is null`),
    check('deliveries_provider_check', sql`${table.provider} in ('own_courier', 'manual_carrier')`),
    check(
      'deliveries_status_check',
      sql`${table.status} in ('assigned', 'in_transit', 'delivered_pending', 'confirmed', 'disputed', 'resolved', 'cancelled')`,
    ),
    check(
      'deliveries_courier_check',
      sql`${table.provider} <> 'own_courier' or ${table.courierMembershipId} is not null`,
    ),
    // F5.5 (US-049): dış kargoda firma ve takip no dolu (kırpılmış, 1–100), kargocu yok.
    check(
      'deliveries_manual_carrier_check',
      sql`${table.provider} <> 'manual_carrier' or (${table.courierMembershipId} is null and ${table.carrierName} is not null and ${table.trackingNo} is not null and char_length(${table.carrierName}) between 1 and 100 and char_length(${table.trackingNo}) between 1 and 100 and ${table.carrierName} = btrim(${table.carrierName}) and ${table.trackingNo} = btrim(${table.trackingNo}))`,
    ),
  ],
);

export const DELIVERY_PROOF_KINDS = [
  'courier_delivered',
  // F5.5 (Mimar E1): dış kargoda toptancının "Teslim edildi" kaydı (dosya/konum yok).
  'seller_delivered',
  'buyer_confirmed',
  'auto_confirmed',
  'buyer_disputed',
] as const;

/** Teslim kanıtı (US-047 AC1–AC3). 🔒 Konum log/outbox/audit'e girmez; mesafe yalnız toptancıya. */
export const deliveryProofs = pgTable(
  'delivery_proofs',
  {
    id: uuid('id').primaryKey(),
    deliveryId: uuid('delivery_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    kind: text('kind').notNull(),
    fileId: uuid('file_id'),
    geoLat: numeric('geo_lat', { precision: 9, scale: 6 }),
    geoLng: numeric('geo_lng', { precision: 9, scale: 6 }),
    distanceM: integer('distance_m'),
    // F5.3a `auto_confirmed` sistem kaydında boş.
    userId: uuid('user_id'),
    reportedAt: timestamp('reported_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('delivery_proofs_delivery_idx').on(table.deliveryId),
    // F5.5: teslimat başına tek teslim kanıtı (kargocu ya da toptancı).
    uniqueIndex('delivery_proofs_delivered_uq')
      .on(table.deliveryId)
      .where(sql`${table.kind} in ('courier_delivered', 'seller_delivered')`),
    check(
      'delivery_proofs_kind_check',
      sql`${table.kind} in ('courier_delivered', 'seller_delivered', 'buyer_confirmed', 'auto_confirmed', 'buyer_disputed')`,
    ),
    check(
      'delivery_proofs_geo_pair_check',
      sql`(${table.geoLat} is null) = (${table.geoLng} is null)`,
    ),
    check(
      'delivery_proofs_distance_check',
      sql`${table.distanceM} is null or ${table.distanceM} >= 0`,
    ),
  ],
);

export const DELIVERY_FAILURE_REASONS = [
  'closed',
  'not_reachable',
  'refused',
  'address_wrong',
  'other',
] as const;

/** "Teslim edilemedi" denemesi (US-047 AC4). Teslimat `in_transit` kalır; yalnız ekleme. */
export const deliveryAttempts = pgTable(
  'delivery_attempts',
  {
    id: uuid('id').primaryKey(),
    deliveryId: uuid('delivery_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    reason: text('reason').notNull(),
    note: text('note'),
    geoLat: numeric('geo_lat', { precision: 9, scale: 6 }),
    geoLng: numeric('geo_lng', { precision: 9, scale: 6 }),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('delivery_attempts_delivery_idx').on(table.deliveryId, table.createdAt),
    check(
      'delivery_attempts_reason_check',
      sql`${table.reason} in ('closed', 'not_reachable', 'refused', 'address_wrong', 'other')`,
    ),
    check(
      'delivery_attempts_note_check',
      sql`${table.note} is null or char_length(${table.note}) between 1 and 500`,
    ),
    check(
      'delivery_attempts_geo_pair_check',
      sql`(${table.geoLat} is null) = (${table.geoLng} is null)`,
    ),
  ],
);

export const DISPUTE_TYPES = ['missing', 'damaged', 'not_received'] as const;
export const DISPUTE_STATUSES = ['open', 'accepted', 'rejected'] as const;

/**
 * İtiraz (US-048 AC2; state-machines §5; V11). Perakendeci açar (`open`); çözüm F5.4'te. Sipariş
 * başına tek açık itiraz. 🔒 Açıklama serbest metindir: log / outbox / audit'e girmez.
 */
export const disputes = pgTable(
  'disputes',
  {
    id: uuid('id').primaryKey(),
    deliveryId: uuid('delivery_id').notNull(),
    orderId: uuid('order_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    type: text('type').notNull(),
    description: text('description').notNull(),
    fileId: uuid('file_id'),
    status: text('status').notNull(),
    openedBy: uuid('opened_by').notNull(),
    resolutionNote: text('resolution_note'),
    resolvedBy: uuid('resolved_by'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('disputes_order_idx').on(table.orderId),
    index('disputes_seller_status_idx').on(table.sellerId, table.status),
    index('disputes_buyer_idx').on(table.buyerId),
    // V11: sipariş başına tek açık itiraz.
    uniqueIndex('disputes_order_open_uq')
      .on(table.orderId)
      .where(sql`${table.status} = 'open'`),
    check('disputes_type_check', sql`${table.type} in ('missing', 'damaged', 'not_received')`),
    check('disputes_status_check', sql`${table.status} in ('open', 'accepted', 'rejected')`),
    check(
      'disputes_description_check',
      sql`char_length(${table.description}) between 1 and 1000 and ${table.description} = btrim(${table.description})`,
    ),
    check(
      'disputes_resolution_note_check',
      sql`${table.resolutionNote} is null or char_length(${table.resolutionNote}) between 1 and 1000`,
    ),
  ],
);
