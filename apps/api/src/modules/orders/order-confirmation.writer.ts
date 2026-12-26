// F5.3a sipariş tarafı (US-048 AC1–AC3; state-machines §3; V10; Mimar E1–E3). `delivery` modülü
// çağırır (c4 `delivery → orders`): perakendecinin onayı / itirazı ve otomatik onay **alıcı
// bağlamında** aynı yoldan; otomatik onayda kullanıcı boş, aktör `system`. Teslimat satırı aynı
// işlemde önce yazılır (`orders_guard` teslimat durumunu arar). Bildirimler çağıranda (teslimat).
// API ve worker ortak: yalnız depo ve kimlik üreticisine bağlıdır (worker'da `OrdersWorkerModule`).
// F5.4 (US-048 AC4; V11; Mimar E1, E2, E7): itiraz çözümünün sipariş tarafı (satıcı bağlamı): teslim
// edilen miktarlar + `order_item_changes(kind = 'dispute')` + toplamlar (`orderTotals`, tek kaynak) ve
// `disputed → delivered`. Stok değişmez (S4 = A).
import { Inject, Injectable } from '@nestjs/common';
import { orderTotals, type OrderResolveDisputeLine } from '@b2b/shared';
import { compare, fromDecimalString } from '../../core/money';
import type { Tx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OrderStateMachine } from './order.state-machine';
import { type ConfirmOrderRow, OrdersRepository } from './orders.repository';

export interface OrderResolvedTotals {
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly vatTotal: string;
  readonly total: string;
}

export interface OrderConfirmationInput {
  /** Onaylayan / itiraz eden perakendeci kullanıcısı; otomatik onayda null. */
  readonly userId: string | null;
  readonly now: Date;
}

@Injectable()
export class OrderConfirmationWriter {
  constructor(
    @Inject(OrdersRepository) private readonly repository: OrdersRepository,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
  ) {}

  /** Alıcının siparişi `FOR UPDATE` (kilit sırası sipariş → teslimat). Başkasınınki yok. */
  async lockTx(tx: Tx, buyerId: string, orderId: string): Promise<ConfirmOrderRow | undefined> {
    return await this.repository.lockBuyerOrderTx(tx, buyerId, orderId);
  }

