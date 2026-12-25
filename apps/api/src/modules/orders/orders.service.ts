// Sipariş oluşumu (F4.3a; US-042 AC1–AC2, AC5; SF-04; R43, R46). Çağıranın (`CartService.submit`)
// tek işlemi içinde çalışır: hata olursa hiçbir sipariş kalmaz ve sepet değişmez. Satır ve tutarlar
// taslaktan aynen yazılır (hesap `cart` modülünde, istemciden değil); durum `OrderStateMachine`
// başlangıcı; her sipariş bir `order_status_history` satırı ve satıcıdaki her alıcı için bir
// `order.submitted` olayı yazar (US-054 "Yeni sipariş"; yükte yalnız kimlik, R53).
//
// F4.4a (US-043, US-039 AC2–AC5, SF-05; R44, R46–R49, R55): toptancı onayı (tam / kısmi), red,
// hazırlık. Sipariş `FOR UPDATE` kilitlenir; geçiş `OrderStateMachine`; miktarlı modda varsayılan
// depodan rezervasyon (S3 = A) `StockService` ile, aynı işlemde. Toptancı yalnız azaltır; fiyat,
// kademe ve indirim yüzdesi değişmez (T1). K1 = A (kullanıcı 2026-12-08): en az sipariş miktarı /
// tutarı onayda denetlenmez; yalnız kat ve "artırma yok".
import { Inject, Injectable } from '@nestjs/common';
import {
  OPEN_ORDER_STATUSES,
  type OrderApprove,
  type OrderCancel,
  type OrderDecisionView,
  type OrderReject,
  type StockInsufficientLine,
} from '@b2b/shared';
import Decimal from 'decimal.js';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import { PlanService } from '../billing';
import { SellerSetupRepository } from '../businesses';
import { StockService } from '../inventory';
import {
  ORDER_DELIVERY_CANCEL_PORT,
  type OrderDeliveryCancelPort,
} from './order-delivery-cancel.port';
import { OrderStateMachine } from './order.state-machine';
import type { CreatedOrder, OrderCreationContext, OrderDraft } from './order-draft';
import { orderSide } from './order-scope';
import { orderTotals } from './order-totals';
import {
  type ApprovalItemRow,
  type CancelOrderRow,
  type DecisionOrderRow,
  type ItemChangeWrite,
  OrdersRepository,
} from './orders.repository';

