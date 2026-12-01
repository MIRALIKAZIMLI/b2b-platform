// Ürün arama indeksi okumaları (F3.12a2). Satıcıların ürün tabloları yalnız `0045` DEFINER
// fonksiyonlarıyla, bağlamsız sistem işleminde okunur (işletme bağlamında 42501).
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Tx } from '../../../core/db';

export interface ProductSearchRow {
  readonly variantId: string;
  readonly productId: string;
  readonly sellerId: string;
  /** Ürün ve varyant `active`; değilse belge indeksten silinir. */
  readonly indexable: boolean;
  readonly name: Record<string, unknown>;
  readonly brandId: string | null;
  readonly brandName: string | null;
  readonly variantSku: string;
  readonly attributes: Record<string, unknown> | null;
  readonly categoryPath: readonly string[];
}

const uuidArray = (ids: readonly string[]) =>
  sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;

@Injectable()
export class ProductSearchRepository {
  /** Verilen ürünlerin bütün varyantları (en çok 1000 ürün). */
  async documentsTx(tx: Tx, productIds: readonly string[]): Promise<ProductSearchRow[]> {
    if (productIds.length === 0) return [];
    const result = await tx.execute<{
      variant_id: string;
      product_id: string;
      seller_id: string;
      indexable: boolean;
      name: Record<string, unknown>;
      brand_id: string | null;
      brand_name: string | null;
      variant_sku: string;
      attributes: Record<string, unknown> | null;
      category_path: string[];
    }>(sql`select * from product_search_documents(${uuidArray(productIds)})`);
    return result.rows.map((row) => ({
      variantId: row.variant_id,
      productId: row.product_id,
      sellerId: row.seller_id,
      indexable: row.indexable,
      name: row.name,
      brandId: row.brand_id,
      brandName: row.brand_name,
      variantSku: row.variant_sku,
      attributes: row.attributes,
      categoryPath: row.category_path,
    }));
  }

  /** Yeniden indeksleme sayfası: `active` ürün kimlikleri, `id` sırasıyla. */
  async pageTx(tx: Tx, after: string | null, limit: number): Promise<string[]> {
    const result = await tx.execute<{ id: string }>(
      sql`select id from product_search_page(${after}::uuid, ${limit}::int) as id`,
    );
    return result.rows.map((row) => row.id);
  }
}