  /**
   * `delivered_pending_confirmation → delivered` (V10): `delivered_at` = onay / otomatik onay anı,
   * `auto_confirmed` yalnız sistem yolunda `true`; geçmiş onaylayan adına ya da `system`.
   */
  async markDeliveredTx(
    tx: Tx,
    order: ConfirmOrderRow,
    input: OrderConfirmationInput,
  ): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'delivered', actorOf(input));
    await this.repository.markDeliveredTx(tx, order.id, {
      now: input.now,
      autoConfirmed: input.userId === null,
    });
    await this.historyTx(tx, order, 'delivered', input);
  }

  /** `delivered_pending_confirmation → disputed` (V11): yalnız perakendeci kullanıcısı. */
  async markDisputedTx(
    tx: Tx,
    order: ConfirmOrderRow,
    input: OrderConfirmationInput & { readonly userId: string },
  ): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'disputed', 'buyer');
    await this.repository.updateStatusTx(tx, order.id, 'disputed', input.now);
    await this.historyTx(tx, order, 'disputed', input);
  }

  /** F5.4: satıcının siparişi `FOR UPDATE` (kilit sırası sipariş → teslimat → itiraz). */
  async lockSellerTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<ConfirmOrderRow | undefined> {
    return await this.repository.lockSellerConfirmOrderTx(tx, sellerId, orderId);
  }

  /**
   * F5.4 kabul (V11): her satır siparişin satırı, 0 ≤ teslim ≤ onaylanan; en az bir satır azalır
   * (aksi `422`, alan yolu `lines.<i>.…` / `lines`). Onaylananla aynı satır yazılmaz. Azalan satırlara
   * `qty_delivered` + değişiklik kaydı; toplamlar tüm satırlardan (teslim edilen, yoksa onaylanan).
   */
  async applyDeliveredQtyTx(
    tx: Tx,
    order: ConfirmOrderRow,
    input: {
      readonly userId: string;
      readonly lines: readonly OrderResolveDisputeLine[];
      readonly now: Date;
    },
  ): Promise<{ readonly totals: OrderResolvedTotals; readonly changedLines: number }> {
    const items = await this.repository.disputeItemsTx(tx, order.sellerId, order.id);
    const byId = new Map(items.map((item) => [item.id, item]));
    const delivered = new Map<string, string>();
    const errors: Record<string, string[]> = {};
    input.lines.forEach((line, index) => {
      const item = byId.get(line.itemId);
      if (item === undefined || item.qtyApproved === null) {
        errors[`lines.${String(index)}.itemId`] = ['unknown_item'];
        return;
      }
      const cmp = compare(
        fromDecimalString(line.qtyDelivered),
        fromDecimalString(item.qtyApproved),
      );
      if (cmp > 0) {
        errors[`lines.${String(index)}.qtyDelivered`] = ['exceeds_approved'];
        return;
      }
      if (cmp < 0) delivered.set(item.id, line.qtyDelivered);
    });
    if (Object.keys(errors).length > 0) throw new DomainError('VALIDATION_FAILED', errors);
    if (delivered.size === 0)
      throw new DomainError('VALIDATION_FAILED', { lines: ['no_reduction'] });

    await this.repository.writeDeliveredQtyTx(
      tx,
      order.sellerId,
      order.id,
      [...delivered].map(([id, qtyDelivered]) => ({ id, qtyDelivered })),
    );
    await this.repository.insertChangesTx(tx, {
      orderId: order.id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      userId: input.userId,
      kind: 'dispute',
      changes: [...delivered].map(([orderItemId, newQty]) => ({
        id: this.ids.next(),
        orderItemId,
        oldQty: byId.get(orderItemId)?.qtyApproved ?? '0',
        newQty,
        reason: null,
      })),
      now: input.now,
    });
    const totals = orderTotals(
      items.map((item) => ({
        unitPrice: item.unitPrice,
        baseUnitPrice: item.baseUnitPrice,
        vatIncluded: item.vatIncluded,
        vatRate: item.vatRate,
        qty: delivered.get(item.id) ?? item.qtyApproved ?? '0',
      })),
    );
    return { totals, changedLines: delivered.size };
  }

  /**
   * F5.4 (US-048 AC4): `disputed → delivered` (satıcı); `delivered_at` = çözüm anı, kabulde yeni
   * toplamlar (retde değişmez). Teslimat ve itiraz aynı işlemde önce çözülür (guard arar).
   */
  async markResolvedTx(
    tx: Tx,
    order: ConfirmOrderRow,
    input: {
      readonly userId: string;
      readonly now: Date;
      readonly totals: OrderResolvedTotals | null;
    },
  ): Promise<void> {
    OrderStateMachine.assertTransition(order.status, 'delivered', 'seller');
    await this.repository.markResolvedTx(tx, order.id, { now: input.now, totals: input.totals });
    await this.repository.insertHistoryTx(tx, {
      id: this.ids.next(),
      orderId: order.id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      from: order.status,
      to: 'delivered',
      actorUserId: input.userId,
      now: input.now,
    });
  }

  /** F5.4: perakendeci tarafına bildirim (DEFINER outbox'a yazar; kimlik dönmez). */
  async notifyResolvedTx(
    tx: Tx,
    orderId: string,
    decision: 'accepted' | 'rejected',
  ): Promise<void> {
    await this.repository.notifyDisputeResolvedTx(tx, orderId, decision);
  }

  private async historyTx(
    tx: Tx,
    order: ConfirmOrderRow,
    to: 'delivered' | 'disputed',
    input: OrderConfirmationInput,
  ): Promise<void> {
    await this.repository.insertHistoryTx(tx, {
      id: this.ids.next(),
      orderId: order.id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      from: order.status,
      to,
      actorUserId: input.userId,
      now: input.now,
    });
  }
}

function actorOf(input: OrderConfirmationInput): 'buyer' | 'system' {
  return input.userId === null ? 'system' : 'buyer';
}
