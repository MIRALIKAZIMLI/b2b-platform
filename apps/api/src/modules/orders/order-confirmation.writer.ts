// F5.3a sipariş tarafı (US-048 AC1–AC3; state-machines §3; V10; Mimar E1–E3). `delivery` modülü
// çağırır (c4 `delivery → orders`): perakendecinin onayı / itirazı ve otomatik onay **alıcı
// bağlamında** aynı yoldan; otomatik onayda kullanıcı boş, aktör `system`. Teslimat satırı aynı
// işlemde önce yazılır (`orders_guard` teslimat durumunu arar). Bildirimler çağıranda (teslimat).
// API ve worker ortak: yalnız depo ve kimlik üreticisine bağlıdır (worker'da `OrdersWorkerModule`).
import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../core/db';
import { IdGenerator } from '../../core/id-generator';
import { OrderStateMachine } from './order.state-machine';
import { type ConfirmOrderRow, OrdersRepository } from './orders.repository';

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
