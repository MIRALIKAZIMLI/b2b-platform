// Belge okumaları ve yazmaları (F4.7). `documents` P tablosu RLS'iyle (taraf sınırı); işletme içi
// kapsam `orderScopeConditions` ile (sipariş kapsamda değilse belge de yok → `404`). Taraf ünvanı,
// VÖEN ve dosya nesnesi yalnız DEFINER `document_order_parties` / `document_file_ref` ile (0054).
// Satır başına sorgu yok: sipariş + satırlar (birim kısaltması birleştirilerek) + taraflar.
import { Injectable } from '@nestjs/common';
import type { DocumentFailureCode, DocumentStatus, OrderStatus } from '@b2b/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { orderItems, orders, type OrderScope, orderScopeConditions } from '../orders';
import { documents } from './documents.schema';
import type {
  OrderDocumentParties,
  OrderDocumentSourceItem,
  OrderDocumentSourceOrder,
} from './order-document.model';

export interface DocumentOrderRow extends OrderDocumentSourceOrder {
  readonly id: string;
  readonly status: OrderStatus;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly languageCode: string;
}

export interface DocumentRow {
  readonly id: string;
  readonly orderId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly languageCode: string;
  readonly contentHash: string;
  readonly status: DocumentStatus;
  readonly fileId: string | null;
  readonly failureCode: DocumentFailureCode | null;
}

const documentColumns = {
  id: documents.id,
  orderId: sql<string>`${documents.orderId}`,
  sellerId: documents.sellerId,
  buyerId: documents.buyerId,
  languageCode: documents.languageCode,
  contentHash: documents.contentHash,
  status: sql<DocumentStatus>`${documents.status}`,
  fileId: documents.fileId,
  failureCode: sql<DocumentFailureCode | null>`${documents.failureCode}`,
};

const orderColumns = {
  id: orders.id,
  status: sql<OrderStatus>`${orders.status}`,
  sellerId: orders.sellerId,
  buyerId: orders.buyerId,
  languageCode: orders.languageCode,
  number: orders.number,
  currencyCode: orders.currencyCode,
  vatIncluded: orders.vatIncluded,
  subtotal: orders.subtotal,
  discountTotal: orders.discountTotal,
  vatTotal: orders.vatTotal,
  total: orders.total,
  submittedAt: orders.submittedAt,
  branchName: sql<string>`${orders.deliverySnapshot}->>'branchName'`,
  addressLine: sql<string>`coalesce(${orders.deliverySnapshot}->>'addressLine', '')`,
};

@Injectable()
export class DocumentsRepository {
  /** Kapsamdaki sipariş (API); `scope` verilmezse yalnız RLS (worker, belge satırından gelen sipariş). */
  async findOrderTx(
    tx: Tx,
    orderId: string,
    access: { readonly businessId: string; readonly scope: OrderScope } | null,
  ): Promise<DocumentOrderRow | undefined> {
    const conditions = access === null ? [] : orderScopeConditions(access.businessId, access.scope);
    if (conditions === null) return undefined;
    const rows = await tx
      .select(orderColumns)
      .from(orders)
      .where(and(eq(orders.id, orderId), ...conditions))
      .limit(1);
    return rows[0];
  }

  async itemsTx(tx: Tx, orderId: string): Promise<OrderDocumentSourceItem[]> {
    return await tx
      .select({
        name: sql<Record<string, string>>`${orderItems.nameSnapshot}`,
        unitCode: orderItems.unitCode,
        unitAbbreviation: sql<Record<
          string,
          string
        > | null>`(select u.abbreviation from units u where u.code = ${orderItems.unitCode})`,
        qtyOrdered: orderItems.qtyOrdered,
        qtyApproved: orderItems.qtyApproved,
        unitPrice: orderItems.unitPrice,
        baseUnitPrice: orderItems.baseUnitPrice,
        vatRate: orderItems.vatRate,
        vatIncluded: orderItems.vatIncluded,
        lotNo: orderItems.lotNo,
        expiryDate: orderItems.expiryDate,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.id));
  }

