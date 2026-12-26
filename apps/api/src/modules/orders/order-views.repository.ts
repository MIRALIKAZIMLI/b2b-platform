// Sipariş okumaları (F4.6a). Kendi P tabloları RLS'iyle (taraf sınırı); işletme içi kapsam
// `orderScope` koşuluyla. Karşı tarafın ünvanı yalnız DEFINER `order_party_names` ile (0052).
// Satır başına sorgu yok: liste tek sorgu, detay sipariş + satır + değişiklik + geçmiş.
import { Injectable } from '@nestjs/common';
import type { OrderPriceSource, OrderStatus } from '@b2b/shared';
import { and, asc, desc, eq, gte, inArray, lt, lte, or, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { courierAssignedCondition } from './delivery-read';
import type { DeliverySnapshot } from './order-draft';
import type { OrderScope } from './order-scope';
import { orderItemChanges, orderItems, orders, orderStatusHistory } from './orders.schema';

/** `order_party_names` kimlik sınırı (22023). */
export const ORDER_PARTY_NAMES_MAX = 100;

export interface OrderListFilter {
  readonly statuses?: readonly OrderStatus[] | undefined;
  readonly branchId?: string | undefined;
  readonly counterpartyId?: string | undefined;
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  readonly submittedByUserId?: string | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface OrderRow {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly branchId: string;
  readonly currencyCode: string;
  readonly vatIncluded: boolean;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
  readonly paymentTermDays: number;
  readonly deliverySnapshot: DeliverySnapshot;
  readonly submittedAt: Date;
  readonly approvedAt: Date | null;
  readonly deliveredAt: Date | null;
  readonly autoConfirmed: boolean;
  readonly rejectReason: string | null;
  readonly itemCount: number;
}

export interface DeliveryOrderRow {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly buyerId: string;
  readonly currencyCode: string;
  readonly total: string;
  readonly fulfillmentWarehouseId: string | null;
  readonly deliverySnapshot: DeliverySnapshot;
}

export interface OrderItemRow {
  readonly id: string;
  readonly variantId: string;
  readonly packagingId: string;
  readonly nameSnapshot: Record<string, string>;
  readonly unitCode: string;
  readonly qtyOrdered: string;
  readonly qtyApproved: string | null;
  readonly qtyDelivered: string | null;
  readonly unitPrice: string;
  readonly priceSource: OrderPriceSource;
  readonly tierDiscountPct: string;
  readonly branchDiscountPct: string;
  readonly vatRate: string;
  readonly lineTotal: string;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

export interface OrderHistoryRow {
  readonly fromStatus: OrderStatus | null;
  readonly toStatus: OrderStatus;
  readonly actorUserId: string | null;
  readonly note: string | null;
  readonly createdAt: Date;
}

const orderColumns = {
  id: orders.id,
  number: orders.number,
  status: sql<OrderStatus>`${orders.status}`,
  sellerId: orders.sellerId,
  buyerId: orders.buyerId,
  branchId: orders.branchId,
  currencyCode: orders.currencyCode,
  vatIncluded: orders.vatIncluded,
  subtotal: orders.subtotal,
  discountTotal: orders.discountTotal,
  vatTotal: orders.vatTotal,
  total: orders.total,
  paymentTermDays: orders.paymentTermDays,
  deliverySnapshot: sql<DeliverySnapshot>`${orders.deliverySnapshot}`,
  submittedAt: orders.submittedAt,
  approvedAt: orders.approvedAt,
  deliveredAt: orders.deliveredAt,
  autoConfirmed: orders.autoConfirmed,
  rejectReason: orders.rejectReason,
  itemCount: sql<number>`(select count(*) from order_items oi where oi.order_id = ${orders}.id)::int`,
};

@Injectable()
export class OrderViewsRepository {
  async listTx(
    tx: Tx,
    businessId: string,
    scope: OrderScope,
    filter: OrderListFilter,
  ): Promise<OrderRow[]> {
    const conditions = scopeConditions(businessId, scope);
    if (conditions === null) return [];
    if (filter.statuses !== undefined)
      conditions.push(inArray(orders.status, [...filter.statuses]));
    if (filter.branchId !== undefined) conditions.push(eq(orders.branchId, filter.branchId));
    if (filter.counterpartyId !== undefined) {
      conditions.push(
        eq(scope.side === 'seller' ? orders.buyerId : orders.sellerId, filter.counterpartyId),
      );
    }
    if (filter.from !== undefined) conditions.push(gte(orders.submittedAt, filter.from));
    if (filter.to !== undefined) conditions.push(lte(orders.submittedAt, filter.to));
    if (filter.submittedByUserId !== undefined) {
      conditions.push(eq(orders.submittedByUserId, filter.submittedByUserId));
    }
    if (filter.cursor !== undefined) conditions.push(lt(orders.id, filter.cursor));
    const rows = await tx
      .select(orderColumns)
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.id))
      .limit(filter.limit);
    return rows;
  }

  async findTx(
    tx: Tx,
    businessId: string,
    scope: OrderScope,
    orderId: string,
  ): Promise<OrderRow | undefined> {
    const conditions = scopeConditions(businessId, scope);
    if (conditions === null) return undefined;
    const rows = await tx
      .select(orderColumns)
      .from(orders)
      .where(and(eq(orders.id, orderId), ...conditions))
      .limit(1);
    return rows[0];
  }

  async itemsTx(tx: Tx, orderId: string): Promise<OrderItemRow[]> {
    const rows = await tx
      .select({
        id: orderItems.id,
        variantId: orderItems.variantId,
        packagingId: orderItems.packagingId,
        nameSnapshot: sql<Record<string, string>>`${orderItems.nameSnapshot}`,
        unitCode: orderItems.unitCode,
        qtyOrdered: orderItems.qtyOrdered,
        qtyApproved: orderItems.qtyApproved,
        qtyDelivered: orderItems.qtyDelivered,
        unitPrice: orderItems.unitPrice,
        priceSource: sql<OrderPriceSource>`${orderItems.priceSource}`,
        tierDiscountPct: orderItems.tierDiscountPct,
        branchDiscountPct: orderItems.branchDiscountPct,
        vatRate: orderItems.vatRate,
        lineTotal: orderItems.lineTotal,
        lotNo: orderItems.lotNo,
        expiryDate: orderItems.expiryDate,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.id));
    return rows;
  }

  /** US-043 AC2: satır başına son değişiklik gerekçesi (onay bir kez; yine de en sonuncusu). */
  async changeReasonsTx(tx: Tx, orderId: string): Promise<Map<string, string | null>> {
    const rows = await tx
      .select({ itemId: orderItemChanges.orderItemId, reason: orderItemChanges.reason })
      .from(orderItemChanges)
      // F5.4 (E7): itiraz kaydı gerekçesizdir; gösterilen gerekçe kısmi onayınki.
      .where(and(eq(orderItemChanges.orderId, orderId), eq(orderItemChanges.kind, 'approval')))
      .orderBy(asc(orderItemChanges.createdAt), asc(orderItemChanges.id));
    return new Map(rows.map((row) => [row.itemId, row.reason]));
  }

  async historyTx(tx: Tx, orderId: string): Promise<OrderHistoryRow[]> {
    const rows = await tx
      .select({
        fromStatus: sql<OrderStatus | null>`${orderStatusHistory.fromStatus}`,
        toStatus: sql<OrderStatus>`${orderStatusHistory.toStatus}`,
        actorUserId: orderStatusHistory.actorUserId,
        note: orderStatusHistory.note,
        createdAt: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, orderId))
      .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.id));
    return rows;
  }

  /** F5.1a: toptancının siparişlerinden teslimat listelerine gereken alanlar (kapsam çağıranda). */
  async deliveryOrdersTx(
    tx: Tx,
    sellerId: string,
    orderIds: readonly string[],
  ): Promise<DeliveryOrderRow[]> {
    if (orderIds.length === 0) return [];
    return await tx
      .select({
        id: orders.id,
        number: orders.number,
        status: sql<OrderStatus>`${orders.status}`,
        buyerId: orders.buyerId,
        currencyCode: orders.currencyCode,
        total: orders.total,
        fulfillmentWarehouseId: orders.fulfillmentWarehouseId,
        deliverySnapshot: sql<DeliverySnapshot>`${orders.deliverySnapshot}`,
      })
      .from(orders)
      .where(and(eq(orders.sellerId, sellerId), inArray(orders.id, [...orderIds])));
  }

  /** Karşı taraf ünvanları (`order_party_names`, 100'lük parçalarla). */
  async partyNamesTx(tx: Tx, businessIds: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const unique = [...new Set(businessIds)];
    for (let start = 0; start < unique.length; start += ORDER_PARTY_NAMES_MAX) {
      const chunk = unique.slice(start, start + ORDER_PARTY_NAMES_MAX);
      const rows = await tx.execute<{ id: string; legal_name: string }>(
        sql`select id, legal_name from order_party_names(${`{${chunk.join(',')}}`}::uuid[])`,
      );
      for (const row of rows.rows) result.set(row.id, row.legal_name);
    }
    return result;
  }
}

/** Kapsam koşulları; `none` kapsamında null (sorgu yapılmaz). F4.7 belge sorgusu da kullanır. */
export function scopeConditions(businessId: string, scope: OrderScope): SQL[] | null {
  if (scope.kind === 'none') return null;
  if (scope.side === 'buyer') {
    const conditions: SQL[] = [eq(orders.buyerId, businessId)];
    if (scope.kind === 'branch') conditions.push(eq(orders.branchId, scope.branchId));
    return conditions;
  }
  const conditions: SQL[] = [eq(orders.sellerId, businessId)];
  if (scope.kind === 'assigned') {
    // Temsilci: bağlantısında atandığı müşteriler; kargocu (F5.1a V1): kendisine atanmış teslimatlar.
    const assigned = or(
      inArray(
        orders.connectionId,
        sql`(select c.id from connections c where c.seller_id = ${businessId} and c.sales_rep_membership_id = ${scope.membershipId})`,
      ),
      courierAssignedCondition(scope.membershipId),
    );
    if (assigned !== undefined) conditions.push(assigned);
  }
  if (scope.kind === 'warehouse') {
    conditions.push(eq(orders.fulfillmentWarehouseId, scope.warehouseId));
  }
  return conditions;
}
