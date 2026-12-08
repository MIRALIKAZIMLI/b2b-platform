import { Module } from '@nestjs/common';
import { OutboxModule } from '../../core/outbox';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/**
 * Sipariş (c4 §2 `orders`): F4.3a sipariş tabloları, `OrderStateMachine`, sepetten oluşum (çağıran
 * `cart`). Toptancı onayı F4.4a, liste/detay F4.6a, iptal F4.5.
 */
@Module({
  imports: [OutboxModule],
  providers: [OrdersRepository, OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
