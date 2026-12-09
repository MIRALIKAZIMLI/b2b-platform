// Perakendecinin ürün listesi okumaları (F3.12a). Satıcının tabloları yalnız 0044 DEFINER
// fonksiyonlarıyla okunur (R26); perakendecinin kendi şubesi kendi RLS'iyle.
import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import type { FileBucket } from '../../core/ports/file-storage';
import { branches } from '../businesses';

export interface BrowseSellerRow {
  readonly sellerId: string;
  readonly legalName: string;
  readonly currencyCode: string | null;
  readonly stockMode: 'none' | 'availability' | 'quantity';
  readonly lowStockThreshold: string;
}

/** `buyer_visible_products` satırı; `cursorAt` imleç için veritabanı hassasiyetinde metin. */
export interface BrowseProductRow {
  readonly productId: string;
  readonly variantId: string;
  readonly packagingId: string;
  readonly sellerId: string;
  readonly cursorAt: string;
  readonly name: Record<string, string>;
  readonly variantSku: string;
  readonly attributes: Record<string, string | number | boolean> | null;
  readonly brandName: string | null;
  readonly unitCode: string;
  readonly baseQty: string;
  readonly minOrderQty: string;
  readonly orderMultiple: string;
  readonly isAvailable: boolean;
  readonly availableBase: string | null;
  readonly imageBucket: FileBucket | null;
  readonly imageObjectKey: string | null;
}

export interface BrowseFilter {
  readonly sellerIds: readonly string[] | undefined;
  readonly categoryId: string | undefined;
  readonly brandId: string | undefined;
  readonly gtin: string | undefined;
  readonly newSince: Date | undefined;
  readonly inStock: boolean | undefined;
  /** F3.12a2: arama adayları (en çok 101); verilirse yalnız bunlardan görünür olanlar döner. */
  readonly variantIds?: readonly string[];
  /** F3.14: yalnız çağıran kullanıcının bu işletmedeki favori ürünleri. */
  readonly favoritesOnly?: boolean;
  /**
   * F4.6a (V11, US-032 AC2): yalnız bu şubenin onaylanmış ve sonraki siparişlerinde (onaylanan
   * miktarı > 0) geçen varyantlar. Şube çağıranda doğrulanır.
   */
  readonly purchasedBranchId?: string | undefined;
}

export interface BrowseCursor {
  readonly at: string;
  readonly variantId: string;
}

const uuidArray = (ids: readonly string[]) =>
  sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;

@Injectable()
export class BrowseRepository {
  /** Kendi işletmesinin şubesi (RLS) ve durumu; yoksa undefined. */
  async branchTx(tx: Tx, businessId: string, branchId: string): Promise<string | undefined> {
    const rows = await tx
      .select({ status: branches.status })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)));
    return rows[0]?.status;
  }

  /** F3.12b: kendi işletmesinin aktif şubeleri (RLS), ada göre; `onlyId` verilirse yalnız o. */
  async activeBranchesTx(
    tx: Tx,
    businessId: string,
    onlyId: string | undefined,
  ): Promise<{ id: string; name: string }[]> {
    return await tx
      .select({ id: branches.id, name: branches.name })
      .from(branches)
      .where(
        and(
          eq(branches.businessId, businessId),
          eq(branches.status, 'active'),
          onlyId === undefined ? undefined : eq(branches.id, onlyId),
        ),
      )
      .orderBy(asc(branches.name), asc(branches.id));
  }

  async sellersTx(tx: Tx): Promise<BrowseSellerRow[]> {
    const result = await tx.execute<{
      seller_id: string;
      legal_name: string;
      currency_code: string | null;
      stock_mode: BrowseSellerRow['stockMode'];
      low_stock_display_threshold: string;
    }>(sql`select * from buyer_browse_sellers()`);
    return result.rows.map((row) => ({
      sellerId: row.seller_id,
      legalName: row.legal_name,
      currencyCode: row.currency_code,
      stockMode: row.stock_mode,
      lowStockThreshold: row.low_stock_display_threshold,
    }));
  }

  async productsTx(
    tx: Tx,
    filter: BrowseFilter,
    cursor: BrowseCursor | undefined,
    limit: number,
  ): Promise<BrowseProductRow[]> {
    const sellerIds =
      filter.sellerIds === undefined ? sql`null::uuid[]` : uuidArray(filter.sellerIds);
    const result = await tx.execute<{
      product_id: string;
      variant_id: string;
      packaging_id: string;
      seller_id: string;
      cursor_at: string;
      name: Record<string, string>;
      variant_sku: string;
      attributes: Record<string, string | number | boolean> | null;
      brand_name: string | null;
      unit_code: string;
      base_qty: string;
      min_order_qty: string;
      order_multiple: string;
      is_available: boolean;
      available_base: string | null;
      image_bucket: FileBucket | null;
      image_object_key: string | null;
    }>(sql`select f.*, f.published_at::text as cursor_at
             from buyer_visible_products(
               ${sellerIds},
               ${filter.categoryId ?? null}::uuid,
               ${filter.brandId ?? null}::uuid,
               ${filter.gtin ?? null}::text,
               ${filter.newSince?.toISOString() ?? null}::timestamptz,
               ${filter.inStock ?? null}::boolean,
               ${cursor?.at ?? null}::timestamptz,
               ${cursor?.variantId ?? null}::uuid,
               ${limit}::int,
               ${filter.variantIds === undefined ? sql`null::uuid[]` : uuidArray(filter.variantIds)},
               ${filter.favoritesOnly === true}::boolean,
               ${filter.purchasedBranchId ?? null}::uuid
             ) f`);
    return result.rows.map((row) => ({
      productId: row.product_id,
      variantId: row.variant_id,
      packagingId: row.packaging_id,
      sellerId: row.seller_id,
      cursorAt: row.cursor_at,
      name: row.name,
      variantSku: row.variant_sku,
      attributes: row.attributes,
      brandName: row.brand_name,
      unitCode: row.unit_code,
      baseQty: row.base_qty,
      minOrderQty: row.min_order_qty,
      orderMultiple: row.order_multiple,
      isAvailable: row.is_available,
      availableBase: row.available_base,
      imageBucket: row.image_bucket,
      imageObjectKey: row.image_object_key,
    }));
  }
}
