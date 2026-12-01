// `search:reindex` komutu (F2.11a, F3.12a2; ADR-0011, RB-05, R27): perakendeci dizinini ve ürün
// indeksini veritabanından sıfırdan kurar ve canlı indekslerle takas eder. Worker'ın gece işiyle aynı kilidi kullanır;
// kilit tutuluyorsa çalışmaz. Ortam: DATABASE_URL, REDIS_URL, APP_ENV, MEILI_URL, MEILI_MASTER_KEY.
import 'reflect-metadata';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { parseSearchEnv, parseServerEnv } from '@b2b/shared';
import { CoreModule } from './core/core.module';
import { RedisModule } from './infrastructure/redis';
import { SearchModule } from './infrastructure/search';
import { ProductReindexService, ProductSearchIndexModule } from './modules/catalog';
import { DirectoryIndexModule, DirectoryReindexService } from './modules/directory';

@Module({})
class SearchReindexModule {
  static register(): DynamicModule {
    const env = parseServerEnv(process.env);
    const search = parseSearchEnv(process.env);
    return {
      module: SearchReindexModule,
      imports: [
        CoreModule.forRoot({ service: 'worker', env }),
        RedisModule.forRoot({ url: env.REDIS_URL }),
        SearchModule.forRoot({ url: search.MEILI_URL, apiKey: search.MEILI_MASTER_KEY }),
        DirectoryIndexModule,
        ProductSearchIndexModule,
      ],
    };
  }
}

export async function searchReindex(): Promise<string> {
  const app = await NestFactory.createApplicationContext(SearchReindexModule.register(), {
    logger: false,
  });
  try {
    const directory = await app.get(DirectoryReindexService).run();
    const products = await app.get(ProductReindexService).run();
    const line = (name: string, outcome: typeof directory | typeof products): string =>
      outcome.status === 'done'
        ? `${name} ${String(outcome.indexed)} belge`
        : `${name} atlandı (başka bir yeniden indeksleme çalışıyor, kilit)`;
    return `search:reindex: ${line('buyer_directory', directory)}; ${line('products', products)}.`;
  } finally {
    await app.close();
  }
}
