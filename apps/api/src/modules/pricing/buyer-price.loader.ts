// Bir perakendeci için `PriceResolver` girdilerini veritabanından yükler (F3.7a K7; ADR-0019). Hesap
// yalnız saf çekirdekte (`resolvePrice`); bu sınıf yalnız okur. Kaynaklar: şube fiyatı ve şube
// indirimi (F3.8, şube verilirse), müşteri fiyatı (F3.7a), bağlantıya atanmış aktif liste, varsayılan
// liste ve kademeli indirim (F3.9). F3.12a perakendeci listesi aynı `resolvePackagingPrice`'ı DEFINER
// girdileriyle kullanır (`browse-price.adapter.ts`).
import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { type CustomerPriceRow, CustomerPricesRepository } from './customer-prices.repository';
import {
  type PriceCandidate,
  pickBranchDiscount,
  type PriceListSource,
  type ResolvedPrice,
  resolvePrice,
  type TierRule,
} from './price-resolver';
import { type PriceListRow, PriceListsRepository, type PriceRow } from './price-lists.repository';
import { type TierPriceRow, TierPricesRepository } from './tier-prices.repository';

export interface BuyerPrice {
  /** Satış birimi başına, `qty` miktarında (verilmezse 1; kademe bu miktara göre). */
  readonly resolved: ResolvedPrice;
  /** Şu an geçerli müşteri fiyatı; yoksa undefined. */
  readonly customerPrice: CustomerPriceRow | undefined;
}

export interface BuyerPriceQuery {
  readonly sellerId: string;
  readonly buyerId: string;
  /** Bağlantıya atanmış liste (`connections.price_list_id`). */
  readonly priceListId: string | null;
  /** F3.8: perakendecinin şubesi (doğrulanmış); verilmezse şube fiyatı ve indirimi yok. */
  readonly branchId?: string;
  /** F3.8: bağlantıda şube fiyatı açık mı (kapalıysa şube fiyatı yok sayılır, P4). */
  readonly branchPricingEnabled?: boolean;
  readonly packagingIds: readonly string[];
  readonly now: Date;
  /** Satış birimi cinsinden miktar (F3.9 kademe); verilmezse 1. */
  readonly qty?: string;
}

/** Bir ambalajın `PriceResolver` girdileri (satıcı ekranı ve perakendeci listesi ortak, F3.12a). */
export interface PackagingPriceInputs {
  readonly now: Date;
  /** Satıcının para birimi. */
  readonly currency: string;
  /** Satış birimi cinsinden miktar (kademe). */
  readonly qty: string;
  /** F3.8: bağlantıda şube fiyatı açık mı (P4/P5). */
  readonly branchPricingEnabled: boolean;
  /** F3.8: seçili şubenin şu an geçerli şube fiyatı. */
  readonly branchPrice: PriceCandidate | undefined;
  /** F3.8: şubeye uyan indirim kurallarının yüzdeleri (en büyüğü uygulanır, S1 = A). */
  readonly branchDiscountPercents: readonly string[];
  readonly customerPrice: PriceCandidate | undefined;
  readonly assignedList: PriceListSource | null;
  readonly defaultList: PriceListSource | null;
  readonly tiers: readonly TierRule[];
}

/**
 * Tek ambalajın fiyatı (ADR-0019 sırası). Varsayılan liste bağlantıya açıkça atanmışsa kaynak
 * `price_list`. Şube fiyatı yalnız anahtar açıkken (P4/P5); şube indirimi anahtardan bağımsız (D3).
 */
export function resolvePackagingPrice(input: PackagingPriceInputs): ResolvedPrice {
  return resolvePrice({
    now: input.now,
    currency: input.currency,
    qty: input.qty,
    branchPricingEnabled: input.branchPricingEnabled,
    branchPrices: input.branchPrice === undefined ? [] : [input.branchPrice],
    customerPrices: input.customerPrice === undefined ? [] : [input.customerPrice],
    assignedList: input.assignedList,
    defaultList: input.defaultList,
    tiers: input.tiers,
    branchDiscountPercent: pickBranchDiscount(input.branchDiscountPercents),
  });
}

