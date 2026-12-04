import { Module } from '@nestjs/common';
import { I18nModule } from '../i18n';
import { SettingsModule } from '../settings';
import { CartController } from './cart.controller';
import { CartRepository } from './cart.repository';
import { CartService } from './cart.service';

/**
 * Sepet (c4 §2 `cart`): F4.1a şube sepeti (okuma, kalem yazımı). Fiyat `BROWSE_PRICE_PORT` ile
 * (pricing `CatalogPricingPortModule`, global); onay F4.2a, gönderim ve bölünme F4.3a.
 */
@Module({
  imports: [SettingsModule, I18nModule],
  controllers: [CartController],
  providers: [CartRepository, CartService],
})
export class CartModule {}
