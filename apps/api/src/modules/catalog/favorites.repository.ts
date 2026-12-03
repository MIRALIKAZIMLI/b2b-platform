// Favoriler (F3.14). Kendi satırları kendi RLS'iyle (işletme + kullanıcı); ürünün görünürlüğü yalnız
// DEFINER `buyer_product_visible` ile (R26).
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { favorites } from './favorites.schema';

@Injectable()
export class FavoritesRepository {
  async productVisibleTx(tx: Tx, productId: string): Promise<boolean> {
    const result = await tx.execute<{ visible: boolean }>(
      sql`select buyer_product_visible(${productId}::uuid) as visible`,
    );
    return result.rows[0]?.visible === true;
  }

  /** Tekrar eklemek aynı sonucu verir (204). */
  async addTx(tx: Tx, buyerId: string, userId: string, productId: string): Promise<void> {
    await tx.insert(favorites).values({ buyerId, userId, productId }).onConflictDoNothing();
  }

  async removeTx(tx: Tx, buyerId: string, userId: string, productId: string): Promise<void> {
    await tx
      .delete(favorites)
      .where(
        and(
          eq(favorites.buyerId, buyerId),
          eq(favorites.userId, userId),
          eq(favorites.productId, productId),
        ),
      );
  }

  /** Verilen ürünlerden kullanıcının favorileri (sayfa başına `isFavorite`). */
  async favoriteProductIdsTx(
    tx: Tx,
    buyerId: string,
    userId: string,
    productIds: readonly string[],
  ): Promise<Set<string>> {
    if (productIds.length === 0) return new Set();
    const rows = await tx
      .select({ productId: favorites.productId })
      .from(favorites)
      .where(
        and(
          eq(favorites.buyerId, buyerId),
          eq(favorites.userId, userId),
          inArray(favorites.productId, [...new Set(productIds)]),
        ),
      );
    return new Set(rows.map((row) => row.productId));
  }
}