@Injectable()
export class BuyerPriceLoader {
  constructor(
    @Inject(PriceListsRepository) private readonly lists: PriceListsRepository,
    @Inject(CustomerPricesRepository) private readonly customers: CustomerPricesRepository,
    @Inject(TierPricesRepository) private readonly tierPrices: TierPricesRepository,
  ) {}

  /** Ambalaj başına çözülmüş fiyat. Satıcının para birimi yoksa 404 (F3.6a ile aynı). */
  async loadTx(tx: Tx, query: BuyerPriceQuery): Promise<Map<string, BuyerPrice>> {
    const { sellerId, buyerId, packagingIds, now } = query;
    const result = new Map<string, BuyerPrice>();
    if (packagingIds.length === 0) return result;
    const seller = await this.lists.sellerContextTx(tx, sellerId);
    if (seller === undefined) throw new DomainError('NOT_FOUND');

    const assigned =
      query.priceListId === null
        ? undefined
        : await this.lists.findTx(tx, sellerId, query.priceListId);
    const assignedList = assigned?.status === 'active' ? assigned : undefined;
    const defaultList = await this.lists.defaultTx(tx, sellerId);
    const listIds = [
      ...new Set(
        [assignedList, defaultList].flatMap((list) => (list === undefined ? [] : [list.id])),
      ),
    ];
    const listRows = await this.lists.pricesTx(tx, listIds, packagingIds, now);
    const byListPackaging = new Map<string, PriceRow[]>();
    for (const row of listRows) {
      const key = `${row.priceListId}:${row.packagingId}`;
      const bucket = byListPackaging.get(key) ?? [];
      bucket.push(row);
      byListPackaging.set(key, bucket);
    }
    const customer = await this.customers.effectiveTx(tx, sellerId, buyerId, packagingIds, now);
    const branchId = query.branchId;
    const branchPricingEnabled = branchId !== undefined && query.branchPricingEnabled === true;
    const branchPrices = branchPricingEnabled
      ? await this.customers.effectiveTx(tx, sellerId, buyerId, packagingIds, now, branchId)
      : new Map<string, CustomerPriceRow>();
    const branchDiscounts =
      branchId === undefined
        ? new Map<string, string[]>()
        : await this.customers.branchDiscountMatchesTx(
            tx,
            sellerId,
            buyerId,
            branchId,
            [...new Set(packagingIds)],
            now,
          );
    const tierRows = await this.tierPrices.listTx(tx, sellerId, [...new Set(packagingIds)]);
    const tiersByPackaging = new Map<string, TierPriceRow[]>();
    for (const row of tierRows) {
      const bucket = tiersByPackaging.get(row.packagingId) ?? [];
      bucket.push(row);
      tiersByPackaging.set(row.packagingId, bucket);
    }

    const source = (list: PriceListRow | undefined, packagingId: string): PriceListSource | null =>
      list === undefined
        ? null
        : {
            listId: list.id,
            name: list.name,
            currency: list.currencyCode,
            vatIncluded: list.vatIncluded,
            vatRate: list.vatRate,
            prices: (byListPackaging.get(`${list.id}:${packagingId}`) ?? []).map((row) => ({
              unitPrice: row.unitPrice,
              validFrom: row.validFrom,
            })),
          };

    for (const packagingId of new Set(packagingIds)) {
      const customerPrice = customer.get(packagingId);
      const branchPrice = branchPrices.get(packagingId);
      const resolved = resolvePackagingPrice({
        now,
        currency: seller.currencyCode,
        qty: query.qty ?? '1',
        branchPricingEnabled,
        branchPrice:
          branchPrice === undefined
            ? undefined
            : { unitPrice: branchPrice.unitPrice, validFrom: branchPrice.validFrom },
        branchDiscountPercents: branchDiscounts.get(packagingId) ?? [],
        customerPrice:
          customerPrice === undefined
            ? undefined
            : { unitPrice: customerPrice.unitPrice, validFrom: customerPrice.validFrom },
        assignedList: source(assignedList, packagingId),
        defaultList: source(defaultList, packagingId),
        tiers: (tiersByPackaging.get(packagingId) ?? []).map((row) => ({
          minQty: row.minQty,
          discountPercent: row.discountPercent,
        })),
      });
      result.set(packagingId, { resolved, customerPrice });
    }
    return result;
  }
}
