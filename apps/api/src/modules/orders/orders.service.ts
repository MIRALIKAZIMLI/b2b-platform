// Sipariş oluşumu (F4.3a; US-042 AC1–AC2, AC5; SF-04; R43, R46). Çağıranın (`CartService.submit`)
// tek işlemi içinde çalışır: hata olursa hiçbir sipariş kalmaz ve sepet değişmez. Satır ve tutarlar
// taslaktan aynen yazılır (hesap `cart` modülünde, istemciden değil); durum `OrderStateMachine`
// başlangıcı; her sipariş bir `order_status_history` satırı ve satıcıdaki her alıcı için bir
// `order.submitted` olayı yazar (US-054 "Yeni sipariş"; yükte yalnız kimlik, R53).
import { Inject, Injectable } from '@nestjs/common';
import { OPEN_ORDER_STATUSES } from '@b2b/shared';
import type { Tx } from '../../core/db';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import { OrderStateMachine } from './order.state-machine';
import type { CreatedOrder, OrderCreationContext, OrderDraft } from './order-draft';
import { OrdersRepository } from './orders.repository';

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
}
