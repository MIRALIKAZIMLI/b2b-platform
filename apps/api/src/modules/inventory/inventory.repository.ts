// Stok modu ve var/yok sorguları (F3.10; US-038, ADR-0018). Hepsi çağıranın kiracı işleminde; RLS
// yalnız `seller_id` / `business_id = app.business_id` satırlarını gösterir, sorgular ayrıca satıcıyı
// açıkça süzer (ikinci savunma). Mod `seller_profiles` (businesses) satırında, işaret
// `product_variants.is_available` (catalog) kolonunda; c4 §2 `inventory` "var/yok" sahibidir ve bu
// iki kolona yalnız burada dokunur (modun yazımı satıcı profili PATCH'inde).
import { Injectable } from '@nestjs/common';
import type { StockMode } from '@b2b/shared';
import { sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';

export interface LockedVariant {
  readonly id: string;
  readonly isAvailable: boolean;
  readonly status: string;
  readonly productStatus: string;
}

@Injectable()
export class InventoryRepository {
  /**
   * Toptancının stok modu; satır yoksa (eski veri) varsayılan `availability`. `share`: satır
   * `FOR SHARE` (aynı anda gelen mod değişikliği bu işlem bitene kadar bekler); `update`: F3.11a
   * miktarlı moda geçiş satırı `FOR UPDATE` kilitler (iki eşzamanlı geçiş tek audit yazar).
   */
  async stockModeTx(
    tx: Tx,
    sellerId: string,
    lock: 'none' | 'share' | 'update' = 'none',
  ): Promise<StockMode> {
    const base = sql`select stock_mode from seller_profiles where business_id = ${sellerId}`;
    const query =
      lock === 'share'
        ? sql`${base} for share`
        : lock === 'update'
          ? sql`${base} for update`
          : base;
    const result = await tx.execute<{ stock_mode: StockMode }>(query);
    return result.rows[0]?.stock_mode ?? 'availability';
  }

  /**
   * Satıcının varyantını ürün durumuyla okur ve varyant satırını `FOR NO KEY UPDATE` kilitler
   * (eşzamanlı iki işaret sıralanır; audit'teki "önce" değeri doğru kalır). Yoksa undefined.
   */
  async lockVariantTx(
    tx: Tx,
    sellerId: string,
    variantId: string,
  ): Promise<LockedVariant | undefined> {
    const result = await tx.execute<{
      id: string;
      is_available: boolean;
      status: string;
      product_status: string;
    }>(
      sql`select v.id, v.is_available, v.status, p.status as product_status
            from product_variants v
            join products p on p.id = v.product_id and p.seller_id = v.seller_id
           where v.id = ${variantId}::uuid and v.seller_id = ${sellerId}
             for no key update of v`,
    );
    const row = result.rows[0];
    if (row === undefined) return undefined;
    return {
      id: row.id,
      isAvailable: row.is_available,
      status: row.status,
      productStatus: row.product_status,
    };
  }

  /**
   * F4.4a (R47): birden çok varyantı **kimlik sırasıyla** `FOR NO KEY UPDATE` kilitler; aynı
   * varyantlara dokunan eşzamanlı onaylar aynı sırada bekler (kilitlenme yok). Arşiv durumu
   * döner ama süzülmez (açık sipariş arşivden önce verildi, plan T4).
   */
  async lockVariantsTx(tx: Tx, sellerId: string, variantIds: readonly string[]): Promise<string[]> {
    if (variantIds.length === 0) return [];
    const result = await tx.execute<{ id: string }>(
      sql`select v.id
            from product_variants v
           where v.seller_id = ${sellerId}
             and v.id = any(${`{${[...variantIds].join(',')}}`}::uuid[])
           order by v.id
             for no key update`,
    );
    return result.rows.map((row) => row.id);
  }

  async setAvailableTx(
    tx: Tx,
    sellerId: string,
    variantId: string,
    isAvailable: boolean,
    now: Date,
  ): Promise<void> {
    await tx.execute(
      sql`update product_variants set is_available = ${isAvailable}, updated_at = ${now}
           where id = ${variantId}::uuid and seller_id = ${sellerId}`,
    );
  }
}
