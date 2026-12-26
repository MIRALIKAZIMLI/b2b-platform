import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit';
import { OpsMetricsModule } from '../../core/ops-metrics';
import { OutboxModule } from '../../core/outbox';
import { BusinessesModule } from '../businesses';
import { FilesModule } from '../files';
import { LedgerModule, LedgerWorkerModule } from '../ledger';
import { OrdersModule, OrdersWorkerModule } from '../orders';
import { SettingsModule } from '../settings';
import { DeliveryConfirmationController } from './delivery-confirmation.controller';
import { DeliveryConfirmationService } from './delivery-confirmation.service';
import { DisputeResolutionService } from './dispute-resolution.service';
import { DeliveriesController, OrderDeliveryController } from './delivery.controller';
import { DeliveryRepository } from './delivery.repository';
import { DeliveryService } from './delivery.service';
import { AutoConfirmJob, AutoConfirmSchedule } from './jobs/auto-confirm.job';
import { DeliveryProcessor } from './jobs/delivery.processor';

/**
 * Teslimat (c4 §2 `delivery`; F5.1a, US-046). Bağımlılık yönü `delivery → orders` (stok `ship`
 * `OrdersService` üzerinden; `delivery → inventory` yok). F5.2a teslim kanıtı ve deneme; sipariş
 * iptalinde teslimat iptali `OrderDeliveryCancelPortModule` ile (ADR-0025). F5.3a teslim onayı,
 * itiraz ve cari borç (`delivery → ledger`); F5.4 itiraz çözümü (`DisputeResolutionService`).
 */
@Module({
  imports: [
    OutboxModule,
    AuditModule,
    OrdersModule,
    BusinessesModule,
    FilesModule,
    SettingsModule,
    LedgerModule,
  ],
  controllers: [OrderDeliveryController, DeliveriesController, DeliveryConfirmationController],
  providers: [
    DeliveryRepository,
    DeliveryService,
    DeliveryConfirmationService,
    DisputeResolutionService,
  ],
})
export class DeliveryModule {}

/**
 * Worker (F5.3a): `delivery` kuyruğu tüketicisi, otomatik onay ve hatırlatma zamanlayıcısı. API
 * modülleri (erişim bekçisi) yerine yalnız depo, sipariş yazıcısı ve cari servisini alır.
 */
@Module({
  imports: [
    OutboxModule,
    AuditModule,
    SettingsModule,
    OpsMetricsModule,
    OrdersWorkerModule,
    LedgerWorkerModule,
  ],
  providers: [
    DeliveryRepository,
    DeliveryConfirmationService,
    AutoConfirmJob,
    AutoConfirmSchedule,
    DeliveryProcessor,
  ],
})
export class DeliveryWorkerModule {}
