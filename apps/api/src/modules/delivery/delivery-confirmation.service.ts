// Teslim onayı, itiraz ve otomatik onay (F5.3a; US-048 AC1–AC3, US-050 AC1; SF-06; state-machines
// §3–§5; R61–R63, R68, R71; kullanıcı kararları S9 = A, K1 = A; Mimar E1–E6 ve ONAYLA şartları).
// İki yol tek kod: perakendecinin onayı ve otomatik onay **siparişin alıcı bağlamında** aynı
// `confirmTx`'ten geçer (otomatik onayda kullanıcı boş, aktör `system`). Kilit sırası sipariş →
// teslimat (F5.1a); sonra teslimat → sipariş + geçmiş → cari borç (aynı işlemde) → bildirim.
// Bağlantı iptali akışı kesmez (R68): bağlantı durumuna bakılmaz. Arşivli perakendeci uçları
// erişim bekçisinde kapalıdır (403); otomatik onay yine çalışır.
// 🔒 İtiraz açıklaması log / audit / outbox'a girmez (yalnız `disputes` tablosunda).
// API ve worker ortak: yalnız depo, sipariş yazıcısı, cari, outbox, audit, saat ve kimlik üreticisi.
import { Inject, Injectable } from '@nestjs/common';
import type { OrderDispute } from '@b2b/shared';
import { AuditService } from '../../core/audit';
import type { AuditRequestContext } from '../../core/audit';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import { LedgerService } from '../ledger';
import { type ConfirmOrderRow, OrderConfirmationWriter, OrderStateMachine } from '../orders';
import { DeliveryStateMachine } from './delivery.state-machine';
import {
  DeliveryRepository,
  type DeliveryRow,
  type DueAutoConfirmRow,
} from './delivery.repository';

interface Locked {
  readonly order: ConfirmOrderRow;
  readonly delivery: DeliveryRow;
}

