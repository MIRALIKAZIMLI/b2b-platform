import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit';
import { BillingModule } from '../billing';
import { SettingsModule } from '../settings';
import { BranchDiscountsController, BranchPricingController } from './branch-discounts.controller';
import { BranchDiscountsRepository } from './branch-discounts.repository';
import { BranchDiscountsService } from './branch-discounts.service';
import { BranchPricingService } from './branch-pricing.service';
import { BuyerPriceLoader } from './buyer-price.loader';
import { CustomerPricesRepository } from './customer-prices.repository';
import { CustomerPricesService } from './customer-prices.service';
import {
  CustomerPricesController,
  PriceListsController,
  PricesController,
  TierPricesController,
} from './price-lists.controller';
import { PriceListsRepository } from './price-lists.repository';
import { PriceListsService } from './price-lists.service';
import { TierPricesRepository } from './tier-prices.repository';
import { TierPricesService } from './tier-prices.service';

/**
 * Fiyat (c4 §2 `pricing`): F3.6a fiyat listeleri, liste fiyatları ve `PriceResolver` açıklaması;
 * F3.7a müşteri fiyatı; F3.8 şube fiyatı ve şube indirimi (plan hakkı → billing); F3.9 kademeli indirim. Bağlantıya liste atama
 * doğrulaması `PriceListAssignmentPortModule` ile connections'a sağlanır.
 */
@Module({
  imports: [AuditModule, BillingModule, SettingsModule],
  controllers: [
    PriceListsController,
    PricesController,
    CustomerPricesController,
    TierPricesController,
    BranchPricingController,
    BranchDiscountsController,
  ],
  providers: [
    BranchPricingService,
    BranchDiscountsRepository,
    BranchDiscountsService,
    PriceListsRepository,
    PriceListsService,
    CustomerPricesRepository,
    CustomerPricesService,
    BuyerPriceLoader,
    TierPricesRepository,
    TierPricesService,
  ],
})
export class PricingModule {}
