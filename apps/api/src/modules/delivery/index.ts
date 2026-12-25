export { DeliveryModule, DeliveryWorkerModule } from './delivery.module';
// F5.3a: otomatik onay işi worker'da modülle kurulur; entegrasyon testi işi elle kurar (F2.16 kalıbı).
export { DeliveryConfirmationService } from './delivery-confirmation.service';
export { DeliveryRepository } from './delivery.repository';
export { AutoConfirmJob } from './jobs/auto-confirm.job';
export { OrderDeliveryCancelPortModule } from './order-delivery-cancel.adapter';
export { deliveries } from './delivery.schema';
export { type DeliveryActor, DeliveryStateMachine } from './delivery.state-machine';
