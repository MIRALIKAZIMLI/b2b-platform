// Arama indeksi sağlayıcısı (F2.11a, F3.12a2; ADR-0011). Global: dizin ve ürün tüketicileri, yeniden
// indeksleme ve perakendecinin ürün araması `BuyerDirectoryIndex` / `ProductSearchIndex` portlarını alır. Adres `MEILI_URL`; local/test'te varsayılan (env şeması K5).
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { MEILI_LOCAL_DEFAULT_URL } from '@b2b/shared';
import { Clock } from '../../core/clock';
import { BuyerDirectoryIndex } from '../../core/ports/buyer-directory-index';
import { ProductSearchIndex } from '../../core/ports/product-search-index';
import { MeiliBuyerDirectoryIndex, type MeiliOptions } from './meili-buyer-directory-index';
import { MeiliProductSearchIndex } from './meili-product-search-index';

export interface SearchModuleOptions {
  readonly url: string | undefined;
  readonly apiKey: string | undefined;
}

function meiliOptions(options: SearchModuleOptions): MeiliOptions {
  return {
    url: options.url ?? MEILI_LOCAL_DEFAULT_URL,
    ...(options.apiKey === undefined ? {} : { apiKey: options.apiKey }),
  };
}

export function createBuyerDirectoryIndex(
  options: SearchModuleOptions,
  clock: Clock,
): MeiliBuyerDirectoryIndex {
  return new MeiliBuyerDirectoryIndex(meiliOptions(options), clock);
}

export function createProductSearchIndex(
  options: SearchModuleOptions,
  clock: Clock,
): MeiliProductSearchIndex {
  return new MeiliProductSearchIndex(meiliOptions(options), clock);
}

@Global()
@Module({})
export class SearchModule {
  static forRoot(options: SearchModuleOptions): DynamicModule {
    return {
      module: SearchModule,
      providers: [
        {
          provide: BuyerDirectoryIndex,
          inject: [Clock],
          useFactory: (clock: Clock) => createBuyerDirectoryIndex(options, clock),
        },
        {
          provide: ProductSearchIndex,
          inject: [Clock],
          useFactory: (clock: Clock) => createProductSearchIndex(options, clock),
        },
      ],
      exports: [BuyerDirectoryIndex, ProductSearchIndex],
    };
  }
}
