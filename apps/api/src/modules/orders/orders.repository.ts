// Sipariş yazımları ve alıcı okumaları (F4.3a). Kendi P tabloları RLS'iyle; numara ve bildirim
// alıcıları yalnız 0049 DEFINER fonksiyonlarıyla. Satır başına sorgu yok: satırlar ve geçmiş toplu.
import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@b2b/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { connections } from '../connections';
import type { DeliverySnapshot, OrderDraft, OrderDraftItem } from './order-draft';
import { orderItems, orders, orderStatusHistory } from './orders.schema';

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
      actorUserId: string;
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
      actorType: 'user',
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
}
