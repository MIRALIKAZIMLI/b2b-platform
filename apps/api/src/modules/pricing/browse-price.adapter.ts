// Katalogun fiyat portlarının uygulaması (F3.12a; bağımlılık yönü pricing → catalog).
// Perakendeci tarafı yalnız `buyer_price_inputs` DEFINER fonksiyonunu okur (R30): satıcının fiyat
// tablolarına perakendecinin politikası yoktur. Hesap `resolvePackagingPrice` ile, satıcı ekranındaki
// açıklamayla aynı çekirdekten (ADR-0019).
import { Global, Inject, Injectable, Module } from '@nestjs/common';
import type { ResolvedPriceView } from '@b2b/shared';
import { InjectPinoLogger } from 'nestjs-pino';
import { sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import {
  BROWSE_PRICE_PORT,
  type BrowsePricePort,
  type BrowsePriceRequest,
  PRODUCT_PRICE_LIST_PORT,
  type ProductPriceListPort,
} from '../catalog';
import { resolvePackagingPrice } from './buyer-price.loader';
import type { PriceCandidate, PriceListSource, ResolvedPrice, TierRule } from './price-resolver';
import { PriceListsRepository } from './price-lists.repository';

/** `buyer_price_inputs` satırı (0044). */
interface PriceInputRow {
  readonly packaging_id: string;
  readonly kind: 'assigned' | 'default' | 'customer' | 'tier' | 'branch' | 'branch_discount';
  readonly unit_price: string | null;
  readonly valid_from: Date | string | null;
  readonly vat_included: boolean | null;
  readonly vat_rate: string | null;
  readonly currency_code: string | null;
  readonly min_qty: string | null;
  readonly discount_percent: string | null;
}

interface PackagingInputs {
  assigned: PriceListSource | null;
  default: PriceListSource | null;
  customer: PriceCandidate | undefined;
  /** F3.8: DEFINER yalnız bağlantıda şube fiyatı açıkken ve şube çağıranınsa döndürür. */
  branch: PriceCandidate | undefined;
  branchDiscounts: string[];
  tiers: TierRule[];
}

export interface BrowsePriceLog {
  warn(obj: Record<string, unknown>, msg: string): void;
}

const NO_PRICE: ResolvedPriceView = {
  unitPrice: null,
  source: 'none',
  tierDiscountPercent: null,
  branchDiscountPercent: null,
  finalUnitPrice: null,
  vatIncluded: null,
  vatRate: null,
};

/** openapi `ResolvedPrice` (perakendeci bakışı: liste adı ve geçerlilik yok, V10). */
export function resolvedPriceView(resolved: ResolvedPrice): ResolvedPriceView {
  if (resolved.source === 'none') return NO_PRICE;
  return {
    unitPrice: { amount: resolved.unitPrice, currency: resolved.currency },
    source: resolved.source,
    tierDiscountPercent: resolved.tierDiscountPercent,
    branchDiscountPercent: resolved.branchDiscountPercent,
    finalUnitPrice: { amount: resolved.finalUnitPrice, currency: resolved.currency },
    vatIncluded: resolved.vatIncluded,
    vatRate: resolved.vatRate,
  };
}

function listSource(row: PriceInputRow): PriceListSource | null {
  if (row.unit_price === null || row.valid_from === null || row.currency_code === null) return null;
  return {
    // Perakendeciye liste kimliği/adı gelmez; çekirdek yalnız kaynağı ayırt eder.
    listId: row.kind,
    name: '',
    currency: row.currency_code,
    vatIncluded: row.vat_included ?? false,
    vatRate: row.vat_rate ?? '0',
    prices: [{ unitPrice: row.unit_price, validFrom: new Date(row.valid_from) }],
  };
}

function groupRows(rows: readonly PriceInputRow[]): Map<string, PackagingInputs> {
  const byPackaging = new Map<string, PackagingInputs>();
  for (const row of rows) {
    const inputs = byPackaging.get(row.packaging_id) ?? {
      assigned: null,
      default: null,
      customer: undefined,
      branch: undefined,
      branchDiscounts: [],
      tiers: [],
    };
    switch (row.kind) {
      case 'assigned':
        inputs.assigned = listSource(row);
        break;
      case 'default':
        inputs.default = listSource(row);
        break;
      case 'customer':
        if (row.unit_price !== null && row.valid_from !== null) {
          inputs.customer = { unitPrice: row.unit_price, validFrom: new Date(row.valid_from) };
        }
        break;
      case 'branch':
        if (row.unit_price !== null && row.valid_from !== null) {
          inputs.branch = { unitPrice: row.unit_price, validFrom: new Date(row.valid_from) };
        }
        break;
      case 'branch_discount':
        if (row.discount_percent !== null) inputs.branchDiscounts.push(row.discount_percent);
        break;
      case 'tier':
        if (row.min_qty !== null && row.discount_percent !== null) {
          inputs.tiers.push({ minQty: row.min_qty, discountPercent: row.discount_percent });
        }
        break;
    }
    byPackaging.set(row.packaging_id, inputs);
  }
  return byPackaging;
}

@Injectable()
export class BrowsePriceAdapter implements BrowsePricePort, ProductPriceListPort {
  constructor(
    @Inject(PriceListsRepository) private readonly lists: PriceListsRepository,
    @InjectPinoLogger(BrowsePriceAdapter.name) private readonly log: BrowsePriceLog,
  ) {}

  async buyerPricesTx(
    tx: Tx,
    requests: readonly BrowsePriceRequest[],
    currencyBySeller: ReadonlyMap<string, string>,
    now: Date,
    branchId?: string,
  ): Promise<Map<string, ResolvedPriceView>> {
    const result = new Map<string, ResolvedPriceView>();
    if (requests.length === 0) return result;
    const ids = [...new Set(requests.map((request) => request.packagingId))];
    // Eşlenmiş tip: drizzle `execute` satır tipi index imzası ister (interface vermez).
    const rows = await tx.execute<{ [K in keyof PriceInputRow]: PriceInputRow[K] }>(
      sql`select * from buyer_price_inputs(ARRAY[${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )}]::uuid[], ${now.toISOString()}::timestamptz, ${branchId ?? null}::uuid)`,
    );
    const inputs = groupRows(rows.rows);
    for (const request of requests) {
      const currency = currencyBySeller.get(request.sellerId);
      const found = inputs.get(request.packagingId);
      if (currency === undefined || found === undefined) {
        result.set(request.packagingId, NO_PRICE);
        continue;
      }
      result.set(request.packagingId, this.resolve(request, currency, found, now));
    }
    return result;
  }

  async activeListIdsTx(tx: Tx, sellerId: string, ids: readonly string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (const id of new Set(ids)) {
      const list = await this.lists.findTx(tx, sellerId, id);
      if (list?.status === 'active') found.add(id);
    }
    return found;
  }

  private resolve(
    request: BrowsePriceRequest,
    currency: string,
    inputs: PackagingInputs,
    now: Date,
  ): ResolvedPriceView {
    try {
      const view = resolvedPriceView(
        resolvePackagingPrice({
          now,
          currency,
          qty: request.qty ?? '1',
          branchPricingEnabled: inputs.branch !== undefined,
          branchPrice: inputs.branch,
          branchDiscountPercents: inputs.branchDiscounts,
          customerPrice: inputs.customer,
          assignedList: inputs.assigned,
          defaultList: inputs.default,
          tiers: inputs.tiers,
        }),
      );
      // F4.1a (kullanıcı kararı S1 = B): son fiyatı 0 olan ambalaj (ör. %100 şube indirimi) "fiyat
      // yok" gibi davranır: listede fiyatsız görünür, sepete eklenemez (PRICE_NOT_AVAILABLE).
      if (view.finalUnitPrice !== null && /^0+(\.0+)?$/.test(view.finalUnitPrice.amount)) {
        return NO_PRICE;
      }
      return view;
    } catch (error) {
      // Liste para birimi satıcınınkinden farklıysa (K6 dışı eski veri) yalnız bu ürün fiyatsız
      // görünür; liste bütünüyle düşmez. Diğer hatalar yukarı gider.
      if (!(error instanceof DomainError) || error.code !== 'CURRENCY_MISMATCH') throw error;
      this.log.warn(
        { packagingId: request.packagingId, sellerId: request.sellerId },
        'browse price currency mismatch',
      );
      return NO_PRICE;
    }
  }
}

/** Portları tüm uygulamaya sağlar; `CatalogModule` pricing'i içe aktarmaz (döngü yok). */
@Global()
@Module({
  providers: [
    PriceListsRepository,
    BrowsePriceAdapter,
    { provide: BROWSE_PRICE_PORT, useExisting: BrowsePriceAdapter },
    { provide: PRODUCT_PRICE_LIST_PORT, useExisting: BrowsePriceAdapter },
  ],
  exports: [BROWSE_PRICE_PORT, PRODUCT_PRICE_LIST_PORT],
})
export class CatalogPricingPortModule {}
