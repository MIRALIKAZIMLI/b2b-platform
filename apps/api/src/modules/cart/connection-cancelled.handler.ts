// F4.5 (US-025 AC2, R51): bağlantı iptal edilince perakendecinin şube sepetlerinden o toptancının
// kalemleri silinir; ürünler zaten görünmez olur (`browse_visible_variants` aktif bağlantı ister).
// İptal eden işlemin İÇİNDE çalışır; başka işletmenin (perakendecinin) T tablosuna yalnız DEFINER
// `connection_cancel_clear_cart` ile yazılır. Kullanıcıya bildirim: perakendecinin adminleri
// "Bağlantı iptal edildi" bildirimini zaten alır (T4); sepet ekranında kalemler görünmez.
//
// `ConnectionCancelledHandlersModule` (global) iki uygulamayı `CONNECTION_CANCELLED_HANDLERS`
// listesine koyar: bağımlılık yönü cart → orders → connections (connections ikisini de içe aktarmaz).
import { Global, Inject, Injectable, Module } from '@nestjs/common';
import type { Tx } from '../../core/db';
import {
  CONNECTION_CANCELLED_HANDLERS,
  type ConnectionCancelledEffect,
  type ConnectionCancelledEvent,
  type ConnectionCancelledHandler,
} from '../connections';
import { OrdersConnectionCancelledHandler, OrdersModule } from '../orders';
import { CartRepository } from './cart.repository';

@Injectable()
export class CartConnectionCancelledHandler implements ConnectionCancelledHandler {
  constructor(@Inject(CartRepository) private readonly repository: CartRepository) {}

  async onConnectionCancelled(
    tx: Tx,
    event: ConnectionCancelledEvent,
  ): Promise<ConnectionCancelledEffect> {
    await this.repository.clearForCancelledConnectionTx(tx, event.connectionId, event.endedAt);
    return { cancelledOrders: 0 };
  }
}

/** Kanca listesini uygulamaya sağlar (sıra: önce sepet, sonra siparişler). */
@Global()
@Module({
  imports: [OrdersModule],
  providers: [
    CartRepository,
    CartConnectionCancelledHandler,
    {
      provide: CONNECTION_CANCELLED_HANDLERS,
      inject: [CartConnectionCancelledHandler, OrdersConnectionCancelledHandler],
      useFactory: (
        cart: CartConnectionCancelledHandler,
        orders: OrdersConnectionCancelledHandler,
      ): readonly ConnectionCancelledHandler[] => [cart, orders],
    },
  ],
  exports: [CONNECTION_CANCELLED_HANDLERS],
})
export class ConnectionCancelledHandlersModule {}
