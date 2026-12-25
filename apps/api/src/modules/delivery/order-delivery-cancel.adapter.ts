// ADR-0025 (F5.2a, S2 = B): `orders`'ın tanımladığı `OrderDeliveryCancelPort`'un uygulaması.
// Toptancı `ready_to_ship` / `shipped` siparişi iptal edince teslimat aynı işlemde `cancelled` olur.
// `OrderDeliveryCancelPortModule` (global) belirteci uygulamaya sağlar; `OrdersModule` bu modülü
// içe aktarmaz (bağımlılık yönü `delivery → orders`).
import { Global, Inject, Injectable, Module } from '@nestjs/common';
import type { Tx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import {
  ORDER_DELIVERY_CANCEL_PORT,
  type OrderDeliveryCancelPort,
  type OrderDeliveryState,
} from '../orders';
import { DeliveryRepository } from './delivery.repository';
import { DeliveryStateMachine } from './delivery.state-machine';

@Injectable()
export class OrderDeliveryCancelAdapter implements OrderDeliveryCancelPort {
  constructor(@Inject(DeliveryRepository) private readonly repository: DeliveryRepository) {}

  async lockForCancelTx(
    tx: Tx,
    input: { readonly sellerId: string; readonly orderId: string },
  ): Promise<OrderDeliveryState | undefined> {
    const delivery = await this.repository.lockByOrderTx(tx, input.sellerId, input.orderId);
    if (delivery === undefined) return undefined;
    return {
      deliveryId: delivery.id,
      provider: delivery.provider,
      attemptCount: await this.repository.attemptCountTx(tx, delivery.id),
      // Ekipten çıkarılan / izni alınan kargocuya bildirim gitmez (uygunluk DEFINER'ı null döner).
      courierUserId:
        delivery.courierMembershipId === null
          ? null
          : await this.repository.courierUserTx(tx, input.sellerId, delivery.courierMembershipId),
    };
  }

  async cancelTx(
    tx: Tx,
    input: { readonly sellerId: string; readonly deliveryId: string; readonly now: Date },
  ): Promise<void> {
    const delivery = await this.repository.findTx(tx, input.sellerId, input.deliveryId);
    if (delivery === undefined) throw new DomainError('NOT_FOUND');
    DeliveryStateMachine.assertTransition(delivery.status, 'cancelled', 'seller');
    // S2 = B: yoldaki teslimat yalnız "teslim edilemedi" kaydından sonra iptal edilir (kendi kargocu);
    // F5.5 K2 = A: dış kargoda kayıt aranmaz.
    if (
      delivery.status === 'in_transit' &&
      delivery.provider === 'own_courier' &&
      (await this.repository.attemptCountTx(tx, delivery.id)) === 0
    ) {
      throw new DomainError('ORDER_CANCEL_NOT_ALLOWED');
    }
    await this.repository.cancelTx(tx, delivery.id, input.now);
  }
}

/** Port belirtecini uygulamaya sağlar (global; `OrdersService` enjekte eder). */
@Global()
@Module({
  providers: [
    DeliveryRepository,
    OrderDeliveryCancelAdapter,
    { provide: ORDER_DELIVERY_CANCEL_PORT, useExisting: OrderDeliveryCancelAdapter },
  ],
  exports: [ORDER_DELIVERY_CANCEL_PORT],
})
export class OrderDeliveryCancelPortModule {}
