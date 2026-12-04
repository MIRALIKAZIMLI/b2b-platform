// Şube indirimi sorguları (F3.8, US-036 AC2; data-model §4.9 `branch_discounts`). Hepsi çağıranın
// kiracı işleminde; RLS yalnız `seller_id = app.business_id` satırlarını gösterir, sorgular ayrıca
// `seller_id`'yi açıkça süzer (ikinci savunma). Marka ve kategori adları G tablolarından (pricing →
// catalog, yalnız okuma).
import { Injectable } from '@nestjs/common';
import type { BranchDiscountTarget } from '@b2b/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { brands, categories } from '../catalog';
import { CustomerPriceBuyerArchived, hasPgCode } from './customer-prices.repository';
import { branchDiscounts } from './pricing.schema';

export interface BranchDiscountRow {
  readonly id: string;
  readonly buyerId: string;
  readonly branchId: string;
  readonly target: BranchDiscountTarget;
  readonly brandId: string | null;
  readonly brandName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: Record<string, string> | null;
  readonly percent: string;
  readonly validFrom: Date;
  readonly validTo: Date | null;
}

/** Aynı şube + hedef için ikinci kural (`branch_discounts_rule_key`). */
export class BranchDiscountDuplicate extends Error {}

const SELECTION = {
  id: branchDiscounts.id,
  buyerId: branchDiscounts.buyerId,
  branchId: branchDiscounts.branchId,
  target: branchDiscounts.target,
  brandId: branchDiscounts.brandId,
  brandName: brands.name,
  categoryId: branchDiscounts.categoryId,
  categoryName: categories.name,
  percent: branchDiscounts.percent,
  validFrom: branchDiscounts.validFrom,
  validTo: branchDiscounts.validTo,
};

function toRow(row: {
  id: string;
  buyerId: string;
  branchId: string;
  target: BranchDiscountTarget;
  brandId: string | null;
  brandName: string | null;
  categoryId: string | null;
  categoryName: unknown;
  percent: string;
  validFrom: Date;
  validTo: Date | null;
}): BranchDiscountRow {
  return { ...row, categoryName: (row.categoryName as Record<string, string> | null) ?? null };
}

@Injectable()
export class BranchDiscountsRepository {
  /** Perakendecinin (isteğe bağlı tek şubesinin) kuralları: şube, hedef, başlangıç sırasıyla. */
  async listTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    branchId: string | undefined,
  ): Promise<readonly BranchDiscountRow[]> {
    const rows = await tx
      .select(SELECTION)
      .from(branchDiscounts)
      .leftJoin(brands, eq(brands.id, branchDiscounts.brandId))
      .leftJoin(categories, eq(categories.id, branchDiscounts.categoryId))
      .where(
        and(
          eq(branchDiscounts.sellerId, sellerId),
          eq(branchDiscounts.buyerId, buyerId),
          branchId === undefined ? undefined : eq(branchDiscounts.branchId, branchId),
        ),
      )
      .orderBy(
        asc(branchDiscounts.branchId),
        asc(branchDiscounts.target),
        asc(branchDiscounts.validFrom),
        asc(branchDiscounts.id),
      );
    return rows.map(toRow);
  }

  /** Tek kural; `lock` ile satır `FOR NO KEY UPDATE` (eşzamanlı düzenleme/silme sıralanır). */
  async findTx(
    tx: Tx,
    sellerId: string,
    id: string,
    lock = false,
  ): Promise<BranchDiscountRow | undefined> {
    if (lock) {
      const locked = await tx
        .select({ id: branchDiscounts.id })
        .from(branchDiscounts)
        .where(and(eq(branchDiscounts.id, id), eq(branchDiscounts.sellerId, sellerId)))
        .for('no key update');
      if (locked.length === 0) return undefined;
    }
    const rows = await tx
      .select(SELECTION)
      .from(branchDiscounts)
      .leftJoin(brands, eq(brands.id, branchDiscounts.brandId))
      .leftJoin(categories, eq(categories.id, branchDiscounts.categoryId))
      .where(and(eq(branchDiscounts.id, id), eq(branchDiscounts.sellerId, sellerId)));
    const row = rows[0];
    return row === undefined ? undefined : toRow(row);
  }

  /** Aktif (onaylı, açık) marka mı. */
  async brandActiveTx(tx: Tx, brandId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(eq(brands.id, brandId), eq(brands.status, 'active'), eq(brands.isActive, true)));
    return rows.length > 0;
  }

  /** Aktif kategori mi. */
  async categoryActiveTx(tx: Tx, categoryId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.isActive, true)));
    return rows.length > 0;
  }

  /**
   * Kuralı ekler. Aynı şube + hedef varsa `BranchDiscountDuplicate`; perakendeci arşivliyse (0040
   * bekçisi, `55000`) `CustomerPriceBuyerArchived`.
   */
  async insertTx(tx: Tx, row: typeof branchDiscounts.$inferInsert): Promise<void> {
    try {
      await tx.insert(branchDiscounts).values(row);
    } catch (error) {
      if (hasPgCode(error, '23505')) throw new BranchDiscountDuplicate();
      if (hasPgCode(error, '55000')) throw new CustomerPriceBuyerArchived();
      throw error;
    }
  }

  async updateTx(
    tx: Tx,
    sellerId: string,
    id: string,
    change: { percent?: string; validTo?: Date | null; updatedAt: Date },
  ): Promise<void> {
    await tx
      .update(branchDiscounts)
      .set(change)
      .where(and(eq(branchDiscounts.id, id), eq(branchDiscounts.sellerId, sellerId)));
  }

  async deleteTx(tx: Tx, sellerId: string, id: string): Promise<number> {
    const removed = await tx
      .delete(branchDiscounts)
      .where(and(eq(branchDiscounts.id, id), eq(branchDiscounts.sellerId, sellerId)))
      .returning({ id: branchDiscounts.id });
    return removed.length;
  }
}
