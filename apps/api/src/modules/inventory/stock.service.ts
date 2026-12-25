// Miktarlı stok (F3.11a; US-039 AC1, AC7, ADR-0018, R35, R36; c4 §5 `StockService`).
// - Stok yalnız hareketle değişir: servis hareket ekler, satırı veritabanı tetikleyicisi günceller.
// - Sayım düzeltmesi (S1 = A): kullanıcı sayılan toplamı girer; hareket farkı yazar. Fark 0 ise
//   hareket yazılmaz; yalnız satırın ilk sayımı 0 ise 0 farklı hareket satırı açar ("sayıldı",
//   miktarlı moda geçişte sayılmamış sayılmaz, S2).
// - Depo kapsamı (R36): `inventory.*` kapsamı `warehouse` olan kullanıcı yalnız kendi deposunda.
// - Kilit sırası: depo `FOR SHARE` → varyant `FOR NO KEY UPDATE` → stok satırı (tetikleyici). Aynı
//   varyantın hareketleri sıralanır; sayım farkı her zaman taze sayıdan hesaplanır.
// - Stok her modda yazılır (S5 = B: miktarlı moda geçmeden önce sayım girilir).
// Hareket başına audit yok (F3.11a K2): hareket kaydı silinmez iz, `created_by` dolu.
import { Inject, Injectable } from '@nestjs/common';
import type { ManualStockMovementType, PermissionCode } from '@b2b/shared';
import Decimal from 'decimal.js';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import {
  compare,
  fromDecimalString,
  type Money,
  subtract,
  toDecimalString,
  ZERO,
} from '../../core/money';
import type { TenantContext } from '../../core/tenant-context';
import { SellerSetupRepository } from '../businesses';
import { InventoryRepository } from './inventory.repository';
import {
  type StockItemView,
  type StockMovementView,
  StockRepository,
  type StockRowView,
} from './stock.repository';

export const STOCK_LIST_LIMIT_DEFAULT = 20;
/** `numeric(14,3)` metni `Decimal` şemasında; 4 hane güvenli (girdi en çok 3 ondalık). */
const QTY_TEXT_SCALE = 4;

export interface StockMovementInput {
  readonly warehouseId: string;
  readonly variantId: string;
  readonly type: ManualStockMovementType;
  readonly qty: string;
  readonly lotNo?: string | undefined;
  readonly expiryDate?: string | undefined;
  readonly note?: string | undefined;
}

export interface StockMovementResult {
  readonly movement: StockMovementView | null;
  readonly stock: StockRowView;
}

export interface StockCountInput {
  readonly sellerId: string;
  readonly warehouseId: string;
  readonly variantId: string;
  /** Sayılan toplam, temel birimde (S1 = A). */
  readonly counted: Money;
  /** F3.11c S2 = B: şablondaki sistem miktarı; bugünkü stoktan farklıysa yazılmaz. */
  readonly expectedOnHand?: Money | undefined;
  readonly lotNo?: string | null | undefined;
  readonly expiryDate?: string | null | undefined;
  readonly note?: string | null | undefined;
  readonly userId: string;
  readonly now: Date;
}

/** Sayım sonucu; `previous` = sayımdan önceki `on_hand` (satır yoksa null). */
export type StockCountOutcome =
  | {
      readonly kind: 'written';
      readonly movement: StockMovementView;
      readonly previous: string | null;
      readonly first: boolean;
    }
  | { readonly kind: 'unchanged'; readonly onHand: string | null }
  | { readonly kind: 'changed'; readonly onHand: string | null }
  | { readonly kind: 'below_reserved'; readonly reserved: string }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'archived' };

/** F4.4a: rezerve edilecek varyant; miktar temel birimde (satırlar varyant başına toplanmış). */
export interface ReserveLine {
  readonly variantId: string;
  readonly baseQty: string;
}

export interface ReserveInput {
  readonly sellerId: string;
  readonly orderId: string;
  /** S3 = A: satıcının varsayılan deposu. */
  readonly warehouseId: string;
  readonly lines: readonly ReserveLine[];
  readonly userId: string;
  readonly now: Date;
}

