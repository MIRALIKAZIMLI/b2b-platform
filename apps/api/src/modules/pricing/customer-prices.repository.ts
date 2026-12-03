// Müşteri fiyatı sorguları (F3.7a, US-035; data-model §4.9 `customer_prices`). Hepsi çağıranın kiracı
// işleminde; RLS yalnız `seller_id = app.business_id` satırlarını gösterir, sorgular ayrıca `seller_id`'yi
// açıkça süzer (ikinci savunma). Modüller arası okumalar (c4: pricing → catalog, connections) yalnız okuma.
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { connections } from '../connections';
import { customerPrices } from './pricing.schema';

export interface CustomerPriceRow {
  readonly packagingId: string;
  readonly unitPrice: string;
  readonly validFrom: Date;
}

export interface BuyerConnection {
  readonly priceListId: string | null;
  readonly salesRepMembershipId: string | null;
  /** F3.8: şube fiyatı bu bağlantıda açık mı (P4/P5). */
  readonly branchPricingEnabled: boolean;
}

/** `connection_buyer_branches` satırı (R31: yalnız ad, bölge, durum). */
export interface BuyerBranchRow {
  readonly id: string;
  readonly name: string;
  readonly regionId: string;
  readonly status: 'active' | 'inactive';
}

/** F3.8: `null` = müşteri fiyatı satırları, dolu = o şubenin şube fiyatı satırları. */
function branchCondition(branchId: string | null): SQL | undefined {
  return branchId === null
    ? isNull(customerPrices.branchId)
    : eq(customerPrices.branchId, branchId);
}

function branchSql(alias: string, branchId: string | null): SQL {
  return branchId === null
    ? sql.raw(`${alias}.branch_id is null`)
    : sql`${sql.raw(alias)}.branch_id = ${branchId}::uuid`;
}

export interface CustomerPricePackaging {
  readonly packagingId: string;
  readonly variantId: string;
  readonly sku: string;
  readonly productName: Record<string, string>;
  readonly packagingLevel: string;
}

/**
 * F3.7b (Müfettiş 30 not 1): perakendeci arşivli; `customer_prices_buyer_guard` yazımı `55000` ile
 * reddetti (0040). Çağıran bağlantı yokmuş gibi davranır (uç 404, içe aktarma `CONNECTION_INACTIVE`).
 */
export class CustomerPriceBuyerArchived extends Error {}

export function hasPgCode(error: unknown, code: string): boolean {
  let current: unknown = error;
  for (let depth = 0; current !== undefined && current !== null && depth < 5; depth++) {
    if (typeof current === 'object' && 'code' in current && current.code === code) return true;
    current = typeof current === 'object' && 'cause' in current ? current.cause : undefined;
  }
  return false;
}

