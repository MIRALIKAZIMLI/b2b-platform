import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit';
import { OutboxModule } from '../../core/outbox';
import { OrdersModule } from '../orders';
import { DeliveriesController, OrderDeliveryController } from './delivery.controller';
import { DeliveryRepository } from './delivery.repository';
import { DeliveryService } from './delivery.service';

/**
 * Teslimat (c4 §2 `delivery`; F5.1a, US-046). Bağımlılık yönü `delivery → orders` (stok `ship`
 * `OrdersService` üzerinden; `delivery → inventory` yok). Teslim kanıtı / itiraz F5.2a–F5.4.
 */
@Module({
  imports: [OutboxModule, AuditModule, OrdersModule],
  controllers: [OrderDeliveryController, DeliveriesController],
  providers: [DeliveryRepository, DeliveryService],
})
export class DeliveryModule {}
