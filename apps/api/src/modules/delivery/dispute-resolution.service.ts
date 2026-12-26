// İtiraz çözümü (F5.4; US-048 AC4; state-machines §3–§5; R59, R63; V11; S4 = A; K1 = A; Mimar E1–E7).
// Tek işlem, satıcı bağlamı. Kilit sırası sipariş → teslimat → itiraz (F5.1a yönü). Kabulde satırların
// teslim edilen miktarları + değişiklik kaydı + yeni toplamlar; sonra itiraz `accepted|rejected` →
// teslimat `resolved` → sipariş `delivered` (+ geçmiş) → F5.3a'nın aynı borç yolu (tutar `orders.total`,
// vade S9, toplam 0 → borçsuz E6) → perakendeciye bildirim (DEFINER) → audit. Stok hareketi yok (S4 = A).
// 🔒 Çözüm notu ve itiraz açıklaması log / audit / outbox'a girmez.
import { Inject, Injectable } from '@nestjs/common';
import type { OrderResolveDispute } from '@b2b/shared';
import { AuditService } from '../../core/audit';
import type { AuditRequestContext } from '../../core/audit';
import { Clock } from '../../core/clock';
import { withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import type { TenantContext } from '../../core/tenant-context';
import { LedgerService } from '../ledger';
import { OrderConfirmationWriter, OrderStateMachine } from '../orders';
import { DeliveryStateMachine } from './delivery.state-machine';
import { DeliveryRepository } from './delivery.repository';

@Injectable()
export class DisputeResolutionService {
  constructor(
    @Inject(DeliveryRepository) private readonly repository: DeliveryRepository,
    @Inject(OrderConfirmationWriter) private readonly orders: OrderConfirmationWriter,
    @Inject(LedgerService) private readonly ledger: Pick<LedgerService, 'postOrderDeliveredTx'>,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * `POST /orders/{id}/resolve-dispute` (US-048 AC4). `orders.resolve_dispute` (`all`). Başkasının
   * siparişi `404`; itirazlı değil / açık itiraz yok / ikinci çözüm `409`; geçersiz satır `422`.
   */
  async resolve(
    tenant: TenantContext,
    orderId: string,
    body: OrderResolveDispute,
    context: AuditRequestContext,
  ): Promise<void> {
    const now = this.clock.now();
    const userId = tenant.userId;
    await withTenantTx(tenant, async (tx) => {
      const order = await this.orders.lockSellerTx(tx, tenant.businessId, orderId);
      if (order === undefined) throw new DomainError('NOT_FOUND');
      const delivery = await this.repository.lockByOrderTx(tx, tenant.businessId, orderId);
      if (delivery === undefined) throw new DomainError('INVALID_STATE_TRANSITION');
      DeliveryStateMachine.assertTransition(delivery.status, 'resolved', 'seller');
      OrderStateMachine.assertTransition(order.status, 'delivered', 'seller');
      const dispute = await this.repository.lockOpenDisputeTx(tx, tenant.businessId, orderId);
      if (dispute === undefined || delivery.deliveredAt === null) {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }

      const applied =
        body.decision === 'accept'
          ? await this.orders.applyDeliveredQtyTx(tx, order, { userId, lines: body.lines, now })
          : null;
      const status = body.decision === 'accept' ? 'accepted' : 'rejected';
      await this.repository.resolveDisputeTx(tx, dispute.id, {
        status,
        note: body.note,
        resolvedBy: userId,
        now,
      });
      await this.repository.markResolvedTx(tx, delivery.id, now);
      await this.orders.markResolvedTx(tx, order, {
        userId,
        now,
        totals: applied?.totals ?? null,
      });
      await this.ledger.postOrderDeliveredTx(tx, {
        orderId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        currency: order.currencyCode,
        total: applied?.totals.total ?? order.total,
        deliveredAt: delivery.deliveredAt,
        paymentTermDays: order.paymentTermDays,
        createdBy: userId,
        viewerBusinessId: order.sellerId,
      });
      await this.orders.notifyResolvedTx(tx, orderId, status);
      await this.audit.record(tx, {
        actor: { type: 'user', userId },
        businessId: tenant.businessId,
        action: 'delivery.dispute_resolved',
        targetType: 'delivery',
        targetId: delivery.id,
        // 🔒 Not audit'e girmez (F5.4-AC9).
        after: {
          orderId,
          disputeId: dispute.id,
          decision: status,
          changedLines: applied?.changedLines ?? 0,
          total: applied?.totals.total ?? order.total,
        },
        context,
      });
    });
  }
}
