// Teslimat çekirdeği (F5.1a; US-046, US-039 AC3; state-machines §3–§4; R57–R59, R68, R71;
// kullanıcı kararları S1 = A, S7 = A; Mimar V1–V4, V13, E2, E3). Sipariş ve teslimat aynı işlemde
// değişir; kilit sırası sipariş → teslimat. Stok `ship` siparişin kendi rezervasyonundan,
// `OrdersService` üzerinden (c4: `delivery → orders`, `delivery → inventory` yok). Salt-okunur
// abonelik atamayı ve yola çıkışı engellemez (E3). Bağlantı iptali akışı kesmez (R68): bağlantı
// durumuna bakılmaz. 🔒 Adres, telefon log / audit / outbox'a girmez.
import { Inject, Injectable } from '@nestjs/common';
import {
  COURIER_OPEN_DELIVERY_STATUSES,
  type CourierDeliveryListQuery,
  type CourierDeliveryListView,
  type CourierDeliveryView,
  type CourierListView,
  type DeliveryAssign,
  type DeliveryListQuery,
  type DeliveryListView,
  type DeliveryView,
} from '@b2b/shared';
import { type AuditRequestContext, AuditService } from '../../core/audit';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import {
  type DecisionOrderRow,
  type DeliveryOrderInfo,
  OrdersService,
  OrderStateMachine,
  OrderViewsService,
} from '../orders';
import { DeliveryStateMachine } from './delivery.state-machine';
import { DeliveryRepository, type DeliveryRow } from './delivery.repository';
import { deliveryProvider } from './providers';

export interface AssignResult {
  readonly created: boolean;
  readonly delivery: DeliveryView;
}