/**
 * Rezervasyon sonucu (US-039 AC2). `insufficient`: en az bir varyantta satılabilir (`on_hand −
 * reserved`, satır yoksa 0) istenenden az; hiçbir hareket yazılmadı. `available` temel birimde.
 */
export type ReserveOutcome =
  | { readonly kind: 'reserved' }
  | {
      readonly kind: 'insufficient';
      readonly lines: readonly { readonly variantId: string; readonly available: string }[];
    };

export interface StockListQuery {
  readonly warehouseId?: string | undefined;
  readonly variantId?: string | undefined;
  readonly low?: boolean | undefined;
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
}

export interface StockItemsQueryInput {
  readonly warehouseId: string;
  readonly q?: string | undefined;
  readonly filter?: 'all' | 'low' | 'uncounted' | undefined;
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
}

/** openapi `StockWarehouse` (F3.11b): depo ekranı seçicisi. */
export interface StockWarehouseView {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
}

export interface Page<T> {
  readonly items: T[];
  readonly nextCursor: string | null;
}

function invalidCursor(): DomainError {
  return new DomainError('VALIDATION_FAILED', { cursor: ['invalid'] });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Stok imleci: `[sku, warehouseId]` JSON, base64url. Bozuk imleç 422. */
function encodeStockCursor(row: StockRowView): string {
  return Buffer.from(JSON.stringify([row.sku, row.warehouseId])).toString('base64url');
}

function decodeStockCursor(value: string): { sku: string; warehouseId: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      UUID.test(parsed[1])
    ) {
      return { sku: parsed[0], warehouseId: parsed[1] };
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw invalidCursor();
}

/** Depo ekranı imleci: `[sku, variantId]` JSON, base64url. */
function encodeItemCursor(row: StockItemView): string {
  return Buffer.from(JSON.stringify([row.sku, row.variantId])).toString('base64url');
}

function decodeItemCursor(value: string): { sku: string; variantId: string } {
  const parsed = decodeStockCursor(value);
  return { sku: parsed.sku, variantId: parsed.warehouseId };
}

/** Hareket imleci: `<createdAt ISO>|<id>` base64url. */
function encodeMovementCursor(row: StockMovementView): string {
  return Buffer.from(`${row.createdAt}|${row.id}`).toString('base64url');
}

function decodeMovementCursor(value: string): { createdAt: Date; id: string } {
  const [iso, id] = Buffer.from(value, 'base64url').toString('utf8').split('|');
  const createdAt = iso === undefined ? new Date(Number.NaN) : new Date(iso);
  if (id === undefined || Number.isNaN(createdAt.getTime()) || !UUID.test(id)) {
    throw invalidCursor();
  }
  return { createdAt, id };
}

@Injectable()
export class StockService {
  constructor(
    @Inject(StockRepository) private readonly repository: StockRepository,
    @Inject(InventoryRepository) private readonly inventory: InventoryRepository,
    @Inject(SellerSetupRepository) private readonly sellerSetup: SellerSetupRepository,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * R36: kapsam `warehouse` ise istenen depo kullanıcının deposu olmalı (değilse 403). Depo
   * verilmemişse kullanıcının deposu döner (deposu yoksa 403). Kapsam `all`: istenen depo.
   */
  private scopedWarehouse(
    tenant: TenantContext,
    permission: PermissionCode,
    warehouseId: string | undefined,
  ): string | undefined {
    if (tenant.permissions.get(permission) !== 'warehouse') return warehouseId;
    if (tenant.warehouseId === null) throw new DomainError('PERMISSION_DENIED');
    if (warehouseId !== undefined && warehouseId !== tenant.warehouseId) {
      throw new DomainError('PERMISSION_DENIED');
    }
    return tenant.warehouseId;
  }

  /** `POST /stock/movements` (US-039 AC1 mal girişi, AC7 sayım düzeltmesi). */
  async record(tenant: TenantContext, input: StockMovementInput): Promise<StockMovementResult> {
    this.scopedWarehouse(tenant, 'inventory.manage', input.warehouseId);
    const qty = fromDecimalString(input.qty);
    if (input.type === 'receipt' && compare(qty, ZERO) <= 0) {
      throw new DomainError('VALIDATION_FAILED', { qty: ['not_positive'] });
    }
    const now = this.clock.now();
    const sellerId = tenant.businessId;
    return await withTenantTx(tenant, async (tx) => {
      const warehouse = await this.sellerSetup.shareWarehouseTx(tx, sellerId, input.warehouseId);
      if (warehouse?.status !== 'active') {
        throw new DomainError('NOT_FOUND');
      }
      const extra = {
        lotNo: input.lotNo ?? null,
        expiryDate: input.expiryDate ?? null,
        note: input.note ?? null,
      };
      let movement: StockMovementView | null;
      if (input.type === 'adjustment') {
        const counted = await this.countTx(tx, {
          sellerId,
          warehouseId: input.warehouseId,
          variantId: input.variantId,
          counted: qty,
          userId: tenant.userId,
          now,
          ...extra,
        });
        if (counted.kind === 'not_found') throw new DomainError('NOT_FOUND');
        if (counted.kind === 'archived') throw new DomainError('INVALID_STATE_TRANSITION');
        if (counted.kind === 'below_reserved') {
          throw new DomainError('STOCK_INSUFFICIENT', { reserved: counted.reserved });
        }
        movement = counted.kind === 'written' ? counted.movement : null;
      } else {
        const variant = await this.inventory.lockVariantTx(tx, sellerId, input.variantId);
        if (variant === undefined) throw new DomainError('NOT_FOUND');
        if (variant.status === 'archived' || variant.productStatus === 'archived') {
          throw new DomainError('INVALID_STATE_TRANSITION');
        }
        movement = await this.repository.insertMovementTx(tx, {
          id: this.ids.next(),
          sellerId,
          warehouseId: input.warehouseId,
          variantId: input.variantId,
          type: 'receipt',
          onHandDelta: toDecimalString(qty, QTY_TEXT_SCALE),
          createdBy: tenant.userId,
          now,
          ...extra,
        });
      }
      const stock = await this.repository.stockRowTx(
        tx,
        sellerId,
        input.warehouseId,
        input.variantId,
      );
      if (stock === undefined) throw new Error('stok satırı hareketten sonra bulunamadı');
      return { movement, stock };
    });
  }

  /**
   * Sayım düzeltmesi (S1 = A; elle sayım ve F3.11c Excel sayımı aynı kod). Çağıranın kiracı
   * işleminde; depo satırını çağıran `FOR SHARE` kilitlemiş ve aktif olduğunu denetlemiş olmalı.
   * Varyantı `FOR NO KEY UPDATE` kilitler, farkı taze sayıdan hesaplar, `adjustment` hareketi ekler
   * (fark 0 ise yalnız satırın ilk sayımında). `expectedOnHand` verilirse (F3.11c S2 = B) bugünkü
   * stok ondan farklıysa hiçbir şey yazmaz (`changed`; sayılmamış satır 0 sayılır).
   */
  async countTx(tx: Tx, input: StockCountInput): Promise<StockCountOutcome> {
    const variant = await this.inventory.lockVariantTx(tx, input.sellerId, input.variantId);
    if (variant === undefined) return { kind: 'not_found' };
    if (variant.status === 'archived' || variant.productStatus === 'archived') {
      return { kind: 'archived' };
    }
    const counts = await this.repository.countsTx(
      tx,
      input.sellerId,
      input.warehouseId,
      input.variantId,
    );
    const onHand = fromDecimalString(counts?.onHand ?? '0');
    const reserved = fromDecimalString(counts?.reserved ?? '0');
    const previous = counts?.onHand ?? null;
    if (input.expectedOnHand !== undefined && compare(input.expectedOnHand, onHand) !== 0) {
      return { kind: 'changed', onHand: previous };
    }
    if (compare(input.counted, reserved) < 0) {
      return { kind: 'below_reserved', reserved: counts?.reserved ?? '0' };
    }
    const delta = subtract(input.counted, onHand);
    const firstCount = counts === undefined;
    if (compare(delta, ZERO) === 0 && !firstCount) return { kind: 'unchanged', onHand: previous };
    const movement = await this.repository.insertMovementTx(tx, {
      id: this.ids.next(),
      sellerId: input.sellerId,
      warehouseId: input.warehouseId,
      variantId: input.variantId,
      type: 'adjustment',
      onHandDelta: toDecimalString(delta, QTY_TEXT_SCALE),
      lotNo: input.lotNo ?? null,
      expiryDate: input.expiryDate ?? null,
      note: input.note ?? null,
      createdBy: input.userId,
      now: input.now,
    });
    return { kind: 'written', movement, previous, first: firstCount };
  }

  /**
   * F4.4a (US-039 AC2, AC5; SF-05; R47): sipariş onayında rezervasyon. Çağıranın kiracı işleminde,
   * sipariş satırı çağıranda `FOR UPDATE` kilitli. Kilit sırası F3.11a ile aynı: depo `FOR SHARE` →
   * varyantlar kimlik sırasıyla `FOR NO KEY UPDATE` → stok satırı (tetikleyici). Sayılar kilitten
   * sonra okunur; eşzamanlı ikinci onay birincinin rezervasyonunu görür. Yetersiz varyant varsa
   * hiçbir şey yazmaz. Stok satırı olmayan varyant (sayılmamış) satılabilir 0 sayılır (#91 tanımı).
   */
  async reserveTx(tx: Tx, input: ReserveInput): Promise<ReserveOutcome> {
    const warehouse = await this.sellerSetup.shareWarehouseTx(
      tx,
      input.sellerId,
      input.warehouseId,
    );
    // #113 N3: düz Error yerine iş hatası (500 yerine 409; onaydaki `no_default_warehouse` ile aynı dil).
    if (warehouse?.status !== 'active') {
      throw new DomainError('INVALID_STATE_TRANSITION', { reason: 'default_warehouse_inactive' });
    }
    const wanted = new Map<string, Decimal>();
    for (const line of input.lines) {
      const qty = new Decimal(line.baseQty);
      if (qty.lte(0)) continue;
      wanted.set(line.variantId, (wanted.get(line.variantId) ?? new Decimal(0)).plus(qty));
    }
    if (wanted.size === 0) return { kind: 'reserved' };
    const variantIds = [...wanted.keys()].sort();
    await this.inventory.lockVariantsTx(tx, input.sellerId, variantIds);
    const counts = await this.repository.countsForVariantsTx(
      tx,
      input.sellerId,
      input.warehouseId,
      variantIds,
    );
    const short: { variantId: string; available: string }[] = [];
    for (const variantId of variantIds) {
      const row = counts.get(variantId);
      const available =
        row === undefined ? new Decimal(0) : new Decimal(row.onHand).minus(row.reserved);
      if (available.lt(wanted.get(variantId) ?? 0)) {
        short.push({ variantId, available: Decimal.max(available, 0).toFixed() });
      }
    }
    if (short.length > 0) return { kind: 'insufficient', lines: short };
    await this.repository.insertOrderMovementsTx(tx, {
      sellerId: input.sellerId,
      orderId: input.orderId,
      createdBy: input.userId,
      now: input.now,
      movements: variantIds.map((variantId) => ({
        id: this.ids.next(),
        warehouseId: input.warehouseId,
        variantId,
        type: 'reserve' as const,
        onHandDelta: '0',
        reservedDelta: (wanted.get(variantId) ?? new Decimal(0)).toFixed(),
      })),
    });
    return { kind: 'reserved' };
  }

  /**
   * F4.4a (US-039 AC4; R48; S6 = A): siparişin kalan rezervasyonunu geri bırakır (iptal, F4.5).
   * Depo ve miktar siparişin kendi hareketlerinden okunur; stok modu bugün ne olursa olsun çalışır.
   * Rezervasyonu olmayan (miktarsız modda onaylanmış ya da zaten bırakılmış) siparişte no-op.
   */
  async releaseTx(
    tx: Tx,
    input: { sellerId: string; orderId: string; userId: string; now: Date },
  ): Promise<void> {
    await this.settleTx(tx, input, 'release');
  }

  /**
   * F4.4a (US-039 AC3; V14): sevkte `on_hand` ve `reserved` aynı miktarda düşer (çağıran F5.1
   * `shipped`). Kaynak siparişin kendi rezervasyonu; rezervasyon yoksa no-op (S6).
   */
  async shipTx(
    tx: Tx,
    input: { sellerId: string; orderId: string; userId: string; now: Date },
  ): Promise<void> {
    await this.settleTx(tx, input, 'ship');
  }

  /**
   * F5.2a (S2 = B; R58): teslim edilemeyen yoldaki siparişin iptalinde mal depoya geri girer:
   * siparişin kendi `ship` hareketlerinden (depo, varyant) başına sevk edilen kadar `return`
   * (`on_hand` artar, `reserved` değişmez). Sevk hareketi yoksa (miktarsız mod, S6) no-op. Çağıran
   * sipariş durumunu değiştirmeden önce çağırır (bekçi `shipped` arar).
   */
  async returnTx(
    tx: Tx,
    input: { sellerId: string; orderId: string; userId: string; now: Date },
  ): Promise<void> {
    const open = await this.repository.orderReturnableTx(tx, input.sellerId, input.orderId);
    if (open.length === 0) return;
    await this.inventory.lockVariantsTx(
      tx,
      input.sellerId,
      [...new Set(open.map((row) => row.variantId))].sort(),
    );
    const fresh = await this.repository.orderReturnableTx(tx, input.sellerId, input.orderId);
    await this.repository.insertOrderMovementsTx(tx, {
      sellerId: input.sellerId,
      orderId: input.orderId,
      createdBy: input.userId,
      now: input.now,
      movements: fresh.map((row) => ({
        id: this.ids.next(),
        warehouseId: row.warehouseId,
        variantId: row.variantId,
        type: 'return',
        onHandDelta: new Decimal(row.reserved).toFixed(),
        reservedDelta: '0',
      })),
    });
  }

  private async settleTx(
    tx: Tx,
    input: { sellerId: string; orderId: string; userId: string; now: Date },
    type: 'release' | 'ship',
  ): Promise<void> {
    const open = await this.repository.orderReservationsTx(tx, input.sellerId, input.orderId);
    if (open.length === 0) return;
    await this.inventory.lockVariantsTx(
      tx,
      input.sellerId,
      [...new Set(open.map((row) => row.variantId))].sort(),
    );
    // Kilitten sonra yeniden oku: eşzamanlı ikinci çağrı birincinin hareketini görür (çift düşüm yok).
    const fresh = await this.repository.orderReservationsTx(tx, input.sellerId, input.orderId);
    await this.repository.insertOrderMovementsTx(tx, {
      sellerId: input.sellerId,
      orderId: input.orderId,
      createdBy: input.userId,
      now: input.now,
      movements: fresh.map((row) => {
        const delta = new Decimal(row.reserved).negated().toFixed();
        return {
          id: this.ids.next(),
          warehouseId: row.warehouseId,
          variantId: row.variantId,
          type,
          onHandDelta: type === 'ship' ? delta : '0',
          reservedDelta: delta,
        };
      }),
    });
  }

  /** `GET /stock` (US-039): kapsamlı kullanıcı yalnız kendi deposu. */
  async list(tenant: TenantContext, query: StockListQuery): Promise<Page<StockRowView>> {
    const warehouseId = this.scopedWarehouse(tenant, 'inventory.view', query.warehouseId);
    const limit = query.limit ?? STOCK_LIST_LIMIT_DEFAULT;
    const after = query.cursor === undefined ? undefined : decodeStockCursor(query.cursor);
    const rows = await withTenantTx(tenant, async (tx) => {
      const lowThresholdUnits =
        query.low === true ? await this.lowThresholdTx(tx, tenant.businessId) : undefined;
      return await this.repository.listTx(tx, tenant.businessId, {
        warehouseId,
        variantId: query.variantId,
        lowThresholdUnits,
        after,
        limit: limit + 1,
      });
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page,
      nextCursor: rows.length > limit && last !== undefined ? encodeStockCursor(last) : null,
    };
  }

  /** S1 = A: "az qalan" eşiği satış biriminde, toptancı ayarı (varsayılan 5). */
  private async lowThresholdTx(tx: Tx, sellerId: string): Promise<string> {
    const profile = await this.sellerSetup.findSellerProfileTx(tx, sellerId);
    return profile?.lowStockDisplayThreshold ?? '5';
  }

  /**
   * `GET /stock/warehouses` (F3.11b): stok ekranının depo seçicisi. Pasif depo listede yok (K3);
   * kapsamı `warehouse` olan kullanıcı yalnız kendi deposunu alır (R36).
   */
  async warehouses(tenant: TenantContext): Promise<StockWarehouseView[]> {
    const own = this.scopedWarehouse(tenant, 'inventory.view', undefined);
    const rows = await withTenantTx(tenant, (tx) =>
      this.sellerSetup.listWarehousesTx(tx, tenant.businessId),
    );
    return rows
      .filter((row) => row.status === 'active' && (own === undefined || row.id === own))
      .map((row) => ({ id: row.id, name: row.name, isDefault: row.isDefault }));
  }

  /**
   * `GET /stock/items` (F3.11b): bir depodaki tüm satılabilir varyantlar, sayılmamışlar dahil
   * (S5 = B hazırlık). Olmayan veya pasif depo 404 (F3.11a K10); başka depo kapsam dışıysa 403.
   */
  async items(tenant: TenantContext, query: StockItemsQueryInput): Promise<Page<StockItemView>> {
    this.scopedWarehouse(tenant, 'inventory.view', query.warehouseId);
    const limit = query.limit ?? STOCK_LIST_LIMIT_DEFAULT;
    const after = query.cursor === undefined ? undefined : decodeItemCursor(query.cursor);
    const rows = await withTenantTx(tenant, async (tx) => {
      const warehouse = await this.sellerSetup.findWarehouseTx(
        tx,
        tenant.businessId,
        query.warehouseId,
      );
      if (warehouse?.status !== 'active') throw new DomainError('NOT_FOUND');
      return await this.repository.listItemsTx(tx, tenant.businessId, {
        warehouseId: query.warehouseId,
        q: query.q,
        filter: query.filter ?? 'all',
        lowThresholdUnits: await this.lowThresholdTx(tx, tenant.businessId),
        after,
        limit: limit + 1,
      });
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page,
      nextCursor: rows.length > limit && last !== undefined ? encodeItemCursor(last) : null,
    };
  }

  /** `GET /stock/movements`: yeniden eskiye; kapsamlı kullanıcı yalnız kendi deposu. */
  async movements(
    tenant: TenantContext,
    query: Omit<StockListQuery, 'low'>,
  ): Promise<Page<StockMovementView>> {
    const warehouseId = this.scopedWarehouse(tenant, 'inventory.view', query.warehouseId);
    const limit = query.limit ?? STOCK_LIST_LIMIT_DEFAULT;
    const before = query.cursor === undefined ? undefined : decodeMovementCursor(query.cursor);
    const rows = await withTenantTx(tenant, (tx) =>
      this.repository.listMovementsTx(tx, tenant.businessId, {
        warehouseId,
        variantId: query.variantId,
        before,
        limit: limit + 1,
      }),
    );
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page,
      nextCursor: rows.length > limit && last !== undefined ? encodeMovementCursor(last) : null,
    };
  }
}