@Injectable()
export class DeliveryConfirmationService {
  constructor(
    @Inject(DeliveryRepository) private readonly repository: DeliveryRepository,
    @Inject(OrderConfirmationWriter) private readonly orders: OrderConfirmationWriter,
    @Inject(LedgerService) private readonly ledger: Pick<LedgerService, 'postOrderDeliveredTx'>,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * `POST /orders/{id}/confirm-delivery` (US-048 AC1). `orders.confirm_delivery` (`all` / `branch`;
   * kapsam dışı ve başkasının siparişi `404`). Onay bekleyen sipariş değilse `409`.
   */
  async confirm(
    tenant: TenantContext,
    orderId: string,
    context: AuditRequestContext,
  ): Promise<void> {
    const now = this.clock.now();
    await withTenantTx(tenant, async (tx) => {
      const locked = await this.lockTx(tx, tenant.businessId, orderId, (order) =>
        confirmScopeCovers(tenant, order),
      );
      await this.confirmTx(tx, locked, { userId: tenant.userId, now });
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'delivery.confirmed',
        targetType: 'delivery',
        targetId: locked.delivery.id,
        after: { orderId, auto: false },
        context,
      });
    });
  }

  /**
   * `POST /orders/{id}/dispute` (US-048 AC2; V11). Aynı izin ve kapsam. Süre dolduysa (`auto_confirm_at`
   * geçmiş) ya da sipariş onay beklemiyorsa `409` (SF-06). Fotoğraf çağıranca önceden doğrulanır.
   * Sıra: teslimat `disputed` → sipariş `disputed` + geçmiş → `disputes(open)` → bildirim.
   */
  async dispute(
    tenant: TenantContext,
    orderId: string,
    body: OrderDispute,
    context: AuditRequestContext,
  ): Promise<void> {
    const now = this.clock.now();
    await withTenantTx(tenant, async (tx) => {
      const { order, delivery } = await this.lockTx(tx, tenant.businessId, orderId, (row) =>
        confirmScopeCovers(tenant, row),
      );
      DeliveryStateMachine.assertTransition(delivery.status, 'disputed', 'buyer');
      OrderStateMachine.assertTransition(order.status, 'disputed', 'buyer');
      if (delivery.autoConfirmAt === null || delivery.autoConfirmAt.getTime() <= now.getTime()) {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }
      await this.repository.settleTx(tx, delivery.id, 'disputed', now);
      await this.orders.markDisputedTx(tx, order, { userId: tenant.userId, now });
      const disputeId = this.ids.next();
      await this.repository.insertDisputeTx(tx, {
        id: disputeId,
        deliveryId: delivery.id,
        orderId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        type: body.type,
        description: body.description,
        fileId: body.fileId ?? null,
        openedBy: tenant.userId,
        now,
      });
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'delivery.disputed',
        targetType: 'delivery',
        targetId: delivery.id,
        // 🔒 Açıklama audit'e girmez (F5.3a-AC12).
        after: { orderId, disputeId, type: body.type, hasPhoto: body.fileId !== undefined },
        context,
      });
      for (const userId of await this.repository.failedRecipientsTx(tx, delivery.id)) {
        await this.outbox.write(tx, {
          type: 'order.disputed',
          aggregateType: 'order',
          aggregateId: orderId,
          businessIds: [order.sellerId, order.buyerId],
          payload: {
            orderId,
            sellerId: order.sellerId,
            buyerId: order.buyerId,
            userId,
            disputeType: body.type,
          },
        });
      }
    });
  }

  /**
   * Otomatik onay (US-048 AC3; R62): siparişin alıcı bağlamında, kullanıcısız. Kilitten sonra durum ve
   * süre yeniden denetlenir; yarışı kaybeden (perakendeci az önce onayladı / itiraz etti, ya da başka
   * kopya işledi) sessizce atlanır ve `false` döner. Veritabanı bekçisi süreyi kendi saatiyle denetler.
   */
  async autoConfirm(row: DueAutoConfirmRow, now: Date): Promise<boolean> {
    return await withTenantTx({ businessId: row.buyerId, userId: null }, async (tx) => {
      const locked = await this.lockTx(tx, row.buyerId, row.orderId, () => true).catch(
        (error: unknown) => {
          // Sipariş kaybolduysa ya da teslimatsızsa iş için "işlenecek bir şey yok".
          if (error instanceof DomainError) return undefined;
          throw error;
        },
      );
      if (
        locked?.order.status !== 'delivered_pending_confirmation' ||
        locked.delivery.status !== 'delivered_pending' ||
        locked.delivery.autoConfirmAt === null ||
        locked.delivery.autoConfirmAt.getTime() >= now.getTime()
      ) {
        return false;
      }
      await this.confirmTx(tx, locked, { userId: null, now });
      await this.audit.record(tx, {
        actor: { type: 'system', userId: null },
        businessId: row.buyerId,
        action: 'delivery.confirmed',
        targetType: 'delivery',
        targetId: locked.delivery.id,
        after: { orderId: row.orderId, auto: true },
      });
      return true;
    });
  }

  /**
   * Kilit sırası sipariş → teslimat. Başkasının ya da kapsam dışı sipariş `404`; teslimatı olmayan
   * sipariş onaylanamaz (`409`, durum makinesiyle aynı).
   */
  private async lockTx(
    tx: Tx,
    buyerId: string,
    orderId: string,
    covers: (order: ConfirmOrderRow) => boolean,
  ): Promise<Locked> {
    const order = await this.orders.lockTx(tx, buyerId, orderId);
    if (order === undefined || !covers(order)) throw new DomainError('NOT_FOUND');
    const delivery = await this.repository.lockByOrderForBuyerTx(tx, buyerId, orderId);
    if (delivery === undefined) throw new DomainError('INVALID_STATE_TRANSITION');
    return { order, delivery };
  }

  /**
   * Ortak onay yolu (V10, S9 = A, R63): teslimat `confirmed` → sipariş `delivered` (+ geçmiş) → cari
   * borç (tutar `orders.total`, vade bildirilen teslim günü + sipariş vadesi; toplamı 0 ise yok) →
   * `order.delivered` (toptancının `orders.approve` yetkilileri + atayan).
   */
  private async confirmTx(
    tx: Tx,
    { order, delivery }: Locked,
    input: { readonly userId: string | null; readonly now: Date },
  ): Promise<void> {
    const actor = input.userId === null ? 'system' : 'buyer';
    DeliveryStateMachine.assertTransition(delivery.status, 'confirmed', actor);
    OrderStateMachine.assertTransition(order.status, 'delivered', actor);
    if (delivery.deliveredAt === null) throw new DomainError('INVALID_STATE_TRANSITION');
    await this.repository.settleTx(tx, delivery.id, 'confirmed', input.now);
    await this.orders.markDeliveredTx(tx, order, input);
    await this.ledger.postOrderDeliveredTx(tx, {
      orderId: order.id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      currency: order.currencyCode,
      total: order.total,
      deliveredAt: delivery.deliveredAt,
      paymentTermDays: order.paymentTermDays,
      createdBy: input.userId,
      viewerBusinessId: order.buyerId,
    });
    for (const userId of await this.repository.failedRecipientsTx(tx, delivery.id)) {
      await this.outbox.write(tx, {
        type: 'order.delivered',
        aggregateType: 'order',
        aggregateId: order.id,
        businessIds: [order.sellerId, order.buyerId],
        payload: {
          orderId: order.id,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          userId,
          by: actor,
        },
      });
    }
  }
}

/** `orders.confirm_delivery`: `all` her şube; `branch` yalnız üyenin şubesinin siparişi (c4 §5). */
function confirmScopeCovers(tenant: TenantContext, order: ConfirmOrderRow): boolean {
  const scope = tenant.permissions.get('orders.confirm_delivery');
  if (scope === 'all') return true;
  return scope === 'branch' && tenant.branchId !== null && tenant.branchId === order.branchId;
}