@Injectable()
export class DeliveryService {
  constructor(
    @Inject(DeliveryRepository) private readonly repository: DeliveryRepository,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(OrderViewsService) private readonly orderViews: OrderViewsService,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * `POST /orders/{id}/delivery` (US-046 AC1; V2, V3). `preparing` siparişe kargocu atanır: teslimat
   * `assigned` + sipariş `ready_to_ship` (`201`). Teslimat `assigned` iken aynı uç kargocuyu değiştirir
   * (`200`, audit). `in_transit` ve sonrası / başka sipariş durumu `409`; kargocu uygun değil `422`;
   * `manual_carrier` F5.5'e kadar `422`. Depo kapsamlı üye yalnız kendi deposunun siparişi (değilse 404).
   */
  async assign(
    tenant: TenantContext,
    orderId: string,
    body: DeliveryAssign,
    context: AuditRequestContext,
  ): Promise<AssignResult> {
    const provider = deliveryProvider(body.provider);
    if (provider === undefined || body.provider !== 'own_courier') {
      throw new DomainError('DELIVERY_PROVIDER_NOT_AVAILABLE');
    }
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const order = await this.orders.lockForDeliveryTx(tx, tenant.businessId, orderId);
      if (order === undefined || !assignScopeCovers(tenant, order)) {
        throw new DomainError('NOT_FOUND');
      }
      const existing = await this.repository.lockByOrderTx(tx, tenant.businessId, orderId);
      if (existing === undefined) {
        OrderStateMachine.assertTransition(order.status, 'ready_to_ship', 'seller');
        const courierUserId = await this.eligibleCourierTx(tx, tenant, body.courierMembershipId);
        const id = this.ids.next();
        // Teslimat siparişten önce: `orders_guard` atanmış teslimat arar.
        await this.repository.insertTx(tx, {
          id,
          orderId,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          provider: provider.code,
          status: provider.initialStatus,
          courierMembershipId: body.courierMembershipId,
          now,
        });
        await this.orders.markReadyToShipTx(tx, order, tenant.userId, now);
        await this.audit.record(tx, {
          actor: { type: 'user', userId: tenant.userId },
          businessId: tenant.businessId,
          action: 'delivery.assigned',
          targetType: 'delivery',
          targetId: id,
          after: { orderId, courierMembershipId: body.courierMembershipId },
          context,
        });
        await this.notifyAssignedTx(tx, order, id, courierUserId);
        return { created: true, delivery: await this.viewTx(tx, tenant, id) };
      }

      // V3: yeniden atama yalnız `assigned` (sipariş `ready_to_ship`); `in_transit` sonrası 409.
      DeliveryStateMachine.assertTransition(existing.status, 'assigned', 'seller');
      if (order.status !== 'ready_to_ship') throw new DomainError('INVALID_STATE_TRANSITION');
      const courierUserId = await this.eligibleCourierTx(tx, tenant, body.courierMembershipId);
      if (existing.courierMembershipId !== body.courierMembershipId) {
        await this.repository.reassignTx(tx, existing.id, body.courierMembershipId, now);
        await this.audit.record(tx, {
          actor: { type: 'user', userId: tenant.userId },
          businessId: tenant.businessId,
          action: 'delivery.reassigned',
          targetType: 'delivery',
          targetId: existing.id,
          before: { courierMembershipId: existing.courierMembershipId },
          after: { courierMembershipId: body.courierMembershipId },
          context,
        });
        await this.notifyAssignedTx(tx, order, existing.id, courierUserId);
      }
      return { created: false, delivery: await this.viewTx(tx, tenant, existing.id) };
    });
  }

  /**
   * `POST /deliveries/{id}/depart` (US-046 AC2, US-039 AC3; V4; R58). Yalnız kendi teslimatı
   * (başkasınınki ve başka işletmeninki `404`). Sıra: sipariş + teslimat kilidi → geçişler → stok
   * `ship` (sipariş hâlâ `ready_to_ship`) → teslimat `in_transit` → sipariş `shipped` → geçmiş →
   * `order.shipped`. İkinci çağrı `409`. Ekipten çıkarılan / izni alınan kargocu çağıramaz (guard).
   */
  async depart(tenant: TenantContext, deliveryId: string): Promise<DeliveryView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const found = await this.repository.findTx(tx, tenant.businessId, deliveryId);
      if (found?.courierMembershipId !== tenant.membershipId) throw new DomainError('NOT_FOUND');
      const order = await this.orders.lockForDeliveryTx(tx, tenant.businessId, found.orderId);
      if (order === undefined) throw new DomainError('NOT_FOUND');
      const delivery = await this.repository.lockByOrderTx(tx, tenant.businessId, found.orderId);
      // Kilitten sonra yeniden: eşzamanlı yeniden atama kargocuyu değiştirmiş olabilir.
      if (delivery?.id !== deliveryId || delivery.courierMembershipId !== tenant.membershipId) {
        throw new DomainError('NOT_FOUND');
      }
      DeliveryStateMachine.assertTransition(delivery.status, 'in_transit', 'courier');
      await this.orders.shipStockTx(tx, order, tenant.userId, now);
      await this.repository.departTx(tx, deliveryId, now);
      await this.orders.markShippedTx(tx, order, tenant.userId, now);
      return await this.viewTx(tx, tenant, deliveryId);
    });
  }

  /**
   * `GET /deliveries/mine` (US-046 AC3; R57; S1 = A). Kargocuya atanmış, teslim edilmemiş
   * teslimatlar; adres, konum, iletişim (arşivli perakendecide boş) ve tahsil edilecek tutar
   * (`orders.total`). Başka kargocunun teslimatı listede yok.
   */
  async mine(
    tenant: TenantContext,
    query: CourierDeliveryListQuery,
  ): Promise<CourierDeliveryListView> {
    return await withTenantTx(tenant, async (tx) => {
      const rows = await this.repository.listMineTx(tx, {
        sellerId: tenant.businessId,
        membershipId: tenant.membershipId,
        statuses: query.status === undefined ? COURIER_OPEN_DELIVERY_STATUSES : [query.status],
        cursor: query.cursor,
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const infos = await this.orderViews.deliveryOrdersTx(
        tx,
        tenant.businessId,
        page.map((row) => row.orderId),
      );
      return {
        items: page.flatMap((row) => {
          const info = infos.get(row.orderId);
          return info === undefined ? [] : [courierView(row, info)];
        }),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /** `GET /deliveries` (`delivery.view` all / warehouse; F5.1b toptancı listesi). */
  async list(tenant: TenantContext, query: DeliveryListQuery): Promise<DeliveryListView> {
    const scope = tenant.permissions.get('delivery.view');
    const warehouseId = scope === 'warehouse' ? tenant.warehouseId : undefined;
    if (scope !== 'all' && (scope !== 'warehouse' || warehouseId === null)) {
      return { items: [], nextCursor: null };
    }
    return await withTenantTx(tenant, async (tx) => {
      const rows = await this.repository.listSellerTx(tx, {
        sellerId: tenant.businessId,
        warehouseId: warehouseId ?? undefined,
        status: query.status,
        courierMembershipId: query.courierMembershipId,
        cursor: query.cursor,
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      return {
        items: await this.viewsTx(tx, tenant, page),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /** `GET /deliveries/couriers` (E2; `delivery.assign`): atanabilir kargocular, ada göre. */
  async couriers(tenant: TenantContext): Promise<CourierListView> {
    return await withTenantTx(tenant, async (tx) => ({
      items: (await this.repository.couriersTx(tx)).map((row) => ({
        membershipId: row.membershipId,
        fullName: row.fullName,
      })),
    }));
  }

  private async eligibleCourierTx(
    tx: Tx,
    tenant: TenantContext,
    membershipId: string,
  ): Promise<string> {
    const userId = await this.repository.courierUserTx(tx, tenant.businessId, membershipId);
    if (userId === null) throw new DomainError('COURIER_NOT_ELIGIBLE');
    return userId;
  }

  /** V13: atama → kargocu (yükte yalnız kimlik). */
  private async notifyAssignedTx(
    tx: Tx,
    order: DecisionOrderRow,
    deliveryId: string,
    courierUserId: string,
  ): Promise<void> {
    await this.outbox.write(tx, {
      type: 'delivery.assigned',
      aggregateType: 'delivery',
      aggregateId: deliveryId,
      businessIds: [order.sellerId],
      payload: {
        deliveryId,
        orderId: order.id,
        sellerId: order.sellerId,
        userId: courierUserId,
      },
    });
  }

  private async viewTx(tx: Tx, tenant: TenantContext, deliveryId: string): Promise<DeliveryView> {
    const row = await this.repository.findTx(tx, tenant.businessId, deliveryId);
    if (row === undefined) throw new DomainError('NOT_FOUND');
    const [view] = await this.viewsTx(tx, tenant, [row]);
    if (view === undefined) throw new DomainError('NOT_FOUND');
    return view;
  }

  private async viewsTx(
    tx: Tx,
    tenant: TenantContext,
    rows: readonly DeliveryRow[],
  ): Promise<DeliveryView[]> {
    const infos = await this.orderViews.deliveryOrdersTx(
      tx,
      tenant.businessId,
      rows.map((row) => row.orderId),
    );
    const names = await this.repository.courierNamesTx(
      tx,
      rows.map((row) => row.id),
    );
    return rows.flatMap((row) => {
      const info = infos.get(row.orderId);
      if (info === undefined) return [];
      return [
        {
          id: row.id,
          provider: row.provider,
          status: row.status,
          courierName: names.get(row.id) ?? null,
          assignedAt: row.assignedAt.toISOString(),
          departedAt: row.departedAt?.toISOString() ?? null,
          orderId: row.orderId,
          orderNumber: info.number,
          orderStatus: info.status,
          buyerId: info.buyerId,
          buyerName: info.buyerName,
          branchName: info.branchName,
          courierMembershipId: row.courierMembershipId,
        },
      ];
    });
  }
}

/**
 * V2: `delivery.assign` `all` her sipariş; `warehouse` yalnız karşılama deposu üyenin deposu olan
 * sipariş (depo boş sipariş görünmez; F4.6a K1 ile aynı dil). Kapsam dışı `404`.
 */
function assignScopeCovers(tenant: TenantContext, order: DecisionOrderRow): boolean {
  const scope = tenant.permissions.get('delivery.assign');
  if (scope === 'all') return true;
  return (
    scope === 'warehouse' &&
    tenant.warehouseId !== null &&
    order.fulfillmentWarehouseId === tenant.warehouseId
  );
}

function courierView(row: DeliveryRow, info: DeliveryOrderInfo): CourierDeliveryView {
  return {
    id: row.id,
    status: row.status === 'in_transit' ? 'in_transit' : 'assigned',
    orderId: row.orderId,
    orderNumber: info.number,
    buyerName: info.buyerName,
    branchName: info.branchName,
    addressLine: info.addressLine,
    regionId: info.regionId,
    geoLat: info.geoLat,
    geoLng: info.geoLng,
    contactName: info.contactName,
    contactPhone: info.contactPhone,
    amountToCollect: info.total,
    currency: info.currency,
    assignedAt: row.assignedAt.toISOString(),
    departedAt: row.departedAt?.toISOString() ?? null,
  };
}