export interface CreateFromCartResult {
  readonly created: readonly CreatedOrder[];
  /** Gönderim anında aktif bağlantısı olmayan satıcılar (US-042 AC3). */
  readonly inactiveSellerIds: readonly string[];
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(OrdersRepository) private readonly repository: OrdersRepository,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(SellerSetupRepository) private readonly sellerSetup: SellerSetupRepository,
    @Inject(PlanService) private readonly plans: PlanService,
    @Inject(ORDER_DELIVERY_CANCEL_PORT) private readonly deliveries: OrderDeliveryCancelPort,
  ) {}

  async createFromCartTx(
    tx: Tx,
    ctx: OrderCreationContext,
    drafts: readonly OrderDraft[],
  ): Promise<CreateFromCartResult> {
    const links = await this.repository.activeConnectionsTx(
      tx,
      ctx.buyerId,
      drafts.map((draft) => draft.sellerId),
    );
    const created: CreatedOrder[] = [];
    const inactiveSellerIds: string[] = [];
    for (const draft of drafts) {
      const link = links.get(draft.sellerId);
      if (link === undefined) {
        inactiveSellerIds.push(draft.sellerId);
        continue;
      }
      const id = this.ids.next();
      const number = await this.repository.nextNumberTx(tx, draft.sellerId, ctx.now);
      await this.repository.insertOrderTx(tx, {
        id,
        number,
        draft,
        buyerId: ctx.buyerId,
        branchId: ctx.branchId,
        connectionId: link.id,
        cartId: ctx.cartId,
        languageCode: ctx.languageCode,
        paymentTermDays: link.paymentTermDays,
        deliverySnapshot: ctx.deliverySnapshot,
        submittedByUserId: ctx.submittedByUserId,
        branchApprovedByUserId: ctx.branchApprovedByUserId,
        now: ctx.now,
      });
      await this.repository.insertItemsTx(tx, {
        orderId: id,
        sellerId: draft.sellerId,
        buyerId: ctx.buyerId,
        items: draft.items.map((item) => ({ ...item, id: this.ids.next() })),
        now: ctx.now,
      });
      await this.repository.insertHistoryTx(tx, {
        id: this.ids.next(),
        orderId: id,
        sellerId: draft.sellerId,
        buyerId: ctx.buyerId,
        from: null,
        to: OrderStateMachine.initial,
        actorUserId: ctx.userId,
        now: ctx.now,
      });
      for (const userId of await this.repository.submittedRecipientsTx(tx, id)) {
        await this.outbox.write(tx, {
          type: 'order.submitted',
          aggregateType: 'order',
          aggregateId: id,
          businessIds: [draft.sellerId, ctx.buyerId],
          payload: { orderId: id, sellerId: draft.sellerId, buyerId: ctx.buyerId, userId },
        });
      }
      created.push({
        id,
        number,
        sellerId: draft.sellerId,
        total: draft.total,
        currencyCode: draft.currencyCode,
      });
    }
    return { created, inactiveSellerIds };
  }

  /** S4 = A: satıcı başına açık siparişlerin toplamı (kredi limiti uyarısı). */
  async openTotalsTx(
    tx: Tx,
    buyerId: string,
    sellerIds: readonly string[],
  ): Promise<Map<string, string>> {
    return await this.repository.openTotalsTx(tx, buyerId, sellerIds, OPEN_ORDER_STATUSES);
  }

  /**
   * `POST /orders/{id}/approve` (US-043 AC1, AC2, AC4; US-039 AC2, AC5; SF-05). İzin
   * `orders.approve`; `Idempotency-Key` controller'da zorunlu. Sıra: salt-okunur → sipariş kilidi
   * → geçiş → satır doğrulama → rezervasyon (miktarlı mod) → satırlar → değişiklikler → toplamlar
   * → sipariş → geçmiş → bildirim. Hata hiçbir şey bırakmaz (tek işlem).
   */
  async approve(
    tenant: TenantContext,
    orderId: string,
    body: OrderApprove,
  ): Promise<OrderDecisionView> {
    const now = this.clock.now();
    const sellerId = tenant.businessId;
    return await withTenantTx(tenant, async (tx) => {
      // US-055 AC4: salt-okunur abonelik yeni sipariş onaylayamaz (red ve hazırlık sürer, T3).
      if (await this.plans.isReadOnlyTx(tx, sellerId)) {
        throw new DomainError('SUBSCRIPTION_READ_ONLY');
      }
      const order = await this.lockedOrderTx(tx, sellerId, orderId);
      OrderStateMachine.assertTransition(order.status, 'approved', 'seller');

      const items = await this.repository.approvalItemsTx(tx, sellerId, orderId);
      const decided = decideLines(items, body);
      const profile = await this.sellerSetup.findSellerProfileTx(tx, sellerId);
      // Müfettiş #113 M1: depo açmamış toptancı miktarsız modda depo boş onaylar; miktarlı
      // modda rezervasyon için varsayılan depo şart.
      const warehouseId = profile?.defaultWarehouseId ?? null;
      const quantityMode = profile?.stockMode === 'quantity';
      if (quantityMode && warehouseId === null) {
        throw new DomainError('INVALID_STATE_TRANSITION', { reason: 'no_default_warehouse' });
      }

      // S3 = A: varsayılan depo; S6 = A: miktarlı mod değilse rezervasyon yok.
      if (quantityMode && warehouseId !== null) {
        const outcome = await this.stock.reserveTx(tx, {
          sellerId,
          orderId,
          warehouseId,
          lines: decided.map((line) => ({
            variantId: line.item.variantId,
            baseQty: new Decimal(line.qtyApproved).times(line.item.baseQtyPerUnit).toFixed(),
          })),
          userId: tenant.userId,
          now,
        });
        if (outcome.kind === 'insufficient') {
          const available = new Map(outcome.lines.map((line) => [line.variantId, line.available]));
          const lines: StockInsufficientLine[] = decided
            .filter((line) => available.has(line.item.variantId))
            .map((line) => ({
              itemId: line.item.id,
              availableQty: new Decimal(available.get(line.item.variantId) ?? '0')
                .dividedBy(line.item.baseQtyPerUnit)
                .toDecimalPlaces(3, Decimal.ROUND_DOWN)
                .toFixed(),
            }));
          throw new DomainError('STOCK_INSUFFICIENT', { lines });
        }
      }

      // Satırlar önce (guard: sipariş hâlâ `submitted`), sonra değişiklikler (yeni = yazılan).
      await this.repository.writeApprovedItemsTx(
        tx,
        sellerId,
        orderId,
        decided.map((line) => ({
          id: line.item.id,
          qtyApproved: line.qtyApproved,
          lotNo: line.lotNo,
          expiryDate: line.expiryDate,
        })),
      );
      const changes: ItemChangeWrite[] = decided
        .filter((line) => line.changed)
        .map((line) => ({
          id: this.ids.next(),
          orderItemId: line.item.id,
          oldQty: line.item.qtyOrdered,
          newQty: line.qtyApproved,
          reason: line.reason,
        }));
      await this.repository.insertChangesTx(tx, {
        orderId,
        sellerId,
        buyerId: order.buyerId,
        userId: tenant.userId,
        changes,
        now,
      });

      const totals = orderTotals(
        decided.map((line) => ({
          unitPrice: line.item.unitPrice,
          baseUnitPrice: line.item.baseUnitPrice,
          qty: line.qtyApproved,
          vatIncluded: line.item.vatIncluded,
          vatRate: line.item.vatRate,
        })),
      );
      await this.repository.updateDecisionTx(tx, orderId, {
        status: 'approved',
        approvedAt: now,
        sellerDecidedByUserId: tenant.userId,
        fulfillmentWarehouseId: warehouseId,
        ...totals,
        now,
      });
      await this.transitionTx(tx, order, 'approved', tenant.userId, now);
      const outcome = changes.length === 0 ? 'full' : 'partial';
      await this.notifyDecisionTx(tx, order, 'order.approved', { outcome });
      // F4.7 V16: belge sipariş dilinde önceden üretilir (worker, satıcı bağlamı, onaylayan adına).
      await this.outbox.write(tx, {
        type: 'order.document_prerender',
        aggregateType: 'order',
        aggregateId: order.id,
        businessIds: [order.sellerId],
        payload: { orderId: order.id, userId: tenant.userId },
      });
      return {
        id: order.id,
        number: order.number,
        status: 'approved',
        currency: order.currencyCode,
        ...totals,
        changedItemIds: changes.map((change) => change.orderItemId),
      };
    });
  }

  /** `POST /orders/{id}/reject` (US-043 AC3; V9). İzin `orders.approve`; gerekçe zorunlu. */
  async reject(
    tenant: TenantContext,
    orderId: string,
    body: OrderReject,
  ): Promise<OrderDecisionView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const order = await this.lockedOrderTx(tx, tenant.businessId, orderId);
      OrderStateMachine.assertTransition(order.status, 'rejected', 'seller');
      await this.repository.updateDecisionTx(tx, orderId, {
        status: 'rejected',
        sellerDecidedByUserId: tenant.userId,
        rejectReason: body.reason,
        now,
      });
      await this.transitionTx(tx, order, 'rejected', tenant.userId, now);
      await this.notifyDecisionTx(tx, order, 'order.rejected', {});
      return decisionView(order, 'rejected');
    });
  }

  /**
   * `POST /orders/{id}/prepare` (US-043 AC5). İzin `orders.prepare`; `warehouse` kapsamlı üye
   * yalnız karşılama deposu kendi deposu olan siparişi görür (değilse 404, R36 ile aynı dil).
   */
  async prepare(tenant: TenantContext, orderId: string): Promise<OrderDecisionView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const order = await this.lockedOrderTx(tx, tenant.businessId, orderId);
      if (
        tenant.permissions.get('orders.prepare') === 'warehouse' &&
        (tenant.warehouseId === null || order.fulfillmentWarehouseId !== tenant.warehouseId)
      ) {
        throw new DomainError('NOT_FOUND');
      }
      OrderStateMachine.assertTransition(order.status, 'preparing', 'seller');
      await this.repository.updateDecisionTx(tx, orderId, { status: 'preparing', now });
      await this.transitionTx(tx, order, 'preparing', tenant.userId, now);
      return decisionView(order, 'preparing');
    });
  }

  /**
   * `POST /orders/{id}/cancel` (F4.5; state-machines §3; R44, R48). Taraf üyeliğin yeteneğinden:
   * perakendeci `orders.cancel_own` ile `submitted` siparişi (`branch` kapsamı yalnız kendi şubesi;
   * T2), toptancı `orders.cancel` ile `approved` / `preparing` siparişi iptal eder; başka durum
   * `409 INVALID_STATE_TRANSITION`. Toptancı iptalinde miktarlı rezervasyon siparişin kendi
   * hareketlerinden geri bırakılır (S3/S6: depo tahmin edilmez; mod sonradan değişmiş olsa da).
   * Gerekçe durum geçmişinin notu (T1, iki tarafa görünür). Bildirim K1 = A (karşı taraf).
   * Salt-okunur abonelik iptali engellemez (red ve hazırlık gibi).
   */
  async cancel(
    tenant: TenantContext,
    orderId: string,
    body: OrderCancel,
  ): Promise<OrderDecisionView> {
    const now = this.clock.now();
    const side = orderSide(tenant);
    return await withTenantTx(tenant, async (tx) => {
      const order = await this.repository.lockPartyOrderTx(tx, side, tenant.businessId, orderId);
      if (order === undefined || !cancelScopeCovers(tenant, side, order)) {
        throw new DomainError('NOT_FOUND');
      }
      OrderStateMachine.assertTransition(order.status, 'cancelled', side);
      // F5.2a (S2 = B, ADR-0025): kargocu atanmış / yoldaki siparişin teslimatı aynı işlemde iptal.
      const delivery =
        side === 'seller' && (order.status === 'ready_to_ship' || order.status === 'shipped')
          ? await this.deliveries.lockForCancelTx(tx, { sellerId: order.sellerId, orderId })
          : undefined;
      // S2 = B: kendi kargocuda yoldaki sipariş yalnız "teslim edilemedi" kaydından sonra; F5.5 K2 = A:
      // dış kargoda kayıt aranmaz (gerekçe yine zorunlu, stok `return`).
      if (
        order.status === 'shipped' &&
        (delivery === undefined ||
          (delivery.provider === 'own_courier' && delivery.attemptCount === 0))
      ) {
        throw new DomainError('ORDER_CANCEL_NOT_ALLOWED');
      }
      if (side === 'seller') {
        // Güncellemeden önce: hareket bekçisi `release`'i yalnız approved/preparing/ready_to_ship,
        // `return`'ü yalnız teslim edilemeyen `shipped` siparişte kabul eder (E5).
        const input = { sellerId: order.sellerId, orderId, userId: tenant.userId, now };
        if (order.status === 'shipped') {
          await this.stock.returnTx(tx, input);
        } else {
          await this.stock.releaseTx(tx, input);
        }
      }
      if (delivery !== undefined) {
        await this.deliveries.cancelTx(tx, {
          sellerId: order.sellerId,
          deliveryId: delivery.deliveryId,
          now,
        });
      }
      await this.repository.cancelTx(tx, orderId, now);
      await this.repository.insertHistoryTx(tx, {
        id: this.ids.next(),
        orderId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        from: order.status,
        to: 'cancelled',
        actorUserId: tenant.userId,
        note: body.reason,
        now,
      });
      for (const userId of await this.repository.cancelRecipientsTx(tx, orderId)) {
        await this.outbox.write(tx, {
          type: 'order.cancelled',
          aggregateType: 'order',
          aggregateId: orderId,
          businessIds: [order.sellerId, order.buyerId],
          payload: {
            orderId,
            sellerId: order.sellerId,
            buyerId: order.buyerId,
            userId,
            by: side,
          },
        });
      }
      // F5.2a: kargocuya ayrı bildirim (konu teslimat; gerekçe bildirime girmez).
      if (delivery?.courierUserId != null) {
        await this.outbox.write(tx, {
          type: 'delivery.cancelled',
          aggregateType: 'delivery',
          aggregateId: delivery.deliveryId,
          businessIds: [order.sellerId],
          payload: {
            deliveryId: delivery.deliveryId,
            orderId,
            sellerId: order.sellerId,
            userId: delivery.courierUserId,
          },
        });
      }
      return decisionView(order, 'cancelled');
    });
  }

  /**
   * F5.1a (`delivery` modülü çağırır; c4 `delivery → orders`): satıcının siparişi `FOR UPDATE`.
   * Kilit sırası sipariş → teslimat (atama ve yola çıkış aynı sırayla; kilitlenme yok).
   */
  async lockForDeliveryTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<DecisionOrderRow | undefined> {
    return await this.repository.lockSellerOrderTx(tx, sellerId, orderId);
  }

  /**
   * F5.1a `preparing → ready_to_ship` (kargocu atandı; state-machines §3). Çağıran teslimat satırını
   * önce yazar (`orders_guard` atanmış teslimat arar). Geçmiş atayan kullanıcı adına.
   */
  async markReadyToShipTx(
    tx: Tx,
    order: DecisionOrderRow,
    userId: string,
    now: Date,
  ): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'ready_to_ship', 'seller');
    await this.repository.updateDecisionTx(tx, order.id, { status: 'ready_to_ship', now });
    await this.transitionTx(tx, order, 'ready_to_ship', userId, now);
  }

  /**
   * F5.1a "Yola çıktım" adım 1 (R58; US-039 AC3): sipariş hâlâ `ready_to_ship` iken stok `ship`
   * (bekçi sipariş durumuna bakar; F4.5 `release` ile aynı sıra). Kaynak siparişin kendi
   * rezervasyonu; miktarsız modda / rezervasyonsuz siparişte hareket yok (S6). Geçiş önce denetlenir.
   */
  async shipStockTx(tx: Tx, order: DecisionOrderRow, userId: string, now: Date): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'shipped', 'seller');
    await this.stock.shipTx(tx, { sellerId: order.sellerId, orderId: order.id, userId, now });
  }

  /**
   * F5.1a "Yola çıktım" adım 2: `ready_to_ship → shipped` + `shipped_at`, geçmiş (kargocu adına),
   * `order.shipped` olayı (V13: gönderen + şube onaylayıcıları, kapsam dahil). Çağıran teslimatı
   * önce `in_transit` yapar (`orders_guard` kargocuyu oradan denetler).
   */
  async markShippedTx(tx: Tx, order: DecisionOrderRow, userId: string, now: Date): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'shipped', 'seller');
    await this.repository.markShippedTx(tx, order.id, now);
    await this.transitionTx(tx, order, 'shipped', userId, now);
    for (const recipient of await this.repository.decisionRecipientsTx(tx, order.id)) {
      await this.outbox.write(tx, {
        type: 'order.shipped',
        aggregateType: 'order',
        aggregateId: order.id,
        businessIds: [order.sellerId, order.buyerId],
        payload: {
          orderId: order.id,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          userId: recipient,
        },
      });
    }
  }

  /**
   * F5.2a "Teslim ettim" (US-047 AC1; E6): `shipped → delivered_pending_confirmation`, geçmiş
   * (kargocu adına), `order.delivered_pending` olayı (şubenin `cart.approve` onaylayıcıları, kapsam
   * dahil). Çağıran kanıtı ve teslimatı önce yazar (`orders_guard` teslimatı oradan denetler).
   */
  async markDeliveredPendingTx(
    tx: Tx,
    order: DecisionOrderRow,
    input: { readonly userId: string; readonly now: Date; readonly autoConfirmHours: number },
  ): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'delivered_pending_confirmation', 'seller');
    await this.repository.updateStatusTx(tx, order.id, 'delivered_pending_confirmation', input.now);
    await this.transitionTx(tx, order, 'delivered_pending_confirmation', input.userId, input.now);
    for (const recipient of await this.repository.confirmRecipientsTx(tx, order.id)) {
      await this.outbox.write(tx, {
        type: 'order.delivered_pending',
        aggregateType: 'order',
        aggregateId: order.id,
        businessIds: [order.sellerId, order.buyerId],
        payload: {
          orderId: order.id,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          userId: recipient,
          hours: input.autoConfirmHours,
        },
      });
    }
  }

  private async lockedOrderTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<DecisionOrderRow> {
    const order = await this.repository.lockSellerOrderTx(tx, sellerId, orderId);
    if (order === undefined) throw new DomainError('NOT_FOUND');
    return order;
  }

  private async transitionTx(
    tx: Tx,
    order: DecisionOrderRow,
    to:
      | 'approved'
      | 'rejected'
      | 'preparing'
      | 'ready_to_ship'
      | 'shipped'
      | 'delivered_pending_confirmation',
    userId: string,
    now: Date,
  ): Promise<void> {
    await this.repository.insertHistoryTx(tx, {
      id: this.ids.next(),
      orderId: order.id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      from: order.status,
      to,
      actorUserId: userId,
      now,
    });
  }

  /** US-054: gönderen + şube onaylayıcılarının her biri için bir olay (yükte yalnız kimlik/kod). */
  private async notifyDecisionTx(
    tx: Tx,
    order: DecisionOrderRow,
    type: 'order.approved' | 'order.rejected',
    extra: Readonly<Record<string, string>>,
  ): Promise<void> {
    for (const userId of await this.repository.decisionRecipientsTx(tx, order.id)) {
      await this.outbox.write(tx, {
        type,
        aggregateType: 'order',
        aggregateId: order.id,
        businessIds: [order.sellerId, order.buyerId],
        payload: {
          orderId: order.id,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          userId,
          ...extra,
        },
      });
    }
  }
}