@Injectable()
export class CustomerPricesRepository {
  /**
   * Alıcıyla aktif bağlantı. `share`: bağlantı satırı kilitlenir; iptal/engel (satırı günceller)
   * fiyat yazımı bitene kadar bekler, fiyat yazımı da bitmiş bir iptalden sonra 404 alır (R30).
   */
  async activeConnectionTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    lock?: 'share',
  ): Promise<BuyerConnection | undefined> {
    const query = tx
      .select({
        priceListId: connections.priceListId,
        salesRepMembershipId: connections.salesRepMembershipId,
        branchPricingEnabled: connections.branchPricingEnabled,
      })
      .from(connections)
      .where(
        and(
          eq(connections.sellerId, sellerId),
          eq(connections.buyerId, buyerId),
          eq(connections.status, 'active'),
        ),
      );
    const rows = lock === undefined ? await query : await query.for(lock);
    return rows[0];
  }

  /**
   * R31: perakendecinin şubeleri, yalnız aktif bağlantıda (D fonksiyonu; bağlantı yoksa boş).
   */
  async buyerBranchesTx(tx: Tx, buyerId: string): Promise<readonly BuyerBranchRow[]> {
    const result = await tx.execute<{
      id: string;
      name: string;
      region_id: string;
      status: 'active' | 'inactive';
    }>(sql`select id, name, region_id, status from connection_buyer_branches(${buyerId}::uuid)`);
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      regionId: row.region_id,
      status: row.status,
    }));
  }

  /**
   * F3.8: şubeye `now` anında uyan indirim yüzdeleri (ambalaj başına, her uyan kural bir değer; en
   * büyüğü `pickBranchDiscount` ile, S1 = A). Tek tanım `branch_discount_matches` (0047).
   */
  async branchDiscountMatchesTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    branchId: string,
    packagingIds: readonly string[],
    now: Date,
  ): Promise<Map<string, string[]>> {
    const byPackaging = new Map<string, string[]>();
    if (packagingIds.length === 0) return byPackaging;
    const result = await tx.execute<{ packaging_id: string; percent: string }>(
      sql`select packaging_id, percent from branch_discount_matches(
            ${sellerId}::uuid, ${buyerId}::uuid, ${branchId}::uuid,
            ARRAY[${sql.join(
              packagingIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )}]::uuid[], ${now.toISOString()}::timestamptz)`,
    );
    for (const row of result.rows) {
      const bucket = byPackaging.get(row.packaging_id) ?? [];
      bucket.push(row.percent);
      byPackaging.set(row.packaging_id, bucket);
    }
    return byPackaging;
  }

  /**
   * Ambalaj başına `now` anında geçerli müşteri fiyatı (en büyük `valid_from ≤ now`). Eski geçmiş
   * satırlar dönmez; ileri tarihliler `pricesTx` ile. F3.8: `branchId` doluysa şube fiyatı.
   */
  async effectiveTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    packagingIds: readonly string[],
    now: Date,
    branchId: string | null = null,
  ): Promise<Map<string, CustomerPriceRow>> {
    if (packagingIds.length === 0) return new Map();
    const result = await tx.execute<{
      packaging_id: string;
      unit_price: string;
      valid_from: Date | string;
    }>(sql`select distinct on (c.packaging_id) c.packaging_id, c.unit_price, c.valid_from
             from customer_prices c
            where c.seller_id = ${sellerId}
              and c.buyer_id = ${buyerId}
              and ${branchSql('c', branchId)}
              and c.packaging_id in (${sql.join(
                packagingIds.map((id) => sql`${id}::uuid`),
                sql`, `,
              )})
              and c.valid_from <= ${now}
            order by c.packaging_id, c.valid_from desc`);
    return new Map(
      result.rows.map((row) => [
        row.packaging_id,
        {
          packagingId: row.packaging_id,
          unitPrice: row.unit_price,
          validFrom: new Date(row.valid_from),
        },
      ]),
    );
  }

  /** Şu an geçerli ve ileri tarihli müşteri (F3.8: şube) fiyatları (ambalaj, sonra tarih artan). */
  async pricesTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    packagingIds: readonly string[],
    now: Date,
    branchId: string | null = null,
  ): Promise<readonly CustomerPriceRow[]> {
    if (packagingIds.length === 0) return [];
    const current = sql`(select max(j.valid_from) from customer_prices j
                          where j.seller_id = ${customerPrices.sellerId}
                            and j.buyer_id = ${customerPrices.buyerId}
                            and j.branch_id is not distinct from ${customerPrices.branchId}
                            and j.packaging_id = ${customerPrices.packagingId}
                            and j.valid_from <= ${now})`;
    return await tx
      .select({
        packagingId: customerPrices.packagingId,
        unitPrice: customerPrices.unitPrice,
        validFrom: customerPrices.validFrom,
      })
      .from(customerPrices)
      .where(
        and(
          eq(customerPrices.sellerId, sellerId),
          eq(customerPrices.buyerId, buyerId),
          branchCondition(branchId),
          inArray(customerPrices.packagingId, [...packagingIds]),
          or(gt(customerPrices.validFrom, now), eq(customerPrices.validFrom, current)),
        ),
      )
      .orderBy(asc(customerPrices.packagingId), asc(customerPrices.validFrom));
  }

  /** Müşteri (F3.8: şube) fiyatı olan ambalajlar, imleçten sonra, artan; SKU ve ürün adıyla. */
  async packagingPageTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    cursor: string | undefined,
    limit: number,
    branchId: string | null = null,
  ): Promise<readonly CustomerPricePackaging[]> {
    const result = await tx.execute<{
      packaging_id: string;
      variant_id: string;
      sku: string;
      product_name: Record<string, string>;
      level: string;
    }>(sql`select k.id as packaging_id, v.id as variant_id, v.sku, p.name as product_name, k.level
             from product_packaging k
             join product_variants v on v.id = k.variant_id and v.seller_id = ${sellerId}
             join products p on p.id = v.product_id and p.seller_id = ${sellerId}
            where k.seller_id = ${sellerId}
              and exists (select 1 from customer_prices c
                           where c.seller_id = ${sellerId} and c.buyer_id = ${buyerId}
                             and ${branchSql('c', branchId)}
                             and c.packaging_id = k.id)
              ${cursor === undefined ? sql`` : sql`and k.id > ${cursor}::uuid`}
            order by k.id
            limit ${limit}`);
    return result.rows.map((row) => ({
      packagingId: row.packaging_id,
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      packagingLevel: row.level,
    }));
  }

  /**
   * Fiyat satırlarını yazar. Aynı (alıcı, ambalaj, an) satırı varsa fiyat yalnız an henüz gelmemişse
   * güncellenir (geçerli olmuş fiyat değişmez; F3.6a K5 ve F3.5c `>` kuralı). Yazılan satır sayısı.
   */
  async upsertTx(
    tx: Tx,
    rows: readonly (typeof customerPrices.$inferInsert)[],
    now: Date,
  ): Promise<number> {
    if (rows.length === 0) return 0;
    try {
      const written = await tx
        .insert(customerPrices)
        .values([...rows])
        .onConflictDoUpdate({
          target: [
            customerPrices.sellerId,
            customerPrices.buyerId,
            customerPrices.branchId,
            customerPrices.packagingId,
            customerPrices.validFrom,
          ],
          set: { unitPrice: sql`excluded.unit_price` },
          setWhere: sql`${customerPrices.validFrom} > ${now}`,
        })
        .returning({ packagingId: customerPrices.packagingId });
      return written.length;
    } catch (error) {
      if (hasPgCode(error, '55000')) throw new CustomerPriceBuyerArchived();
      throw error;
    }
  }

  /**
   * S1 = A: bir ambalajın bu alıcıdaki bütün müşteri fiyatı satırlarını siler; silinenler döner.
   * F3.8: `branchId` doluysa yalnız o şubenin şube fiyatı satırları.
   */
  async removeTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    packagingId: string,
    branchId: string | null = null,
  ): Promise<readonly CustomerPriceRow[]> {
    return await tx
      .delete(customerPrices)
      .where(
        and(
          eq(customerPrices.sellerId, sellerId),
          eq(customerPrices.buyerId, buyerId),
          branchCondition(branchId),
          eq(customerPrices.packagingId, packagingId),
        ),
      )
      .returning({
        packagingId: customerPrices.packagingId,
        unitPrice: customerPrices.unitPrice,
        validFrom: customerPrices.validFrom,
      });
  }
}
