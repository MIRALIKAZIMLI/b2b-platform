// Teslimat çekirdeği (F5.1a; US-046, US-039 AC3; state-machines §3–§4; R57–R59, R68, R71;
// kullanıcı kararları S1 = A, S7 = A; Mimar V1–V4, V13, E2, E3). Sipariş ve teslimat aynı işlemde
// değişir; kilit sırası sipariş → teslimat. Stok `ship` siparişin kendi rezervasyonundan,
// `OrdersService` üzerinden (c4: `delivery → orders`, `delivery → inventory` yok). Salt-okunur
// abonelik atamayı ve yola çıkışı engellemez (E3). Bağlantı iptali akışı kesmez (R68): bağlantı
// durumuna bakılmaz. 🔒 Adres, telefon log / audit / outbox'a girmez.
// F5.2a (US-047; SF-06; R60, R61; Mimar V5–V8, V13, E3–E6): "Teslim ettim" (kanıt, konum, zaman,
// fotoğraf) ve "Teslim edilemedi" (deneme). 🔒 Konum ve fotoğraf kimliği log / audit / outbox'a
// girmez; mesafe ve uyuşmazlık yalnız toptancı bakışında (V7).
// F5.5 (US-049; K1 = A, K2 = A; Mimar E1–E4): dış kargo (`manual_carrier`) firma + takip no ile
// `preparing → shipped`; toptancı "Teslim edildi" (`seller_delivered` kanıtı, sunucu zamanı).
import { Inject, Injectable } from '@nestjs/common';
import {
  COURIER_OPEN_DELIVERY_STATUSES,
  type CourierDeliveryListQuery,
  type CourierDeliveryListView,
  type CourierDeliveryView,
  type CourierListView,
  type DeliveryAssign,
  type DeliveryDelivered,
  type DeliveryFailed,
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
import { SellerSetupRepository } from '../businesses';
import { FilesService } from '../files';
import { PaymentsService } from '../ledger';
import {
  type DecisionOrderRow,
  type DeliveryOrderInfo,
  OrdersService,
  OrderStateMachine,
  OrderViewsService,
} from '../orders';
import { SettingsService } from '../settings';
import { DeliveryStateMachine } from './delivery.state-machine';
import { DeliveryRepository, type DeliveryRow } from './delivery.repository';
import { branchPoint, checkLocation } from './geo';
import { deliveryProvider } from './providers';

const HOUR_MS = 3_600_000;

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
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(SellerSetupRepository) private readonly sellerSetup: SellerSetupRepository,
    @Inject(FilesService) private readonly files: Pick<FilesService, 'readyFile'>,
    @Inject(PaymentsService) private readonly payments: Pick<PaymentsService, 'postDoorCashTx'>,
  ) {}

  /**
   * `POST /orders/{id}/delivery` (US-046 AC1; V2, V3). `preparing` siparişe kargocu atanır: teslimat
   * `assigned` + sipariş `ready_to_ship` (`201`). Teslimat `assigned` iken aynı uç kargocuyu değiştirir
   * (`200`, audit). `in_transit` ve sonrası / başka sipariş durumu `409`; kargocu uygun değil `422`.
   * F5.5: `manual_carrier` ayrı dal (`assignManual`). Depo kapsamlı üye yalnız kendi deposunun
   * siparişi (değilse 404).
   */
  async assign(
    tenant: TenantContext,
    orderId: string,
    body: DeliveryAssign,
    context: AuditRequestContext,
  ): Promise<AssignResult> {
    const provider = deliveryProvider(body.provider);
    if (provider === undefined) throw new DomainError('DELIVERY_PROVIDER_NOT_AVAILABLE');
    if (body.provider === 'manual_carrier') {
      return await this.assignManual(tenant, orderId, body, context);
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
          assignedBy: tenant.userId,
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
        // Müfettiş #122 N2: eski kargocu hâlâ uygunsa "teslimat başkasına verildi" bildirimi.
        const previousUserId =
          existing.courierMembershipId === null
            ? null
            : await this.repository.courierUserTx(
                tx,
                tenant.businessId,
                existing.courierMembershipId,
              );
        await this.repository.reassignTx(tx, existing.id, {
          courierMembershipId: body.courierMembershipId,
          assignedBy: tenant.userId,
          now,
        });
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
        if (previousUserId !== null) {
          await this.notifyCourierTx(tx, 'delivery.unassigned', order, existing.id, previousUserId);
        }
      }
      return { created: false, delivery: await this.viewTx(tx, tenant, existing.id) };
    });
  }

  /**
   * F5.5 `POST /orders/{id}/delivery` `manual_carrier` (US-049 AC1; R58, R59; Mimar E2). Yalnız
   * teslimatı olmayan `preparing` sipariş (teslimat varsa ya da başka durum `409`). Sıra: sipariş +
   * teslimat kilidi → teslimat `in_transit` (çıkış anı şimdi) → stok `ship` (sipariş hâlâ `preparing`;
   * bekçi dış kargo teslimatı arar) → sipariş `shipped` + geçmiş + `order.shipped`. Firma ve takip no
   * audit'e girmez (teslimat satırında).
   */
  private async assignManual(
    tenant: TenantContext,
    orderId: string,
    body: Extract<DeliveryAssign, { provider: 'manual_carrier' }>,
    context: AuditRequestContext,
  ): Promise<AssignResult> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const order = await this.orders.lockForDeliveryTx(tx, tenant.businessId, orderId);
      if (order === undefined || !assignScopeCovers(tenant, order)) {
        throw new DomainError('NOT_FOUND');
      }
      const existing = await this.repository.lockByOrderTx(tx, tenant.businessId, orderId);
      if (existing !== undefined) throw new DomainError('INVALID_STATE_TRANSITION');
      OrderStateMachine.assertTransition(order.status, 'shipped', 'seller');
      const id = this.ids.next();
      await this.repository.insertManualTx(tx, {
        id,
        orderId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        carrierName: body.carrierName,
        trackingNo: body.trackingNo,
        assignedBy: tenant.userId,
        now,
      });
      await this.orders.shipStockTx(tx, order, tenant.userId, now);
      await this.orders.markShippedTx(tx, order, tenant.userId, now);
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'delivery.shipped_manual',
        targetType: 'delivery',
        targetId: id,
        after: { orderId, provider: 'manual_carrier' },
        context,
      });
      return { created: true, delivery: await this.viewTx(tx, tenant, id) };
    });
  }

  /**
   * F5.5 `POST /deliveries/{id}/carrier-delivered` (US-049 AC2; Mimar E1, E3). Toptancı dış kargonun
   * ulaştığını kaydeder: yalnız `manual_carrier` + `in_transit` (aksi `409`); kapsam `delivery.assign`
   * (dışı `404`). Teslim anı sunucu `Clock`'u, konum yok. Sıra: kanıt `seller_delivered` → teslimat
   * `delivered_pending` → sipariş `delivered_pending_confirmation` + geçmiş + `order.delivered_pending`.
   * F6.2 (US-057 AC1, #127): aynı işlemde audit `delivery.carrier_delivered` (after yalnız sipariş).
   */
  async carrierDelivered(
    tenant: TenantContext,
    deliveryId: string,
    context: AuditRequestContext,
  ): Promise<DeliveryView> {
    const now = this.clock.now();
    // Ayar kendi bağlantısıyla okunur: işlem açılmadan önce (iç içe işlem yok).
    const windows = await this.confirmWindows(tenant, now);
    return await withTenantTx(tenant, async (tx) => {
      const found = await this.repository.findTx(tx, tenant.businessId, deliveryId);
      if (found === undefined) throw new DomainError('NOT_FOUND');
      const order = await this.orders.lockForDeliveryTx(tx, tenant.businessId, found.orderId);
      if (order === undefined || !assignScopeCovers(tenant, order)) {
        throw new DomainError('NOT_FOUND');
      }
      const delivery = await this.repository.lockByOrderTx(tx, tenant.businessId, found.orderId);
      if (delivery?.id !== deliveryId) throw new DomainError('NOT_FOUND');
      if (delivery.provider !== 'manual_carrier') throw new DomainError('INVALID_STATE_TRANSITION');
      DeliveryStateMachine.assertTransition(delivery.status, 'delivered_pending', 'seller');
      OrderStateMachine.assertTransition(order.status, 'delivered_pending_confirmation', 'seller');
      await this.repository.insertProofTx(tx, {
        id: this.ids.next(),
        deliveryId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        kind: 'seller_delivered',
        fileId: null,
        geoLat: null,
        geoLng: null,
        distanceM: null,
        userId: tenant.userId,
        reportedAt: now,
        now,
      });
      await this.repository.markDeliveredTx(tx, deliveryId, {
        deliveredAt: now,
        autoConfirmAt: windows.autoConfirmAt,
        confirmReminderAt: windows.confirmReminderAt,
        locationMismatch: false,
        now,
      });
      await this.orders.markDeliveredPendingTx(tx, order, {
        userId: tenant.userId,
        now,
        autoConfirmHours: windows.autoHours,
      });
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'delivery.carrier_delivered',
        targetType: 'delivery',
        targetId: deliveryId,
        after: { orderId: order.id },
        context,
      });
      return await this.viewTx(tx, tenant, deliveryId);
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
   * `POST /deliveries/{id}/delivered` (US-047 AC1–AC3; SF-06; V5–V8). Yalnız kendi `in_transit`
   * teslimatı (başkasınınki `404`, başka durum `409`). Sıra: `cashCollected` izni → zaman →
   * fotoğraf → kilitler → geçiş → kapıda tahsilat (F5.7a) → konum → kanıt → teslimat
   * `delivered_pending` → sipariş `delivered_pending_confirmation` + geçmiş + bildirim. Aynı
   * `Idempotency-Key` aynı yanıtı döner (interceptor); farklı anahtarla ikinci çağrı `409`.
   */
  async delivered(
    tenant: TenantContext,
    deliveryId: string,
    body: DeliveryDelivered,
  ): Promise<DeliveryView> {
    // F5.7a (E2): kapıda tahsilat tahsilat izni ister (kargocu rolünde `assigned`); biçim şemada.
    if (body.cashCollected !== undefined && !tenant.permissions.has('ledger.payment.create')) {
      throw new DomainError('PERMISSION_DENIED');
    }
    const now = this.clock.now();
    // Ayarlar ve dosya denetimi kendi bağlantısıyla okunur: işlem açılmadan önce (iç içe işlem yok).
    const deliveredAt = await this.reportedAt(tenant, body.deliveredAt, now);
    if (body.photoFileId !== undefined) await this.assertPhotoFile(tenant, body.photoFileId);
    const threshold = await this.settings.get(
      'delivery.location_mismatch_meters',
      tenant.businessId,
    );
    const windows = await this.confirmWindows(tenant, now);
    return await withTenantTx(tenant, async (tx) => {
      const { order, delivery } = await this.lockOwnTx(tx, tenant, deliveryId);
      DeliveryStateMachine.assertTransition(delivery.status, 'delivered_pending', 'courier');
      OrderStateMachine.assertTransition(order.status, 'delivered_pending_confirmation', 'seller');
      // F5.7a kapıda tahsilat (US-051 AC2; S3 = A; M1): kanıttan önce, teslimat hâlâ `in_transit`;
      // ödeme + cari alacağı + kargocu nakdi aynı işlemde (hata her şeyi geri alır).
      if (body.cashCollected !== undefined) {
        await this.payments.postDoorCashTx(tx, tenant, {
          deliveryId,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          orderCurrency: order.currencyCode,
          receivedAt: deliveredAt,
          cash: body.cashCollected,
        });
      }
      const fileId = await this.photoTx(tx, tenant, body.photoFileId);

      const info = (await this.orderViews.deliveryOrdersTx(tx, tenant.businessId, [order.id])).get(
        order.id,
      );
      const courierPoint =
        body.lat === undefined || body.lng === undefined ? null : { lat: body.lat, lng: body.lng };
      const location = checkLocation(
        courierPoint,
        branchPoint(info?.geoLat ?? null, info?.geoLng ?? null),
        threshold,
      );

      await this.repository.insertProofTx(tx, {
        id: this.ids.next(),
        deliveryId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        fileId,
        geoLat: courierPoint === null ? null : courierPoint.lat.toFixed(6),
        geoLng: courierPoint === null ? null : courierPoint.lng.toFixed(6),
        distanceM: location.distanceM,
        userId: tenant.userId,
        reportedAt: deliveredAt,
        now,
      });
      await this.repository.markDeliveredTx(tx, deliveryId, {
        deliveredAt,
        autoConfirmAt: windows.autoConfirmAt,
        confirmReminderAt: windows.confirmReminderAt,
        locationMismatch: location.mismatch,
        now,
      });
      await this.orders.markDeliveredPendingTx(tx, order, {
        userId: tenant.userId,
        now,
        autoConfirmHours: windows.autoHours,
      });
      return await this.viewTx(tx, tenant, deliveryId);
    });
  }

  /**
   * `POST /deliveries/{id}/failed` (US-047 AC4; V13). Yalnız kendi `in_transit` teslimatı; durum
   * değişmez, deneme kaydı yazılır; toptancının `orders.approve` yetkilileri + atayana bildirim.
   * Her çağrı ayrı denemedir (E4).
   */
  async failed(
    tenant: TenantContext,
    deliveryId: string,
    body: DeliveryFailed,
  ): Promise<DeliveryView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const { order, delivery } = await this.lockOwnTx(tx, tenant, deliveryId);
      // Deneme yalnız yoldaki teslimatta (in_transit → in_transit); `assigned → in_transit` "yola
      // çıktım" geçişidir, burada geçerli değildir.
      if (delivery.status !== 'in_transit') {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }
      DeliveryStateMachine.assertTransition(delivery.status, 'in_transit', 'courier');
      await this.repository.insertAttemptTx(tx, {
        id: this.ids.next(),
        deliveryId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        reason: body.reason,
        note: body.note ?? null,
        geoLat: body.lat === undefined ? null : body.lat.toFixed(6),
        geoLng: body.lng === undefined ? null : body.lng.toFixed(6),
        userId: tenant.userId,
        now,
      });
      for (const userId of await this.repository.failedRecipientsTx(tx, deliveryId)) {
        await this.outbox.write(tx, {
          type: 'delivery.failed',
          aggregateType: 'delivery',
          aggregateId: deliveryId,
          businessIds: [order.sellerId],
          payload: { deliveryId, orderId: order.id, sellerId: order.sellerId, userId },
        });
      }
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
      // F5.2b (US-047 AC2): kargocu fotoğrafın gerekip gerekmediğini 422'den önce bilsin.
      const profile = await this.sellerSetup.findSellerProfileTx(tx, tenant.businessId);
      const requireDeliveryPhoto = profile?.requireDeliveryPhoto === true;
      return {
        items: page.flatMap((row) => {
          const info = infos.get(row.orderId);
          return info === undefined ? [] : [courierView(row, info, requireDeliveryPhoto)];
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

  /**
   * Kargocu uçlarının ortak girişi: yalnız kendi teslimatı (başkasınınki ve başka işletmeninki
   * `404`), kilit sırası sipariş → teslimat; kilitten sonra kargocu yeniden denetlenir (eşzamanlı
   * yeniden atama).
   */
  private async lockOwnTx(
    tx: Tx,
    tenant: TenantContext,
    deliveryId: string,
  ): Promise<{ order: DecisionOrderRow; delivery: DeliveryRow }> {
    const found = await this.repository.findTx(tx, tenant.businessId, deliveryId);
    if (found?.courierMembershipId !== tenant.membershipId) throw new DomainError('NOT_FOUND');
    const order = await this.orders.lockForDeliveryTx(tx, tenant.businessId, found.orderId);
    if (order === undefined) throw new DomainError('NOT_FOUND');
    const delivery = await this.repository.lockByOrderTx(tx, tenant.businessId, found.orderId);
    if (delivery?.id !== deliveryId || delivery.courierMembershipId !== tenant.membershipId) {
      throw new DomainError('NOT_FOUND');
    }
    return { order, delivery };
  }

  /**
   * F5.3a (Mimar kararı, Müfettiş #125 notu; K1 = A): otomatik onay anı **sunucu kayıt anından**
   * (çevrimdışı teslimde perakendeci tam süre alır; bildirilen teslim anı ve vade değişmez).
   * Hatırlatma aynı andan `delivery.confirm_reminder_hours` sonra; otomatik onaydan önce değilse yok.
   * Ayarlar kendi bağlantısıyla okunur: işlem açılmadan önce.
   */
  private async confirmWindows(
    tenant: TenantContext,
    now: Date,
  ): Promise<{ autoHours: number; autoConfirmAt: Date; confirmReminderAt: Date | null }> {
    const autoHours = await this.settings.get('delivery.auto_confirm_hours', tenant.businessId);
    const reminderHours = await this.settings.get(
      'delivery.confirm_reminder_hours',
      tenant.businessId,
    );
    return {
      autoHours,
      autoConfirmAt: new Date(now.getTime() + autoHours * HOUR_MS),
      confirmReminderAt:
        reminderHours < autoHours ? new Date(now.getTime() + reminderHours * HOUR_MS) : null,
    };
  }

  /**
   * R60 / V5: bildirilen teslim anı (yoksa sunucu zamanı). `delivery.offline_max_age_hours`'tan eski
   * `DELIVERY_TIMESTAMP_TOO_OLD`, `delivery.client_clock_skew_minutes`'tan ileri
   * `DELIVERY_TIMESTAMP_IN_FUTURE`.
   */
  private async reportedAt(
    tenant: TenantContext,
    reported: string | undefined,
    now: Date,
  ): Promise<Date> {
    if (reported === undefined) return now;
    const at = new Date(reported);
    const maxAgeHours = await this.settings.get(
      'delivery.offline_max_age_hours',
      tenant.businessId,
    );
    const skewMinutes = await this.settings.get(
      'delivery.client_clock_skew_minutes',
      tenant.businessId,
    );
    if (at.getTime() < now.getTime() - maxAgeHours * 3_600_000) {
      throw new DomainError('DELIVERY_TIMESTAMP_TOO_OLD');
    }
    if (at.getTime() > now.getTime() + skewMinutes * 60_000) {
      throw new DomainError('DELIVERY_TIMESTAMP_IN_FUTURE');
    }
    return at;
  }

  /**
   * US-047 AC2: toptancı fotoğrafı zorunlu tuttuysa fotoğrafsız `DELIVERY_PHOTO_REQUIRED`; verilen
   * dosya bu işletmenin `delivery_photo` amaçlı `ready` dosyası değilse `DELIVERY_PHOTO_INVALID`
   * (başka işletmenin dosyası RLS ile görünmez). Veritabanı bekçisi aynı kuralı ikinci kez denetler.
   */
  private async photoTx(
    tx: Tx,
    tenant: TenantContext,
    photoFileId: string | undefined,
  ): Promise<string | null> {
    if (photoFileId === undefined) {
      const profile = await this.sellerSetup.findSellerProfileTx(tx, tenant.businessId);
      if (profile?.requireDeliveryPhoto === true) throw new DomainError('DELIVERY_PHOTO_REQUIRED');
      return null;
    }
    return photoFileId;
  }

  /** Verilen dosya bu işletmenin `delivery_photo` amaçlı `ready` dosyası mı (işlemden önce). */
  private async assertPhotoFile(tenant: TenantContext, photoFileId: string): Promise<void> {
    try {
      await this.files.readyFile(tenant, photoFileId, 'delivery_photo');
    } catch (error) {
      if (error instanceof DomainError && ['NOT_FOUND', 'FILE_INVALID'].includes(error.code)) {
        throw new DomainError('DELIVERY_PHOTO_INVALID');
      }
      throw error;
    }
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
    await this.notifyCourierTx(tx, 'delivery.assigned', order, deliveryId, courierUserId);
  }

  /** Kargocuya teslimat bildirimi (atama / başkasına verildi); yükte yalnız kimlik. */
  private async notifyCourierTx(
    tx: Tx,
    type: 'delivery.assigned' | 'delivery.unassigned',
    order: DecisionOrderRow,
    deliveryId: string,
    courierUserId: string,
  ): Promise<void> {
    await this.outbox.write(tx, {
      type,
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
    const orderIds = rows.map((row) => row.orderId);
    const infos = await this.orderViews.deliveryOrdersTx(tx, tenant.businessId, orderIds);
    // Özet (kargocu adı, F5.2a teslim/deneme alanları, V7 toptancı alanları) sipariş görünümüyle ortak.
    const summaries = await this.orderViews.deliverySummariesTx(tx, tenant.businessId, orderIds);
    return rows.flatMap((row) => {
      const info = infos.get(row.orderId);
      const summary = summaries.get(row.orderId);
      if (info === undefined || summary === undefined) return [];
      return [
        {
          ...summary,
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

function courierView(
  row: DeliveryRow,
  info: DeliveryOrderInfo,
  requireDeliveryPhoto: boolean,
): CourierDeliveryView {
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
    requireDeliveryPhoto,
  };
}
