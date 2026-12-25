import { Module } from '@nestjs/common';
import { OutboxModule } from '../../core/outbox';
import { BillingModule } from '../billing';
import { BusinessesModule } from '../businesses';
import { FilesModule } from '../files';
import { InventoryModule } from '../inventory';
import { OrdersConnectionCancelledHandler } from './connection-cancelled.handler';
import { OrderConfirmationWriter } from './order-confirmation.writer';
import { OrderViewsRepository } from './order-views.repository';
import { OrderViewsService } from './order-views.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/**
 * Sipariş (c4 §2 `orders`): F4.3a sipariş tabloları, `OrderStateMachine`, sepetten oluşum (çağıran
 * `cart`); F4.4a toptancı onayı / red / hazırlık ve rezervasyon (`inventory`). F4.6a liste/detay
 * (`OrderViewsService`); F4.5 iptal ve bağlantı iptali kancası (`OrdersConnectionCancelledHandler`); F4.8 tekrar sipariş
 * kaynağı (`OrderViewsService.reorderSourceTx`, çağıran `cart`). F5.3a teslim onayı / itiraz /
 * otomatik onayın sipariş tarafı (`OrderConfirmationWriter`, çağıran `delivery`).
 */
@Module({
  imports: [OutboxModule, BillingModule, BusinessesModule, InventoryModule, FilesModule],
  controllers: [OrdersController],
  providers: [
    OrdersRepository,
    OrdersService,
    OrderViewsRepository,
    OrderViewsService,
    OrdersConnectionCancelledHandler,
    OrderConfirmationWriter,
  ],
  exports: [
    OrdersService,
    OrderViewsService,
    OrdersConnectionCancelledHandler,
    OrderConfirmationWriter,
  ],
})
export class OrdersModule {}

/**
 * Worker (F5.3a): otomatik onay işinin sipariş tarafı (uç ve erişim kontrolü olmadan; `FilesModule`
 * / `AccessModule` API'ye özgüdür). Yalnız `OrderConfirmationWriter` dışa açılır.
 */
@Module({
  providers: [OrdersRepository, OrderConfirmationWriter],
  exports: [OrderConfirmationWriter],
})
export class OrdersWorkerModule {}
