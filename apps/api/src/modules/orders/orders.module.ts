import { Module } from '@nestjs/common';
import { OutboxModule } from '../../core/outbox';
import { BillingModule } from '../billing';
import { BusinessesModule } from '../businesses';
import { InventoryModule } from '../inventory';
import { OrderViewsRepository } from './order-views.repository';
import { OrderViewsService } from './order-views.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/**
 * Sipariş (c4 §2 `orders`): F4.3a sipariş tabloları, `OrderStateMachine`, sepetten oluşum (çağıran
 * `cart`); F4.4a toptancı onayı / red / hazırlık ve rezervasyon (`inventory`). F4.6a liste/detay
 * (`OrderViewsService`); iptal F4.5.
 */
@Module({
  imports: [OutboxModule, BillingModule, BusinessesModule, InventoryModule],
  controllers: [OrdersController],
  providers: [OrdersRepository, OrdersService, OrderViewsRepository, OrderViewsService],
  exports: [OrdersService],
})
export class OrdersModule {}