  /** İki tarafın ünvanı + VÖEN'i (DEFINER; çağıran taraf değilse `undefined`). */
  async partiesTx(tx: Tx, orderId: string): Promise<OrderDocumentParties | undefined> {
    const result = await tx.execute<{
      seller_legal_name: string;
      seller_voen: string | null;
      seller_timezone: string;
      buyer_legal_name: string;
      buyer_voen: string | null;
    }>(sql`select * from document_order_parties(${orderId}::uuid)`);
    const row = result.rows[0];
    if (row === undefined) return undefined;
    return {
      sellerLegalName: row.seller_legal_name,
      sellerVoen: row.seller_voen,
      sellerTimezone: row.seller_timezone,
      buyerLegalName: row.buyer_legal_name,
      buyerVoen: row.buyer_voen,
    };
  }

  async findByContentTx(
    tx: Tx,
    orderId: string,
    languageCode: string,
    contentHash: string,
  ): Promise<DocumentRow | undefined> {
    const rows = await tx
      .select(documentColumns)
      .from(documents)
      .where(
        and(
          eq(documents.type, 'order_document'),
          eq(documents.orderId, orderId),
          eq(documents.languageCode, languageCode),
          eq(documents.contentHash, contentHash),
        ),
      )
      .limit(1);
    return rows[0];
  }

  /** Yeni `pending` belge; aynı içerik başka istekle eklenmişse `false` (benzersiz dizin). */
  async insertTx(
    tx: Tx,
    input: {
      readonly id: string;
      readonly order: Pick<DocumentOrderRow, 'id' | 'sellerId' | 'buyerId'>;
      readonly languageCode: string;
      readonly contentHash: string;
      readonly userId: string;
      readonly now: Date;
    },
  ): Promise<boolean> {
    const rows = await tx
      .insert(documents)
      .values({
        id: input.id,
        sellerId: input.order.sellerId,
        buyerId: input.order.buyerId,
        type: 'order_document',
        orderId: input.order.id,
        languageCode: input.languageCode,
        contentHash: input.contentHash,
        status: 'pending',
        requestedByUserId: input.userId,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing()
      .returning({ id: documents.id });
    return rows.length > 0;
  }

  /** Belge ve siparişi kapsamda mı (API `GET /documents/{id}`). */
  async findInScopeTx(
    tx: Tx,
    documentId: string,
    businessId: string,
    scope: OrderScope,
  ): Promise<DocumentRow | undefined> {
    const conditions = orderScopeConditions(businessId, scope);
    if (conditions === null) return undefined;
    const rows = await tx
      .select(documentColumns)
      .from(documents)
      .innerJoin(orders, eq(orders.id, documents.orderId))
      .where(and(eq(documents.id, documentId), ...conditions))
      .limit(1);
    return rows[0];
  }

  /** Worker: belge satırı (RLS: iş açan taraf). */
  async findTx(tx: Tx, documentId: string): Promise<DocumentRow | undefined> {
    const rows = await tx
      .select(documentColumns)
      .from(documents)
      .where(eq(documents.id, documentId))
      .limit(1);
    return rows[0];
  }

  /** `failed` → `pending` (yeniden deneme isteği); değiştiyse `true`. */
  async retryFailedTx(tx: Tx, documentId: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(documents)
      .set({ status: 'pending', failureCode: null, updatedAt: now })
      .where(and(eq(documents.id, documentId), eq(documents.status, 'failed')))
      .returning({ id: documents.id });
    return rows.length > 0;
  }

  async markReadyTx(tx: Tx, documentId: string, fileId: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(documents)
      .set({ status: 'ready', fileId, updatedAt: now })
      .where(and(eq(documents.id, documentId), eq(documents.status, 'pending')))
      .returning({ id: documents.id });
    return rows.length > 0;
  }

  async markFailedTx(
    tx: Tx,
    documentId: string,
    failureCode: DocumentFailureCode,
    now: Date,
  ): Promise<boolean> {
    const rows = await tx
      .update(documents)
      .set({ status: 'failed', failureCode, updatedAt: now })
      .where(and(eq(documents.id, documentId), eq(documents.status, 'pending')))
      .returning({ id: documents.id });
    return rows.length > 0;
  }

  /** Hazır belgenin dosya nesnesi (DEFINER; karşı tarafın dosyası dahil). */
  async fileRefTx(
    tx: Tx,
    documentId: string,
  ): Promise<{ readonly bucket: 'public' | 'private'; readonly objectKey: string } | undefined> {
    const result = await tx.execute<{ bucket: 'public' | 'private'; object_key: string }>(
      sql`select bucket, object_key from document_file_ref(${documentId}::uuid)`,
    );
    const row = result.rows[0];
    return row === undefined ? undefined : { bucket: row.bucket, objectKey: row.object_key };
  }
}