interface DecidedLine {
  readonly item: ApprovalItemRow;
  readonly qtyApproved: string;
  readonly changed: boolean;
  readonly reason: string | null;
  readonly lotNo: string | null;
  readonly expiryDate: string | null;
}

/**
 * US-043 AC2, AC4: istekteki satırlar siparişin satırlarına eşlenir. Bilinmeyen satır (yeni satır
 * ekleme girişimi) `422 VALIDATION_FAILED`; artırma `422 ORDER_QTY_INCREASE_NOT_ALLOWED`; değişen
 * ve 0 olmayan miktar sipariş katına uymuyorsa `422 QTY_NOT_MULTIPLE`; hepsi 0 ise
 * `422 ORDER_EMPTY_USE_REJECT`. K1 = A: en az miktar / tutar denetlenmez.
 */
export function decideLines(items: readonly ApprovalItemRow[], body: OrderApprove): DecidedLine[] {
  const requested = new Map((body.lines ?? []).map((line) => [line.itemId, line]));
  const known = new Set(items.map((item) => item.id));
  for (const itemId of requested.keys()) {
    if (!known.has(itemId)) {
      throw new DomainError('VALIDATION_FAILED', { lines: ['unknown_item'], itemId });
    }
  }
  const decided = items.map((item): DecidedLine => {
    const line = requested.get(item.id);
    const ordered = new Decimal(item.qtyOrdered);
    const approved = line === undefined ? ordered : new Decimal(line.qtyApproved);
    if (approved.greaterThan(ordered)) {
      throw new DomainError('ORDER_QTY_INCREASE_NOT_ALLOWED', { itemId: item.id });
    }
    const changed = !approved.equals(ordered);
    if (changed && !approved.isZero() && !approved.mod(item.orderMultiple).isZero()) {
      throw new DomainError('QTY_NOT_MULTIPLE', {
        itemId: item.id,
        orderMultiple: new Decimal(item.orderMultiple).toFixed(),
      });
    }
    return {
      item,
      qtyApproved: approved.toFixed(),
      changed,
      reason: changed ? (line?.reason ?? null) : null,
      lotNo: line?.lotNo ?? null,
      expiryDate: line?.expiryDate ?? null,
    };
  });
  if (decided.every((line) => new Decimal(line.qtyApproved).isZero())) {
    throw new DomainError('ORDER_EMPTY_USE_REJECT');
  }
  return decided;
}

/**
 * F4.5 kapsam (T2): toptancıda `orders.cancel` yalnız `all`; perakendecide `orders.cancel_own`
 * `all` her şube, `branch` yalnız üyenin şubesi (şubesi boşsa hiçbiri). Kapsam dışı `404`.
 */
function cancelScopeCovers(
  tenant: TenantContext,
  side: 'seller' | 'buyer',
  order: CancelOrderRow,
): boolean {
  if (side === 'seller') return tenant.permissions.get('orders.cancel') === 'all';
  const scope = tenant.permissions.get('orders.cancel_own');
  if (scope === 'all') return true;
  return scope === 'branch' && tenant.branchId !== null && tenant.branchId === order.branchId;
}

function decisionView(
  order: DecisionOrderRow,
  status: 'rejected' | 'preparing' | 'cancelled',
): OrderDecisionView {
  return {
    id: order.id,
    number: order.number,
    status,
    currency: order.currencyCode,
    subtotal: order.subtotal,
    discountTotal: order.discountTotal,
    vatTotal: order.vatTotal,
    total: order.total,
    changedItemIds: [],
  };
}
