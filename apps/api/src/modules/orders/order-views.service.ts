// Sipariş listesi ve detayı (F4.6a; openapi `GET /orders`, `GET /orders/{id}`; R50, R53).
// Kapsam `orderScope` (izin `orders.view`): satıcı `all` / `assigned` (temsilci) / `warehouse`
// (K1), alıcı `all` / `branch`. `mine` (F4.2b K1 = A) gönderen kullanıcıya daraltır. Kapsam dışı
// veya başka işletmenin siparişi `404`. `deliverySnapshot` 🔒 yalnız yanıtta; log/audit'e girmez.
import { Inject, Injectable } from '@nestjs/common';
import type { OrderDetailView, OrderListQuery, OrderListView, OrderSummaryView } from '@b2b/shared';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import type { TenantContext } from '../../core/tenant-context';
import { historyActor, orderScope } from './order-scope';
import { type OrderRow, OrderViewsRepository } from './order-views.repository';

/** F4.8 tekrar sipariş kaynağı: siparişin şubesi ve satırları (satır sırası korunur). */
export interface ReorderSource {
  readonly branchId: string;
  readonly lines: readonly {
    readonly packagingId: string;
    readonly qtyOrdered: string;
    readonly nameSnapshot: Record<string, string>;
  }[];
}

@Injectable()
export class OrderViewsService {
  constructor(@Inject(OrderViewsRepository) private readonly repository: OrderViewsRepository) {}

  async list(tenant: TenantContext, query: OrderListQuery): Promise<OrderListView> {
    const scope = orderScope(tenant);
    // Şube kapsamlı üye başka şubeyi süzemez (sepetle aynı dil: 404).
    if (
      scope.kind === 'branch' &&
      query.branchId !== undefined &&
      query.branchId !== scope.branchId
    ) {
      throw new DomainError('NOT_FOUND');
    }
    return await withTenantTx(tenant, async (tx) => {
      const rows = await this.repository.listTx(tx, tenant.businessId, scope, {
        statuses: query.status,
        branchId: query.branchId,
        counterpartyId: query.counterpartyId,
        from: query.from === undefined ? undefined : new Date(query.from),
        to: query.to === undefined ? undefined : new Date(query.to),
        submittedByUserId: query.mine === true ? tenant.userId : undefined,
        cursor: query.cursor,
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const names = await this.repository.partyNamesTx(
        tx,
        page.flatMap((row) => [row.sellerId, row.buyerId]),
      );
      return {
        items: page.map((row) => summary(row, names)),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /**
   * F4.8 (US-045 AC1): perakendecinin `orders.view` kapsamında gördüğü siparişin satırları. Çağıranın
   * işlemi içinde (`cart` sepete yazar). Görünmeyen, toptancı bakışındaki veya başka işletmenin
   * siparişi `undefined` (çağıran `404`). K1 = A: miktar perakendecinin istediği (`qty_ordered`).
   */
  async reorderSourceTx(
    tx: Tx,
    tenant: TenantContext,
    orderId: string,
  ): Promise<ReorderSource | undefined> {
    const scope = orderScope(tenant);
    if (scope.side !== 'buyer') return undefined;
    const row = await this.repository.findTx(tx, tenant.businessId, scope, orderId);
    if (row === undefined) return undefined;
    const items = await this.repository.itemsTx(tx, orderId);
    return {
      branchId: row.branchId,
      lines: items.map((item) => ({
        packagingId: item.packagingId,
        qtyOrdered: item.qtyOrdered,
        nameSnapshot: item.nameSnapshot,
      })),
    };
  }

  async detail(tenant: TenantContext, orderId: string): Promise<OrderDetailView> {
    const scope = orderScope(tenant);
    return await withTenantTx(tenant, async (tx) => {
      const row = await this.repository.findTx(tx, tenant.businessId, scope, orderId);
      if (row === undefined) throw new DomainError('NOT_FOUND');
      const [items, reasons, history, names] = [
        await this.repository.itemsTx(tx, orderId),
        await this.repository.changeReasonsTx(tx, orderId),
        await this.repository.historyTx(tx, orderId),
        await this.repository.partyNamesTx(tx, [row.sellerId, row.buyerId]),
      ];
      const base = header(row, names);
      const snapshot = row.deliverySnapshot;
      return {
        ...base,
        vatIncluded: row.vatIncluded,
        subtotal: row.subtotal,
        discountTotal: row.discountTotal,
        vatTotal: row.vatTotal,
        total: row.total,
        paymentTermDays: row.paymentTermDays,
        deliveredAt: row.deliveredAt?.toISOString() ?? null,
        autoConfirmed: row.autoConfirmed,
        rejectReason: row.rejectReason,
        deliverySnapshot: {
          branchName: snapshot.branchName,
          addressLine: snapshot.addressLine,
          regionId: snapshot.regionId ?? null,
          geoLat: snapshot.geoLat ?? null,
          geoLng: snapshot.geoLng ?? null,
          // Arşivlenen perakendecide iletişim silinir (R52): alan yoksa null.
          contactName: optionalText(snapshot, 'contactName'),
          contactPhone: optionalText(snapshot, 'contactPhone'),
        },
        items: items.map((item) => ({
          id: item.id,
          variantId: item.variantId,
          packagingId: item.packagingId,
          name: item.nameSnapshot,
          unitCode: item.unitCode,
          qtyOrdered: item.qtyOrdered,
          qtyApproved: item.qtyApproved,
          unitPrice: item.unitPrice,
          priceSource: item.priceSource,
          tierDiscountPercent: item.tierDiscountPct,
          branchDiscountPercent: item.branchDiscountPct,
          vatRate: item.vatRate,
          lineTotal: item.lineTotal,
          changeReason: reasons.get(item.id) ?? null,
          lotNo: item.lotNo,
          expiryDate: item.expiryDate,
        })),
        history: history.map((entry) => ({
          from: entry.fromStatus,
          to: entry.toStatus,
          at: entry.createdAt.toISOString(),
          actor: historyActor(entry.fromStatus, entry.toStatus, entry.actorUserId),
          note: entry.note,
        })),
      };
    });
  }
}

/** Anlık görüntüde olmayabilecek alan (arşiv tetikleyicisi siler). */
function optionalText(snapshot: object, key: string): string | null {
  const value: unknown = (snapshot as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

function summary(row: OrderRow, names: ReadonlyMap<string, string>): OrderSummaryView {
  return { ...header(row, names), total: row.total, itemCount: row.itemCount };
}

/** Liste ve detayın ortak başlığı. */
function header(
  row: OrderRow,
  names: ReadonlyMap<string, string>,
): Omit<OrderSummaryView, 'total' | 'itemCount'> {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    sellerId: row.sellerId,
    sellerName: names.get(row.sellerId) ?? null,
    buyerId: row.buyerId,
    buyerName: names.get(row.buyerId) ?? null,
    branchId: row.branchId,
    branchName: row.deliverySnapshot.branchName,
    currency: row.currencyCode,
    submittedAt: row.submittedAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString() ?? null,
  };
}
