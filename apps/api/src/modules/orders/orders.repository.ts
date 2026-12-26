// Sipariş yazımları ve alıcı okumaları (F4.3a). Kendi P tabloları RLS'iyle; numara ve bildirim
// alıcıları yalnız 0049 DEFINER fonksiyonlarıyla. Satır başına sorgu yok: satırlar ve geçmiş toplu.
import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@b2b/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { connections } from '../connections';
import type { DeliverySnapshot, OrderDraft, OrderDraftItem } from './order-draft';
import { orderItemChanges, orderItems, orders, orderStatusHistory } from './orders.schema';

/** F4.4a: satıcının karar verdiği sipariş (satır `FOR UPDATE` kilitli). */
export interface DecisionOrderRow {
  readonly id: string;
  readonly number: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly status: OrderStatus;
  readonly currencyCode: string;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  readonly fulfillmentWarehouseId: string | null;
}

/** F4.5: iptal edilecek sipariş (iki taraftan biri; satır `FOR UPDATE` kilitli). */
export interface CancelOrderRow extends DecisionOrderRow {
  readonly branchId: string;
}

/** F5.3a: perakendecinin onaylayacağı / itiraz edeceği sipariş (alıcı bağlamı, `FOR UPDATE`). */
export interface ConfirmOrderRow extends CancelOrderRow {
  readonly paymentTermDays: number;
}

/** F4.4a: onaydaki satır + ambalajın bugünkü sipariş katı (satıcının kendi kuralı). */
export interface ApprovalItemRow {
  readonly id: string;
  readonly variantId: string;
  readonly baseQtyPerUnit: string;
  readonly qtyOrdered: string;
  readonly unitPrice: string;
  readonly baseUnitPrice: string;
  readonly vatRate: string;
  readonly vatIncluded: boolean;
  readonly orderMultiple: string;
}

export interface ApprovedItemWrite {
  readonly id: string;
  readonly qtyApproved: string;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

export interface ItemChangeWrite {
  readonly id: string;
  readonly orderItemId: string;
  readonly oldQty: string;
  readonly newQty: string;
  readonly reason: string | null;
}

/** F5.4: itiraz çözümündeki satır (fiyat kopyası + onaylanan / teslim edilen miktar). */
export interface DisputeItemRow {
  readonly id: string;
  readonly qtyApproved: string | null;
  readonly qtyDelivered: string | null;
  readonly unitPrice: string;
  readonly baseUnitPrice: string;
  readonly vatRate: string;
  readonly vatIncluded: boolean;
}

export interface ActiveConnectionRow {
  readonly id: string;
  readonly sellerId: string;
  readonly paymentTermDays: number;
}

@Injectable()
export class OrdersRepository {
  /** Alıcının verilen satıcılarla aktif bağlantıları (P okuma). */
  async activeConnectionsTx(
    tx: Tx,
    buyerId: string,
    sellerIds: readonly string[],
  ): Promise<Map<string, ActiveConnectionRow>> {
    const result = new Map<string, ActiveConnectionRow>();
    if (sellerIds.length === 0) return result;
    const rows = await tx
      .select({
        id: connections.id,
        sellerId: connections.sellerId,
        paymentTermDays: connections.paymentTermDays,
      })
      .from(connections)
      .where(
        and(
          eq(connections.buyerId, buyerId),
          eq(connections.status, 'active'),
          inArray(connections.sellerId, [...sellerIds]),
        ),
      );
    for (const row of rows) result.set(row.sellerId, row);
    return result;
  }

  async nextNumberTx(tx: Tx, sellerId: string, now: Date): Promise<string> {
    const rows = await tx.execute<{ number: string }>(
      sql`select order_next_number(${sellerId}::uuid, ${now.toISOString()}::timestamptz) as number`,
    );
    const number = rows.rows[0]?.number;
    if (number === undefined) throw new Error('sipariş numarası alınamadı');
    return number;
  }

