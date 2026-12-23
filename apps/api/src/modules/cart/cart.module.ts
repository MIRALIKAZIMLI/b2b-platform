import { Module } from '@nestjs/common';
import { OutboxModule } from '../../core/outbox';
import { I18nModule } from '../i18n';
import { OrdersModule } from '../orders';
import { SettingsModule } from '../settings';
import { CartController } from './cart.controller';
import { CartRepository } from './cart.repository';
import { CartService } from './cart.service';
import { ReorderController } from './reorder.controller';

/**
 * Sepet (c4 §2 `cart`): F4.1a şube sepeti (okuma, kalem yazımı). Fiyat `BROWSE_PRICE_PORT` ile
 * (pricing `CatalogPricingPortModule`, global); gönderim ve bölünme F4.3a
 * (`OrdersService`); şube onayı F4.2a; F4.8 tekrar sipariş (`ReorderController`).
 */
@Module({
  imports: [SettingsModule, I18nModule, OrdersModule, OutboxModule],
  controllers: [CartController, ReorderController],
  providers: [CartRepository, CartService],
})
export class CartModule {}
