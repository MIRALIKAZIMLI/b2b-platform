import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit';
import { OutboxModule } from '../../core/outbox';
import { BusinessesModule } from '../businesses';
import { FilesModule } from '../files';
import { OrdersModule } from '../orders';
import { SettingsModule } from '../settings';
import { DeliveriesController, OrderDeliveryController } from './delivery.controller';
import { DeliveryRepository } from './delivery.repository';
import { DeliveryService } from './delivery.service';

/**
 * Teslimat (c4 §2 `delivery`; F5.1a, US-046). Bağımlılık yönü `delivery → orders` (stok `ship`
 * `OrdersService` üzerinden; `delivery → inventory` yok). F5.2a teslim kanıtı ve deneme; sipariş
 * iptalinde teslimat iptali `OrderDeliveryCancelPortModule` ile (ADR-0025). İtiraz F5.3a–F5.4.
 */
@Module({
  imports: [OutboxModule, AuditModule, OrdersModule, BusinessesModule, FilesModule, SettingsModule],
  controllers: [OrderDeliveryController, DeliveriesController],
  providers: [DeliveryRepository, DeliveryService],
})
export class DeliveryModule {}