  async insertOrderTx(
    tx: Tx,
    input: {
      id: string;
      number: string;
      draft: OrderDraft;
      buyerId: string;
      branchId: string;
      connectionId: string;
      cartId: string;
      languageCode: string;
      paymentTermDays: number;
      deliverySnapshot: DeliverySnapshot;
      submittedByUserId: string;
      branchApprovedByUserId: string | null;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(orders).values({
      id: input.id,
      number: input.number,
      sellerId: input.draft.sellerId,
      buyerId: input.buyerId,
      branchId: input.branchId,
      connectionId: input.connectionId,
      cartId: input.cartId,
      currencyCode: input.draft.currencyCode,
      languageCode: input.languageCode,
      status: 'submitted',
      vatIncluded: input.draft.vatIncluded,
      subtotal: input.draft.subtotal,
      discountTotal: input.draft.discountTotal,
      vatTotal: input.draft.vatTotal,
      total: input.draft.total,
      paymentTermDays: input.paymentTermDays,
      deliverySnapshot: input.deliverySnapshot,
      submittedByUserId: input.submittedByUserId,
      branchApprovedByUserId: input.branchApprovedByUserId,
      submittedAt: input.now,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  async insertItemsTx(
    tx: Tx,
    input: {
      orderId: string;
      sellerId: string;
      buyerId: string;
      items: readonly (OrderDraftItem & { readonly id: string })[];
      now: Date;
    },
  ): Promise<void> {
    if (input.items.length === 0) return;
    await tx.insert(orderItems).values(
      input.items.map((item) => ({
        id: item.id,
        orderId: input.orderId,
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        variantId: item.variantId,
        packagingId: item.packagingId,
        nameSnapshot: item.nameSnapshot,
        unitCode: item.unitCode,
        baseQtyPerUnit: item.baseQtyPerUnit,
        qtyOrdered: item.qtyOrdered,
        unitPrice: item.unitPrice,
        baseUnitPrice: item.baseUnitPrice,
        priceSource: item.priceSource,
        tierDiscountPct: item.tierDiscountPct,
        branchDiscountPct: item.branchDiscountPct,
        lineTotal: item.lineTotal,
        vatRate: item.vatRate,
        vatIncluded: item.vatIncluded,
        createdAt: input.now,
      })),
    );
  }

  async insertHistoryTx(
    tx: Tx,
    input: {
      id: string;
      orderId: string;
      sellerId: string;
      buyerId: string;
      from: OrderStatus | null;
      to: OrderStatus;
      /** F5.3a: otomatik onayda boş (aktör `system`). */
      actorUserId: string | null;
      /** F4.5: iptal gerekçesi (V9, T1); diğer geçişlerde yok. */
      note?: string;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(orderStatusHistory).values({
      id: input.id,
      orderId: input.orderId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      fromStatus: input.from,
      toStatus: input.to,
      actorUserId: input.actorUserId,
      actorType: input.actorUserId === null ? 'system' : 'user',
      note: input.note ?? null,
      createdAt: input.now,
    });
  }

  async submittedRecipientsTx(tx: Tx, orderId: string): Promise<string[]> {
    const rows = await tx.execute<{ user_id: string }>(
      sql`select user_id from order_submitted_recipients(${orderId}::uuid)`,
    );
    return rows.rows.map((row) => row.user_id);
  }

  /**
   * S4 = A: alıcının satıcı başına açık siparişlerinin (KDV dahil) toplamı; kredi limiti uyarısı
   * bunu sepet grubuna ekler.
   */
  async openTotalsTx(
    tx: Tx,
    buyerId: string,
    sellerIds: readonly string[],
    statuses: readonly OrderStatus[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (sellerIds.length === 0) return result;
    const rows = await tx
      .select({ sellerId: orders.sellerId, total: sql<string>`sum(${orders.total})::text` })
      .from(orders)
      .where(
        and(
          eq(orders.buyerId, buyerId),
          inArray(orders.sellerId, [...sellerIds]),
          inArray(orders.status, [...statuses]),
        ),
      )
      .groupBy(orders.sellerId);
    for (const row of rows) result.set(row.sellerId, row.total);
    return result;
  }

  /**
   * F4.4a (R55, SF-05): satıcının siparişi `FOR UPDATE` kilitlenir; eşzamanlı ikinci karar
   * birincinin bitmesini bekler ve güncel durumu görür. Başka satıcının / alıcının siparişi yok.
   */
  async lockSellerOrderTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<DecisionOrderRow | undefined> {
    const rows = await tx
      .select({
        id: orders.id,
        number: orders.number,
        sellerId: orders.sellerId,
        buyerId: orders.buyerId,
        status: orders.status,
        currencyCode: orders.currencyCode,
        subtotal: orders.subtotal,
        discountTotal: orders.discountTotal,
        vatTotal: orders.vatTotal,
        total: orders.total,
        fulfillmentWarehouseId: orders.fulfillmentWarehouseId,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.sellerId, sellerId)))
      .for('update');
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as OrderStatus };
  }

  /** F4.4a: siparişin satırları + ambalajın sipariş katı (tek sorgu; R54). */
  async approvalItemsTx(tx: Tx, sellerId: string, orderId: string): Promise<ApprovalItemRow[]> {
    const result = await tx.execute<{
      id: string;
      variant_id: string;
      base_qty_per_unit: string;
      qty_ordered: string;
      unit_price: string;
      base_unit_price: string;
      vat_rate: string;
      vat_included: boolean;
      order_multiple: string;
    }>(
      sql`select i.id, i.variant_id, i.base_qty_per_unit::text, i.qty_ordered::text,
                 i.unit_price::text, i.base_unit_price::text, i.vat_rate::text, i.vat_included,
                 pk.order_multiple::text
            from order_items i
            join product_packaging pk on pk.id = i.packaging_id and pk.seller_id = i.seller_id
           where i.order_id = ${orderId}::uuid and i.seller_id = ${sellerId}
           order by i.created_at, i.id`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      variantId: row.variant_id,
      baseQtyPerUnit: row.base_qty_per_unit,
      qtyOrdered: row.qty_ordered,
      unitPrice: row.unit_price,
      baseUnitPrice: row.base_unit_price,
      vatRate: row.vat_rate,
      vatIncluded: row.vat_included,
      orderMultiple: row.order_multiple,
    }));
  }

  /** F4.4a: onaylanan miktar, lot ve SKT tek ifadede (satır başına sorgu yok). */
  async writeApprovedItemsTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
    items: readonly ApprovedItemWrite[],
  ): Promise<void> {
    if (items.length === 0) return;
    // Değerler JSON olarak tek parametrede (metin birleştirme yok; lot numarası serbest metin).
    await tx.execute(
      sql`update order_items i
             set qty_approved = v."qtyApproved",
                 lot_no = v."lotNo",
                 expiry_date = v."expiryDate"
            from jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
                 as v(id uuid, "qtyApproved" numeric, "lotNo" text, "expiryDate" date)
           where i.id = v.id and i.order_id = ${orderId}::uuid and i.seller_id = ${sellerId}`,
    );
  }

  async insertChangesTx(
    tx: Tx,
    input: {
      orderId: string;
      sellerId: string;
      buyerId: string;
      userId: string;
      changes: readonly ItemChangeWrite[];
      /** F5.4 (Mimar E7): `dispute` itiraz kabulü; varsayılan `approval` (F4.4a). */
      kind?: 'approval' | 'dispute';
      now: Date;
    },
  ): Promise<void> {
    if (input.changes.length === 0) return;
    await tx.insert(orderItemChanges).values(
      input.changes.map((change) => ({
        id: change.id,
        orderItemId: change.orderItemId,
        orderId: input.orderId,
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        oldQty: change.oldQty,
        newQty: change.newQty,
        reason: change.reason,
        kind: input.kind ?? 'approval',
        userId: input.userId,
        createdAt: input.now,
      })),
    );
  }

  /** F4.4a: satıcı kararı (onay / red / hazırlık); guard geçişin kolonlarını ayrıca denetler. */
  async updateDecisionTx(
    tx: Tx,
    orderId: string,
    patch: {
      status: OrderStatus;
      approvedAt?: Date;
      sellerDecidedByUserId?: string;
      rejectReason?: string;
      fulfillmentWarehouseId?: string | null;
      subtotal?: string;
      discountTotal?: string;
      vatTotal?: string;
      total?: string;
      now: Date;
    },
  ): Promise<void> {
    const { now, ...rest } = patch;
    await tx
      .update(orders)
      .set({ ...rest, updatedAt: now })
      .where(eq(orders.id, orderId));
  }

  /** US-054 "Sipariş onaylandı / düzenlendi / reddedildi": gönderen + şube onaylayıcıları. */
  async decisionRecipientsTx(tx: Tx, orderId: string): Promise<string[]> {
    const rows = await tx.execute<{ user_id: string }>(
      sql`select user_id from order_decision_recipients(${orderId}::uuid)`,
    );
    return rows.rows.map((row) => row.user_id);
  }

  /**
   * F4.5: çağıranın (satıcı veya alıcı) siparişi `FOR UPDATE`; eşzamanlı onay / iptal birbirini
   * bekler ve güncel durumu görür (R51, R55). RLS iki tarafa da gösterir; taraf burada açıkça aranır.
   */
  async lockPartyOrderTx(
    tx: Tx,
    side: 'seller' | 'buyer',
    businessId: string,
    orderId: string,
  ): Promise<CancelOrderRow | undefined> {
    const rows = await tx
      .select({
        id: orders.id,
        number: orders.number,
        sellerId: orders.sellerId,
        buyerId: orders.buyerId,
        branchId: orders.branchId,
        status: orders.status,
        currencyCode: orders.currencyCode,
        subtotal: orders.subtotal,
        discountTotal: orders.discountTotal,
        vatTotal: orders.vatTotal,
        total: orders.total,
        fulfillmentWarehouseId: orders.fulfillmentWarehouseId,
      })
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          side === 'seller' ? eq(orders.sellerId, businessId) : eq(orders.buyerId, businessId),
        ),
      )
      .for('update');
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as OrderStatus };
  }

  /** F5.1a: kargocu yola çıktı; guard yalnız `status`, `shipped_at`, `updated_at` değişimine izin verir. */
  async markShippedTx(tx: Tx, orderId: string, now: Date): Promise<void> {
    await tx
      .update(orders)
      .set({ status: 'shipped', shippedAt: now, updatedAt: now })
      .where(eq(orders.id, orderId));
  }

  /** F5.2a: yalnız durum (guard `shipped → delivered_pending_confirmation`'da başka kolona izin vermez). */
  async updateStatusTx(tx: Tx, orderId: string, status: OrderStatus, now: Date): Promise<void> {
    await tx.update(orders).set({ status, updatedAt: now }).where(eq(orders.id, orderId));
  }

  /**
   * F5.3a: alıcının siparişi `FOR UPDATE` (onay, itiraz, otomatik onay). Kilit sırası sipariş →
   * teslimat; eşzamanlı onay ile otomatik onay birbirini bekler ve güncel durumu görür.
   */
  async lockBuyerOrderTx(
    tx: Tx,
    buyerId: string,
    orderId: string,
  ): Promise<ConfirmOrderRow | undefined> {
    const rows = await tx
      .select({
        id: orders.id,
        number: orders.number,
        sellerId: orders.sellerId,
        buyerId: orders.buyerId,
        branchId: orders.branchId,
        status: orders.status,
        currencyCode: orders.currencyCode,
        subtotal: orders.subtotal,
        discountTotal: orders.discountTotal,
        vatTotal: orders.vatTotal,
        total: orders.total,
        fulfillmentWarehouseId: orders.fulfillmentWarehouseId,
        paymentTermDays: orders.paymentTermDays,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.buyerId, buyerId)))
      .for('update');
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as OrderStatus };
  }

  /** F5.4: satıcının siparişi `FOR UPDATE` (itiraz çözümü; kilit sırası sipariş → teslimat → itiraz). */
  async lockSellerConfirmOrderTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<ConfirmOrderRow | undefined> {
    const rows = await tx
      .select({
        id: orders.id,
        number: orders.number,
        sellerId: orders.sellerId,
        buyerId: orders.buyerId,
        branchId: orders.branchId,
        status: orders.status,
        currencyCode: orders.currencyCode,
        subtotal: orders.subtotal,
        discountTotal: orders.discountTotal,
        vatTotal: orders.vatTotal,
        total: orders.total,
        fulfillmentWarehouseId: orders.fulfillmentWarehouseId,
        paymentTermDays: orders.paymentTermDays,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.sellerId, sellerId)))
      .for('update');
    const row = rows[0];
    return row === undefined ? undefined : { ...row, status: row.status as OrderStatus };
  }

  /** F5.4: itiraz çözümünde siparişin satırları (toplam yeniden hesabı için fiyat kopyası). */
  async disputeItemsTx(tx: Tx, sellerId: string, orderId: string): Promise<DisputeItemRow[]> {
    return await tx
      .select({
        id: orderItems.id,
        qtyApproved: orderItems.qtyApproved,
        qtyDelivered: orderItems.qtyDelivered,
        unitPrice: orderItems.unitPrice,
        baseUnitPrice: orderItems.baseUnitPrice,
        vatRate: orderItems.vatRate,
        vatIncluded: orderItems.vatIncluded,
      })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.sellerId, sellerId)))
      .orderBy(orderItems.createdAt, orderItems.id);
  }

  /** F5.4 (E1): teslim edilen miktarlar tek ifadede; guard yalnız `qty_delivered` değişimine izin verir. */
  async writeDeliveredQtyTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
    items: readonly { readonly id: string; readonly qtyDelivered: string }[],
  ): Promise<void> {
    if (items.length === 0) return;
    await tx.execute(
      sql`update order_items i
             set qty_delivered = v."qtyDelivered"
            from jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
                 as v(id uuid, "qtyDelivered" numeric)
           where i.id = v.id and i.order_id = ${orderId}::uuid and i.seller_id = ${sellerId}`,
    );
  }

  /**
   * F5.4 (US-048 AC4): `disputed → delivered`; guard yalnız `status`, `delivered_at`, toplamlar ve
   * `updated_at` değişimine izin verir, kabulde toplamları satırlardan denetler.
   */
  async markResolvedTx(
    tx: Tx,
    orderId: string,
    input: {
      readonly now: Date;
      readonly totals: {
        readonly subtotal: string;
        readonly discountTotal: string;
        readonly vatTotal: string;
        readonly total: string;
      } | null;
    },
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        status: 'delivered',
        deliveredAt: input.now,
        ...(input.totals ?? {}),
        updatedAt: input.now,
      })
      .where(eq(orders.id, orderId));
  }

  /** F5.4: itiraz çözümü bildirimi (DEFINER `order_notify_dispute_resolved` outbox'a yazar). */
  async notifyDisputeResolvedTx(
    tx: Tx,
    orderId: string,
    decision: 'accepted' | 'rejected',
  ): Promise<void> {
    await tx.execute(
      sql`select order_notify_dispute_resolved(${orderId}::uuid, ${decision}::text)`,
    );
  }

  /** F5.3a (V10): kesinleşme; guard yalnız `status`, `delivered_at`, `auto_confirmed`, `updated_at`. */
  async markDeliveredTx(
    tx: Tx,
    orderId: string,
    input: { readonly now: Date; readonly autoConfirmed: boolean },
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        status: 'delivered',
        deliveredAt: input.now,
        autoConfirmed: input.autoConfirmed,
        updatedAt: input.now,
      })
      .where(eq(orders.id, orderId));
  }

  /** F5.2a (E6): "Teslimatı onaylayın" alıcıları (DEFINER `order_confirm_recipients`). */
  async confirmRecipientsTx(tx: Tx, orderId: string): Promise<string[]> {
    const rows = await tx.execute<{ user_id: string }>(
      sql`select user_id from order_confirm_recipients(${orderId}::uuid)`,
    );
    return rows.rows.map((row) => row.user_id);
  }

  /** F4.5: iptal; guard yalnız `status`, `cancelled_at`, `updated_at` değişimine izin verir. */
  async cancelTx(tx: Tx, orderId: string, now: Date): Promise<void> {
    await tx
      .update(orders)
      .set({ status: 'cancelled', cancelledAt: now, updatedAt: now })
      .where(eq(orders.id, orderId));
  }

  /** F4.5 K1 = A: iptal edenin karşı tarafındaki alıcılar (DEFINER `order_cancel_recipients`). */
  async cancelRecipientsTx(tx: Tx, orderId: string): Promise<string[]> {
    const rows = await tx.execute<{ user_id: string }>(
      sql`select user_id from order_cancel_recipients(${orderId}::uuid)`,
    );
    return rows.rows.map((row) => row.user_id);
  }

  /** F4.5 (US-025 AC3): bağlantının toptancı onayı bekleyen siparişleri (iki taraf ve platform okur). */
  async submittedOrderIdsTx(tx: Tx, connectionId: string): Promise<string[]> {
    const rows = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.connectionId, connectionId), eq(orders.status, 'submitted')))
      .orderBy(orders.id);
    return rows.map((row) => row.id);
  }

  /**
   * F4.5 (US-025 AC3): DEFINER `connection_cancel_submitted_orders` (bağlantı `cancelled`, çağıran
   * taraf veya arşivdeki platform). Hâlâ `submitted` olanlar iptal edilir; kimlikleri döner.
   */
  async cancelSubmittedForConnectionTx(
    tx: Tx,
    input: {
      connectionId: string;
      orderIds: readonly string[];
      historyIds: readonly string[];
      now: Date;
    },
  ): Promise<string[]> {
    const rows = await tx.execute<{ order_id: string }>(
      sql`select order_id from connection_cancel_submitted_orders(
            ${input.connectionId}::uuid,
            ${`{${input.orderIds.join(',')}}`}::uuid[],
            ${`{${input.historyIds.join(',')}}`}::uuid[],
            ${input.now.toISOString()}::timestamptz)`,
    );
    return rows.rows.map((row) => row.order_id);
  }
}
