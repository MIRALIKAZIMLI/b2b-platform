// Favoriler (F3.14, US-045 AC2; data-model §4.12 `favorites`). Perakendecinin T tablosu (`buyer_id`);
// favori kullanıcıya ve işletmeye özeldir (PK `(buyer_id, user_id, product_id)`; iki perakendecide
// üye olan kullanıcının favorileri karışmaz, K1) ve ürün düzeyindedir. Satır yalnız görünür
// ürüne yazılır (`buyer_product_visible`); bağlantı bitince satır kalır ama liste görünürlük
// fonksiyonundan geçtiği için görünmez (S1 = A). Sınır yok (S2 = A). FK'lar (işletme, kullanıcı,
// ürün ON DELETE CASCADE), RLS, arşiv tetikleyicisi migration'da elle (drizzle/0046_favorites.sql).
import { index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';

export const favorites = pgTable(
  'favorites',
  {
    buyerId: uuid('buyer_id').notNull(),
    userId: uuid('user_id').notNull(),
    productId: uuid('product_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'favorites_pk', columns: [table.buyerId, table.userId, table.productId] }),
    index('favorites_user_idx').on(table.userId),
    index('favorites_product_idx').on(table.productId),
  ],
);
