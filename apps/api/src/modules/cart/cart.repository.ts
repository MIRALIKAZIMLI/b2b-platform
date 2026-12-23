// Şube sepeti okumaları ve yazımları (F4.1a). Kendi tabloları kendi RLS'iyle (T, `buyer_id`);
// satıcının ambalaj, stok ve profil bilgisi yalnız 0048 DEFINER fonksiyonlarıyla (R42).
import { Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { memberships, rolePermissions } from '../access';
import { type BranchApprovalRule, branches, businesses } from '../businesses';
import { users } from '../identity';
import { type CartApprovalAction, cartApprovals, cartItems, carts } from './cart.schema';

export interface CartRow {
  readonly id: string;
  readonly branchId: string;
  readonly status: 'open' | 'pending_approval';
  /** F4.2a: onaya gönderen (yalnız `pending_approval`'da dolu). */
  readonly submittedByUserId: string | null;
}

/** F4.2a: okumada onay bilgisi (gönderen, zaman, geri gönderme notu). */
export interface CartReadRow extends CartRow {
  readonly submittedByName: string | null;
  readonly submittedAt: Date | null;
  readonly returnNote: string | null;
}

export interface CartItemRow {
  readonly id: string;
  readonly sellerId: string;
  readonly packagingId: string;
  readonly qty: string;
  readonly lastSeenUnitPrice: string | null;
  readonly addedByUserId: string;
  readonly addedByName: string;
}

/** `buyer_cart_packagings` satırı; görünmeyen satırda birim kuralı ve stok null. */
export interface CartPackagingRow {
  readonly packagingId: string;
  readonly sellerId: string;
  readonly isVisible: boolean;
  readonly productId: string | null;
  readonly variantId: string | null;
  readonly name: Record<string, string>;
  readonly variantSku: string;
  readonly unitCode: string | null;
  readonly allowsDecimal: boolean | null;
  readonly baseQty: string | null;
  readonly minOrderQty: string | null;
  readonly orderMultiple: string | null;
  readonly isAvailable: boolean | null;
  readonly availableBase: string | null;
}

/** `buyer_cart_sellers` satırı. */
export interface CartSellerRow {
  readonly sellerId: string;
  readonly legalName: string;
  readonly currencyCode: string | null;
  readonly stockMode: 'none' | 'availability' | 'quantity';
  readonly lowStockThreshold: string;
  readonly minOrderAmount: string | null;
  readonly connectionActive: boolean;
  readonly creditLimit: string | null;
}

/** Gönderimde şube: onay kuralı ve teslim bilgisi (K2 = A). */
export interface SubmitBranchRow {
  readonly status: string;
  readonly name: string;
  readonly addressLine: string | null;
  readonly regionId: string | null;
  readonly geoLat: string | null;
  readonly geoLng: string | null;
  readonly approvalRule: BranchApprovalRule;
  readonly approvalThreshold: string | null;
}

const uuidArray = (ids: readonly string[]) =>
  sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;

@Injectable()
export class CartRepository {
  /** Kendi işletmesinin şubesi (RLS) ve durumu; yoksa undefined. */
  async branchStatusTx(tx: Tx, businessId: string, branchId: string): Promise<string | undefined> {
    const rows = await tx
      .select({ status: branches.status })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)));
    return rows[0]?.status;
  }

  /** Kendi işletmesinin şubesi (RLS): gönderim için onay kuralı ve adres. */
  async submitBranchTx(
    tx: Tx,
    businessId: string,
    branchId: string,
  ): Promise<SubmitBranchRow | undefined> {
    const rows = await tx
      .select({
        status: branches.status,
        name: branches.name,
        addressLine: branches.addressLine,
        regionId: branches.regionId,
        geoLat: branches.geoLat,
        geoLng: branches.geoLng,
        approvalRule: branches.approvalRule,
        approvalThreshold: branches.approvalThreshold,
      })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)));
    const row = rows[0];
    return row === undefined
      ? undefined
      : { ...row, approvalRule: row.approvalRule as BranchApprovalRule };
  }

  /** Kendi işletmesinin VÖEN'i (US-006 AC4). */
  async voenTx(tx: Tx, businessId: string): Promise<string | null> {
    const rows = await tx
      .select({ voen: businesses.voen })
      .from(businesses)
      .where(eq(businesses.id, businessId));
    return rows[0]?.voen ?? null;
  }

  /** Gönderen kullanıcının adı ve telefonu (K2 = A; `users_self_select`). */
  async contactTx(tx: Tx, userId: string): Promise<{ name: string; phone: string }> {
    const rows = await tx
      .select({ name: users.fullName, phone: users.phoneE164 })
      .from(users)
      .where(eq(users.id, userId));
    const row = rows[0];
    if (row === undefined) throw new Error('gönderen kullanıcı okunamadı');
    return row;
  }

  /** Siparişe dönen kalemleri siler (gönderilemeyen gruplar ve sorunlu satırlar kalır). */
  async deleteItemsByIdTx(tx: Tx, cartId: string, itemIds: readonly string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cartId), inArray(cartItems.id, [...itemIds])));
  }

  async findCartTx(tx: Tx, branchId: string): Promise<CartReadRow | undefined> {
    const rows = await tx
      .select({
        id: carts.id,
        branchId: carts.branchId,
        status: carts.status,
        submittedByUserId: carts.submittedByUserId,
        submittedByName: users.fullName,
        submittedAt: carts.submittedAt,
        returnNote: carts.returnNote,
      })
      .from(carts)
      .leftJoin(users, eq(users.id, carts.submittedByUserId))
      .where(eq(carts.branchId, branchId));
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as CartRow['status'] };
  }

  /**
   * F4.2a: sepet durumu (yalnız `CartStateMachine` sonucuyla çağrılır). Onaya gönderimde gönderen
   * ve zaman yazılır, not silinir; geri göndermede not yazılır; onayda gönderen/zaman/not silinir.
   */
  async setStatusTx(
    tx: Tx,
    cartId: string,
    input: {
      status: CartRow['status'];
      submittedByUserId: string | null;
      submittedAt: Date | null;
      returnNote: string | null;
      now: Date;
    },
  ): Promise<void> {
    await tx
      .update(carts)
      .set({
        status: input.status,
        submittedByUserId: input.submittedByUserId,
        submittedAt: input.submittedAt,
        returnNote: input.returnNote,
        updatedAt: input.now,
      })
      .where(eq(carts.id, cartId));
  }

  /** Gönderilen (doğrudan gönderim) sepette eski geri gönderme notu silinir. */
  async clearReturnNoteTx(tx: Tx, cartId: string, now: Date): Promise<void> {
    await tx
      .update(carts)
      .set({ returnNote: null, updatedAt: now })
      .where(and(eq(carts.id, cartId), sql`${carts.returnNote} is not null`));
  }

  /** F4.2a: onay geçmişi satırı (yalnız ekleme). */
  async insertApprovalTx(
    tx: Tx,
    input: {
      id: string;
      cartId: string;
      buyerId: string;
      branchId: string;
      action: CartApprovalAction;
      userId: string;
      note: string | null;
      orderIds: readonly string[];
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(cartApprovals).values({
      id: input.id,
      cartId: input.cartId,
      buyerId: input.buyerId,
      branchId: input.branchId,
      action: input.action,
      userId: input.userId,
      note: input.note,
      orderIds: [...input.orderIds],
      createdAt: input.now,
    });
  }

  /**
   * F4.2a (US-041 AC1, US-054, R50): şubenin onaylayıcıları: işletmenin aktif üyelerinden rolünde
   * `cart.approve` `all` kapsamlı olanlar ve `branch` kapsamlı olup bu şubeye bağlı olanlar.
   * Gönderen hariç. Yalnız kendi işletmesi (RLS).
   */
  async approverIdsTx(
    tx: Tx,
    buyerId: string,
    branchId: string,
    excludeUserId: string,
  ): Promise<string[]> {
    const rows = await tx
      .selectDistinct({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(
        rolePermissions,
        and(
          eq(rolePermissions.roleId, memberships.roleId),
          eq(rolePermissions.permissionCode, 'cart.approve'),
        ),
      )
      .where(
        and(
          eq(memberships.businessId, buyerId),
          eq(memberships.status, 'active'),
          sql`${memberships.userId} <> ${excludeUserId}::uuid`,
          sql`(${rolePermissions.scope} = 'all' or (${rolePermissions.scope} = 'branch' and ${memberships.branchId} = ${branchId}::uuid))`,
        ),
      )
      .orderBy(asc(memberships.userId));
    return rows.map((row) => row.userId);
  }

  /** Kullanıcı işletmenin hâlâ aktif üyesi mi (geri gönderme bildirimi, US-041 AC3). */
  async isActiveMemberTx(tx: Tx, businessId: string, userId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.businessId, businessId),
          eq(memberships.userId, userId),
          eq(memberships.status, 'active'),
        ),
      );
    return rows.length > 0;
  }

  /**
   * Şubenin sepeti yoksa açılır; satır `FOR UPDATE` kilitlenir (aynı şubeye eşzamanlı yazımlar ve
   * satır sınırı sayımı sıralanır).
   */
  async lockOrCreateCartTx(
    tx: Tx,
    input: { id: string; buyerId: string; branchId: string; now: Date },
  ): Promise<CartRow> {
    await tx
      .insert(carts)
      .values({
        id: input.id,
        buyerId: input.buyerId,
        branchId: input.branchId,
        status: 'open',
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing({ target: carts.branchId });
    const rows = await tx
      .select({
        id: carts.id,
        branchId: carts.branchId,
        status: carts.status,
        submittedByUserId: carts.submittedByUserId,
      })
      .from(carts)
      .where(eq(carts.branchId, input.branchId))
      .for('update');
    const row = rows[0];
    if (row === undefined) throw new Error('Sepet satırı açılamadı');
    return { ...row, status: row.status as CartRow['status'] };
  }

  /** Gönderim: şubenin var olan sepeti `FOR UPDATE` (açılmaz; yoksa undefined). */
  async lockCartTx(tx: Tx, branchId: string): Promise<CartRow | undefined> {
    const rows = await tx
      .select({
        id: carts.id,
        branchId: carts.branchId,
        status: carts.status,
        submittedByUserId: carts.submittedByUserId,
      })
      .from(carts)
      .where(eq(carts.branchId, branchId))
      .for('update');
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as CartRow['status'] };
  }

  async itemsTx(tx: Tx, cartId: string): Promise<CartItemRow[]> {
    return await tx
      .select({
        id: cartItems.id,
        sellerId: cartItems.sellerId,
        packagingId: cartItems.packagingId,
        qty: cartItems.qty,
        lastSeenUnitPrice: cartItems.lastSeenUnitPrice,
        addedByUserId: cartItems.addedByUserId,
        // F4.4a: işletmeden çıkarılan üyenin kullanıcı satırı okunamaz (`users_member_select`);
        // eklediği kalem sepette kalır, ekleyen adı boş görünür.
        addedByName: sql<string>`coalesce(${users.fullName}, '')`,
      })
      .from(cartItems)
      .leftJoin(users, eq(users.id, cartItems.addedByUserId))
      .where(eq(cartItems.cartId, cartId))
      .orderBy(asc(cartItems.createdAt), asc(cartItems.id));
  }

  async countItemsTx(tx: Tx, cartId: string): Promise<number> {
    const rows = await tx
      .select({ total: count() })
      .from(cartItems)
      .where(eq(cartItems.cartId, cartId));
    return rows[0]?.total ?? 0;
  }

  async itemExistsTx(tx: Tx, cartId: string, packagingId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.packagingId, packagingId)));
    return rows.length > 0;
  }

  /**
   * Kalem ekler veya miktarı günceller (US-040 AC6: aynı ambalaj ikinci kez → satır güncellenir).
   * Ekleyen kişi ilk ekleyendir; son görülen fiyat yazımda yenilenir (V5 işareti söner).
   */
  async upsertItemTx(
    tx: Tx,
    input: {
      id: string;
      cartId: string;
      buyerId: string;
      sellerId: string;
      packagingId: string;
      qty: string;
      lastSeenUnitPrice: string;
      userId: string;
      now: Date;
    },
  ): Promise<void> {
    await tx
      .insert(cartItems)
      .values({
        id: input.id,
        cartId: input.cartId,
        buyerId: input.buyerId,
        sellerId: input.sellerId,
        packagingId: input.packagingId,
        qty: input.qty,
        lastSeenUnitPrice: input.lastSeenUnitPrice,
        addedByUserId: input.userId,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.packagingId],
        set: { qty: input.qty, lastSeenUnitPrice: input.lastSeenUnitPrice, updatedAt: input.now },
      });
  }

  async deleteItemTx(tx: Tx, cartId: string, packagingId: string): Promise<void> {
    await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.packagingId, packagingId)));
  }

  async touchCartTx(tx: Tx, cartId: string, now: Date): Promise<void> {
    await tx.update(carts).set({ updatedAt: now }).where(eq(carts.id, cartId));
  }

  async packagingsTx(tx: Tx, ids: readonly string[]): Promise<Map<string, CartPackagingRow>> {
    const result = new Map<string, CartPackagingRow>();
    if (ids.length === 0) return result;
    const rows = await tx.execute<{
      packaging_id: string;
      seller_id: string;
      is_visible: boolean;
      product_id: string | null;
      variant_id: string | null;
      name: Record<string, string>;
      variant_sku: string;
      unit_code: string | null;
      allows_decimal: boolean | null;
      base_qty: string | null;
      min_order_qty: string | null;
      order_multiple: string | null;
      is_available: boolean | null;
      available_base: string | null;
    }>(sql`select * from buyer_cart_packagings(${uuidArray([...new Set(ids)])})`);
    for (const row of rows.rows) {
      result.set(row.packaging_id, {
        packagingId: row.packaging_id,
        sellerId: row.seller_id,
        isVisible: row.is_visible,
        productId: row.product_id,
        variantId: row.variant_id,
        name: row.name,
        variantSku: row.variant_sku,
        unitCode: row.unit_code,
        allowsDecimal: row.allows_decimal,
        baseQty: row.base_qty,
        minOrderQty: row.min_order_qty,
        orderMultiple: row.order_multiple,
        isAvailable: row.is_available,
        availableBase: row.available_base,
      });
    }
    return result;
  }

  async sellersTx(tx: Tx, ids: readonly string[]): Promise<Map<string, CartSellerRow>> {
    const result = new Map<string, CartSellerRow>();
    if (ids.length === 0) return result;
    const rows = await tx.execute<{
      seller_id: string;
      legal_name: string;
      currency_code: string | null;
      stock_mode: CartSellerRow['stockMode'];
      low_stock_display_threshold: string;
      min_order_amount: string | null;
      connection_active: boolean;
      credit_limit: string | null;
    }>(sql`select * from buyer_cart_sellers(${uuidArray([...new Set(ids)])})`);
    for (const row of rows.rows) {
      result.set(row.seller_id, {
        sellerId: row.seller_id,
        legalName: row.legal_name,
        currencyCode: row.currency_code,
        stockMode: row.stock_mode,
        lowStockThreshold: row.low_stock_display_threshold,
        minOrderAmount: row.min_order_amount,
        connectionActive: row.connection_active,
        creditLimit: row.credit_limit,
      });
    }
    return result;
  }

  /**
   * F4.5 (US-025 AC2): DEFINER `connection_cancel_clear_cart`: iptal edilen bağlantının toptancısının
   * kalemleri perakendecinin bütün şube sepetlerinden silinir; boşalan onay bekleyen sepet `open`
   * olur (T3). Çift arasında aktif bağlantı varsa 0. Silinen kalem sayısı.
   */
  async clearForCancelledConnectionTx(tx: Tx, connectionId: string, now: Date): Promise<number> {
    const rows = await tx.execute<{ removed: number }>(
      sql`select connection_cancel_clear_cart(${connectionId}::uuid, ${now.toISOString()}::timestamptz) as removed`,
    );
    return rows.rows[0]?.removed ?? 0;
  }
}
