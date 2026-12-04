// İçe aktarmayı uygulama (F3.5c; US-031 AC3–AC5, SF-08; kart K1–K9). Worker'da `imports`
// kuyruğunda, `import.apply_requested` olayıyla. İş verisinde yalnız kimlikler; kiracı bağlamı işten
// kurulur: her okuma ve yazma `withTenantTx({businessId: satıcı, userId: işi açan})`.
// Dosya yeniden okunur ve satırlar taze veriyle yeniden doğrulanır (önizlemeden sonra katalog
// değişmiş olabilir). Hatasız satırlar 500'lük partilerle yazılır: her parti ayrı işlem, her satır
// ayrı savepoint (bir satırın 23505'i yalnız o satırı düşürür, K6). Parti sonunda aynı işlemde
// `applied_until_row` ilerler. Yarıda kalan iş devam ettirilmez: SF-08 gereği uygulanan partiler
// kalır, iş `failed` olur, kullanıcı dosyayı yeniden yükler (SKU ile güncelleme idempotent).
import { Inject, Injectable } from '@nestjs/common';
import type { ImportFailureCode, ImportNote, ImportRowIssue, ImportRowProblem } from '@b2b/shared';
import { AuditService } from '../../../core/audit';
import { Clock } from '../../../core/clock';
import { fromDecimalString } from '../../../core/money';
import { type Tx, withTenantTx } from '../../../core/db';
import { DomainError } from '../../../core/errors/domain-error';
import { isImportSkuTaken, ProductImportLookup, ProductImportWriter } from '../../catalog';
import { FilesService, XLSX_CONTENT_TYPE } from '../../files';
import { I18nService } from '../../i18n';
import { type StockCountOutcome, StockImport } from '../../inventory';
import {
  CustomerPriceBuyerArchived,
  CustomerPriceImport,
  DefaultPriceListLookup,
  ImportPriceWriter,
} from '../../pricing';
import { SettingsService } from '../../settings';
import { ImportJobStateMachine } from '../import-job.state-machine';
import { EMPTY_STATS, type ImportJobRow, ImportsRepository } from '../imports.repository';
import { translator } from '../imports.service';
import type { CustomerPriceOutcome } from '../customer-price-rows';
import type { RowOutcome } from '../row-validator';
import type { StockOutcome } from '../stock-rows';
import { buildResultReport, type RowResult } from '../workbooks';
import { CUSTOMER_PRICE_COLUMN_SPEC, STOCK_COLUMN_SPEC } from '../xlsx-reader';
import { validateCustomerPricesTx } from './customer-price-import';
import { STOCK_REPORT_KEYS, validateStockTx } from './stock-import';
import { readImportFile, REPORT_KEYS, validateWithLookups } from './validate-import.job';

/** Outbox olay adı = BullMQ iş adı. */
export const APPLY_IMPORT_EVENT = 'import.apply_requested';

/** SF-08: parti = 500 satır (teknik sabit; her parti ayrı işlem). */
export const APPLY_BATCH_SIZE = 500;

/** `applied_until_row = 0`: iş alındı, henüz parti bitmedi (yinelenen teslim ikinci kez almaz). */
const CLAIMED = 0;

export type ApplyOutcome = 'done' | 'failed' | 'skipped';

export interface ApplyImportLog {
  warn(obj: Record<string, unknown>, msg: string): void;
}

const RESULT_KEYS: readonly string[] = [
  ...REPORT_KEYS,
  'imports.result.unchanged',
  'imports.sheet.result',
  'imports.report.result',
  'imports.result.insert',
  'imports.result.update',
  'imports.result.error',
];

/** Satır yazımda reddedildi (savepoint geri alınır, satır `error`). */
class RowRejected extends Error {
  constructor(readonly issue: ImportRowIssue) {
    super(issue.code);
  }
}

/** İş partinin ortasında `applying` olmaktan çıktı (ör. zaman aşımı süpürücüsü). */
class JobMovedOn extends Error {}

/** F3.7a: müşteri fiyatı işinin perakendecisiyle bağlantı uygulama sırasında bitti (R30). */
class ConnectionLost extends Error {}

/** F3.11c: `stock` işinin deposu uygulama sırasında pasifleşti (K8). */
class WarehouseLost extends Error {}

/** Partide yazılan müşteri fiyatı (audit `customer_price.set`). */
interface PriceChange {
  readonly packagingId: string;
  readonly previous: string | null;
  readonly unitPrice: string;
}

/** F3.11c: `StockService.countTx` sonucu → sonuç raporu satırı (ilk sayım / değişen / aynı / hata). */
function stockRowResult(
  row: number,
  sku: string | null,
  written: StockCountOutcome,
  warnings: readonly ImportRowIssue[] = [],
): RowResult {
  const error = (column: ImportRowIssue['column'], code: ImportRowIssue['code']): RowResult => ({
    row,
    sku,
    result: 'error',
    issues: [{ column, code }],
  });
  switch (written.kind) {
    case 'written':
      // F3.15 (K1 = A): `stock_not_checked` uyarısı sonuç raporunda da görünür.
      return { row, sku, result: written.first ? 'insert' : 'update', issues: [...warnings] };
    case 'unchanged':
      return {
        row,
        sku,
        result: 'unchanged',
        issues: [{ column: 'stock', code: 'stock_unchanged' }],
      };
    case 'changed':
      return error('current_stock', 'stock_changed');
    case 'below_reserved':
      return error('stock', 'below_reserved');
    case 'archived':
      return error('sku', 'archived');
    case 'not_found':
      return error('sku', 'not_found');
  }
}

/** Postgres FK ihlali (23503): ambalaj doğrulamadan sonra silindi. */
function isForeignKeyViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current !== undefined && current !== null && depth < 5; depth++) {
    if (typeof current === 'object' && 'code' in current && current.code === '23503') return true;
    current = typeof current === 'object' && 'cause' in current ? current.cause : undefined;
  }
  return false;
}

interface JobContext {
  readonly businessId: string;
  readonly userId: string;
}

@Injectable()
export class ApplyImportJob {
  constructor(
    @Inject(ImportsRepository) private readonly repository: ImportsRepository,
    @Inject(FilesService)
    private readonly files: Pick<FilesService, 'readyFile' | 'readContent' | 'storeGenerated'>,
    @Inject(ProductImportLookup) private readonly catalog: ProductImportLookup,
    @Inject(ProductImportWriter) private readonly writer: Pick<ProductImportWriter, 'writeTx'>,
    @Inject(DefaultPriceListLookup)
    private readonly prices: Pick<DefaultPriceListLookup, 'defaultListIdTx'>,
    @Inject(ImportPriceWriter)
    private readonly priceWriter: Pick<ImportPriceWriter, 'setUnitPriceTx'>,
    @Inject(I18nService) private readonly i18n: Pick<I18nService, 'text'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(AuditService) private readonly audit: Pick<AuditService, 'record'>,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(CustomerPriceImport)
    private readonly customerPrices: Pick<
      CustomerPriceImport,
      'connectionTx' | 'currentTx' | 'setTx'
    >,
    @Inject(StockImport)
    private readonly stock: Pick<
      StockImport,
      | 'activeWarehouseTx'
      | 'countsTx'
      | 'countTx'
      | 'defaultWarehouseIdTx'
      | 'productStockContextTx'
      | 'setAvailabilityTx'
    >,
  ) {}

  async run(
    input: { readonly businessId: string; readonly jobId: string },
    log: ApplyImportLog,
  ): Promise<ApplyOutcome> {
    const job = await this.claim(input.businessId, input.jobId);
    if (job === undefined) return 'skipped';
    const ctx: JobContext = { businessId: input.businessId, userId: job.createdBy };
    try {
      return await this.apply(ctx, job);
    } catch (error) {
      if (error instanceof JobMovedOn) return 'skipped';
      if (error instanceof ConnectionLost) {
        return await this.fail(ctx, job.id, 'CONNECTION_INACTIVE');
      }
      if (error instanceof WarehouseLost) {
        return await this.fail(ctx, job.id, 'WAREHOUSE_INACTIVE');
      }
      // Ayrıntı dosyadan gelebilir: yalnız iş kimliği ve hata adı loglanır.
      log.warn(
        {
          event: 'imports.apply_failed',
          jobId: job.id,
          error: error instanceof Error ? error.name : 'unknown',
        },
        'içe aktarma uygulaması durdu',
      );
      return await this.fail(ctx, job.id, 'APPLY_FAILED');
    }
  }

  /** `applying` ve henüz alınmamış işi alır (`applied_until_row` null → 0). */
  private async claim(businessId: string, jobId: string): Promise<ImportJobRow | undefined> {
    return await withTenantTx({ businessId, userId: null }, async (tx) => {
      const row = await this.repository.findTx(tx, businessId, jobId, 'update');
      if (row?.status !== 'applying' || row.appliedUntilRow !== null) return undefined;
      const claimed = await this.repository.progressTx(tx, row.id, CLAIMED, this.clock.now());
      return claimed ? row : undefined;
    });
  }

  private async apply(ctx: JobContext, job: ImportJobRow): Promise<ApplyOutcome> {
    let body: Buffer;
    try {
      const file = await this.files.readyFile(ctx, job.fileId, 'import');
      body = await this.files.readContent(file);
    } catch (error) {
      if (error instanceof DomainError) return await this.fail(ctx, job.id, 'APPLY_FAILED');
      throw error;
    }
    if (job.type === 'customer_prices') return await this.applyCustomerPrices(ctx, job, body);
    if (job.type === 'stock') return await this.applyStock(ctx, job, body);
    const read = await readImportFile(this.settings, ctx.businessId, body);
    if (!read.ok) return await this.fail(ctx, job.id, 'APPLY_FAILED');
    const validation = await withTenantTx(ctx, (tx) =>
      validateWithLookups(
        tx,
        { catalog: this.catalog, prices: this.prices, stock: this.stock },
        ctx.businessId,
        read.rows,
        { canWritePrices: job.canWritePrices, canWriteStock: job.canWriteStock },
      ),
    );

    const results: RowResult[] = [];
    const outcomes = validation.outcomes;
    for (let start = 0; start < outcomes.length; start += APPLY_BATCH_SIZE) {
      const batch = outcomes.slice(start, start + APPLY_BATCH_SIZE);
      results.push(...(await this.applyBatch(ctx, job, batch)));
    }
    return await this.finish(ctx, job, results, validation.notes);
  }

  private async applyBatch(
    ctx: JobContext,
    job: ImportJobRow,
    batch: readonly RowOutcome[],
  ): Promise<RowResult[]> {
    return await withTenantTx(ctx, async (tx) => {
      const now = this.clock.now();
      const listId = job.canWritePrices
        ? await this.prices.defaultListIdTx(tx, ctx.businessId)
        : null;
      // F3.11c (V3): sayım yazılacaksa varsayılan depo parti boyunca `FOR SHARE` kilitli.
      const stockWarehouseId = batch.some((outcome) => outcome.write?.stockCount !== undefined)
        ? await this.stock.defaultWarehouseIdTx(tx, ctx.businessId, 'share')
        : null;
      const results: RowResult[] = [];
      for (const outcome of batch) {
        results.push(await this.applyRow(tx, ctx, outcome, { listId, stockWarehouseId }, now));
      }
      const last = batch.at(-1)?.row ?? CLAIMED;
      if (!(await this.repository.progressTx(tx, job.id, last, now))) throw new JobMovedOn();
      return results;
    });
  }

  private async applyRow(
    tx: Tx,
    ctx: JobContext,
    outcome: RowOutcome,
    targets: { readonly listId: string | null; readonly stockWarehouseId: string | null },
    now: Date,
  ): Promise<RowResult> {
    const { listId } = targets;
    const { row, sku } = outcome;
    const write = outcome.write;
    if (outcome.action === 'error' || write === undefined) {
      return { row, sku, result: 'error', issues: outcome.issues };
    }
    try {
      // Savepoint: reddedilen satırın yazdıkları geri alınır, parti sürer (K6).
      return await tx.transaction(async (sp) => {
        const written = await this.writer.writeTx(sp, ctx.businessId, write, now);
        if (!written.ok) throw new RowRejected({ column: written.column, code: written.code });
        if (write.price !== undefined) {
          if (listId === null) {
            throw new RowRejected({ column: 'price', code: 'no_default_price_list' });
          }
          if (written.unitPackagingId === null) {
            throw new RowRejected({ column: 'price', code: 'no_unit_packaging' });
          }
          const price = await this.priceWriter.setUnitPriceTx(sp, {
            sellerId: ctx.businessId,
            listId,
            packagingId: written.unitPackagingId,
            unitPrice: write.price,
            userId: ctx.userId,
            now,
          });
          // D2: aynı ambalaja aynı anda ikinci fiyat yazılamaz; satır sessizce "güncellendi" olmaz.
          if (price === 'conflict') {
            throw new RowRejected({ column: 'price', code: 'duplicate_in_file' });
          }
        }
        await this.applyStockColumn(
          sp,
          ctx,
          write,
          written.variantId,
          targets.stockWarehouseId,
          now,
        );
        return { row, sku, result: written.action, issues: outcome.issues };
      });
    } catch (error) {
      const issue: ImportRowIssue | undefined =
        error instanceof RowRejected
          ? error.issue
          : isImportSkuTaken(error)
            ? { column: 'sku', code: 'taken' }
            : undefined;
      if (issue === undefined) throw error;
      return { row, sku, result: 'error', issues: [...outcome.issues, issue] };
    }
  }

  /**
   * F3.11c (V3): ürün satırının stok sütunu; ürünle aynı savepoint'te (reddedilirse ürün yazımı da
   * geri alınır). `quantity` → varsayılan depoya sayım (elle sayımla aynı kod), `availability` →
   * var/yok işareti.
   */
  private async applyStockColumn(
    tx: Tx,
    ctx: JobContext,
    write: NonNullable<RowOutcome['write']>,
    variantId: string,
    warehouseId: string | null,
    now: Date,
  ): Promise<void> {
    if (write.available !== undefined) {
      await this.stock.setAvailabilityTx(tx, {
        sellerId: ctx.businessId,
        variantId,
        isAvailable: write.available,
        now,
      });
    }
    if (write.stockCount === undefined) return;
    if (warehouseId === null) {
      throw new RowRejected({ column: 'stock', code: 'no_default_warehouse' });
    }
    const counted = await this.stock.countTx(tx, {
      sellerId: ctx.businessId,
      warehouseId,
      variantId,
      counted: fromDecimalString(write.stockCount),
      userId: ctx.userId,
      now,
    });
    // `expectedOnHand` yok: `changed` olmaz; rezerve altı / arşivli satır reddedilir.
    const result = stockRowResult(0, null, counted);
    const issue = result.issues[0];
    if (result.result === 'error' && issue !== undefined) throw new RowRejected(issue);
  }

  /**
   * F3.7a (US-035 AC2): müşteri fiyatı satırları. Dosya yeniden okunur ve taze veriyle doğrulanır;
   * her parti bağlantıyı `FOR SHARE` ile yeniden denetler (bitti → `CONNECTION_INACTIVE`, önceki
   * partiler kalır). Fiyat `unit` ambalajına, `validFrom = now`.
   */
  private async applyCustomerPrices(
    ctx: JobContext,
    job: ImportJobRow,
    body: Buffer,
  ): Promise<ApplyOutcome> {
    const buyerId = job.buyerId;
    if (buyerId === null) return await this.fail(ctx, job.id, 'APPLY_FAILED');
    const read = await readImportFile(
      this.settings,
      ctx.businessId,
      body,
      CUSTOMER_PRICE_COLUMN_SPEC,
    );
    if (!read.ok) return await this.fail(ctx, job.id, 'APPLY_FAILED');
    const validation = await withTenantTx(ctx, (tx) =>
      validateCustomerPricesTx(
        tx,
        { catalog: this.catalog, prices: this.customerPrices },
        { sellerId: ctx.businessId, buyerId, rows: read.rows, now: this.clock.now() },
      ),
    );
    if (validation === null) return await this.fail(ctx, job.id, 'CONNECTION_INACTIVE');

    const results: RowResult[] = [];
    const outcomes = validation.outcomes;
    for (let start = 0; start < outcomes.length; start += APPLY_BATCH_SIZE) {
      const batch = outcomes.slice(start, start + APPLY_BATCH_SIZE);
      results.push(...(await this.applyCustomerPriceBatch(ctx, job, buyerId, batch)));
    }
    return await this.finish(ctx, job, results, []);
  }

  private async applyCustomerPriceBatch(
    ctx: JobContext,
    job: ImportJobRow,
    buyerId: string,
    batch: readonly CustomerPriceOutcome[],
  ): Promise<RowResult[]> {
    return await withTenantTx(ctx, async (tx) => {
      const now = this.clock.now();
      const connection = await this.customerPrices.connectionTx(
        tx,
        ctx.businessId,
        buyerId,
        'share',
      );
      if (connection === null) throw new ConnectionLost();
      const results: RowResult[] = [];
      const changes: PriceChange[] = [];
      for (const outcome of batch) {
        results.push(await this.applyCustomerPriceRow(tx, ctx, buyerId, outcome, now, changes));
      }
      // Müfettiş 30 not 2: elle yazımla aynı audit, parti başına (yarıda düşen iş de iz bırakır).
      if (changes.length > 0) {
        await this.audit.record(tx, {
          actor: { type: 'user', userId: ctx.userId },
          businessId: ctx.businessId,
          action: 'customer_price.set',
          targetType: 'customer_price',
          targetId: buyerId,
          before: {
            prices: changes.map((change) => ({
              packagingId: change.packagingId,
              unitPrice: change.previous,
            })),
          },
          after: {
            validFrom: now.toISOString(),
            count: changes.length,
            prices: changes.map((change) => ({
              packagingId: change.packagingId,
              unitPrice: change.unitPrice,
            })),
            importJobId: job.id,
          },
        });
      }
      const last = batch.at(-1)?.row ?? CLAIMED;
      if (!(await this.repository.progressTx(tx, job.id, last, now))) throw new JobMovedOn();
      return results;
    });
  }

  private async applyCustomerPriceRow(
    tx: Tx,
    ctx: JobContext,
    buyerId: string,
    outcome: CustomerPriceOutcome,
    now: Date,
    changes: PriceChange[],
  ): Promise<RowResult> {
    const { row, sku, packagingId, price } = outcome;
    if (outcome.action === 'error' || packagingId === undefined || price === undefined) {
      return { row, sku, result: 'error', issues: outcome.issues };
    }
    if (outcome.action === 'unchanged') {
      return { row, sku, result: 'unchanged', issues: outcome.issues };
    }
    try {
      // Savepoint: ambalaj doğrulamadan sonra silindiyse (FK) yalnız bu satır düşer.
      return await tx.transaction(async (sp) => {
        const written = await this.customerPrices.setTx(sp, {
          sellerId: ctx.businessId,
          buyerId,
          packagingId,
          unitPrice: price,
          userId: ctx.userId,
          now,
        });
        if (written.outcome === 'conflict') {
          throw new RowRejected({ column: 'price', code: 'duplicate_in_file' });
        }
        if (written.outcome === 'unchanged') {
          return {
            row,
            sku,
            result: 'unchanged' as const,
            issues: [{ column: 'price' as const, code: 'price_unchanged' as const }],
          };
        }
        changes.push({ packagingId, previous: written.previous, unitPrice: written.unitPrice });
        return { row, sku, result: outcome.action, issues: outcome.issues };
      });
    } catch (error) {
      // 0040 bekçisi: perakendeci bu arada arşivlendi; parti geri alınır, iş CONNECTION_INACTIVE.
      if (error instanceof CustomerPriceBuyerArchived) throw new ConnectionLost();
      const issue: ImportRowIssue | undefined =
        error instanceof RowRejected
          ? error.issue
          : isForeignKeyViolation(error)
            ? { column: 'sku', code: 'not_found' }
            : undefined;
      if (issue === undefined) throw error;
      return { row, sku, result: 'error', issues: [...outcome.issues, issue] };
    }
  }

  /**
   * F3.11c (K8, R35): stok sayımı satırları. Dosya yeniden okunur ve taze veriyle doğrulanır; her
   * parti depoyu `FOR SHARE` ile yeniden denetler (pasifleşti → `WAREHOUSE_INACTIVE`, önceki
   * partiler kalır). Satır yazımı elle sayımla aynı `StockService.countTx`: fark o anki stoktan,
   * S2 = B kontrolü satır kilidi altında yeniden.
   */
  private async applyStock(
    ctx: JobContext,
    job: ImportJobRow,
    body: Buffer,
  ): Promise<ApplyOutcome> {
    const warehouseId = job.warehouseId;
    if (warehouseId === null) return await this.fail(ctx, job.id, 'APPLY_FAILED');
    const read = await readImportFile(this.settings, ctx.businessId, body, STOCK_COLUMN_SPEC);
    if (!read.ok) return await this.fail(ctx, job.id, 'APPLY_FAILED');
    const validation = await withTenantTx(ctx, (tx) =>
      validateStockTx(
        tx,
        { catalog: this.catalog, stock: this.stock },
        {
          sellerId: ctx.businessId,
          warehouseId,
          rows: read.rows,
          currentStockColumn: read.columns.includes('current_stock'),
        },
      ),
    );
    if (validation === null) return await this.fail(ctx, job.id, 'WAREHOUSE_INACTIVE');

    const results: RowResult[] = [];
    const outcomes = validation.outcomes;
    for (let start = 0; start < outcomes.length; start += APPLY_BATCH_SIZE) {
      const batch = outcomes.slice(start, start + APPLY_BATCH_SIZE);
      results.push(...(await this.applyStockBatch(ctx, job, warehouseId, batch)));
    }
    return await this.finish(ctx, job, results, [], 'imports.stock_action');
  }

  private async applyStockBatch(
    ctx: JobContext,
    job: ImportJobRow,
    warehouseId: string,
    batch: readonly StockOutcome[],
  ): Promise<RowResult[]> {
    return await withTenantTx(ctx, async (tx) => {
      const now = this.clock.now();
      if (!(await this.stock.activeWarehouseTx(tx, ctx.businessId, warehouseId, 'share'))) {
        throw new WarehouseLost();
      }
      // K8: varyant kilitleri kimlik sırasıyla alınır (iki eşzamanlı içe aktarma kilitlenmez).
      const ordered = [...batch].sort((a, b) =>
        (a.variantId ?? '').localeCompare(b.variantId ?? ''),
      );
      const byRow = new Map<number, RowResult>();
      for (const outcome of ordered) {
        byRow.set(outcome.row, await this.applyStockRow(tx, ctx, warehouseId, outcome, now));
      }
      const last = batch.at(-1)?.row ?? CLAIMED;
      if (!(await this.repository.progressTx(tx, job.id, last, now))) throw new JobMovedOn();
      return batch.flatMap((outcome) => {
        const result = byRow.get(outcome.row);
        return result === undefined ? [] : [result];
      });
    });
  }

  private async applyStockRow(
    tx: Tx,
    ctx: JobContext,
    warehouseId: string,
    outcome: StockOutcome,
    now: Date,
  ): Promise<RowResult> {
    const { row, sku, variantId, counted } = outcome;
    if (outcome.action === 'error' || variantId === undefined || counted === undefined) {
      return { row, sku, result: 'error', issues: outcome.issues };
    }
    // Savepoint: satır yazımda reddedilirse yalnız o satır düşer.
    return await tx.transaction(async (sp) => {
      const written = await this.stock.countTx(sp, {
        sellerId: ctx.businessId,
        warehouseId,
        variantId,
        counted: fromDecimalString(counted),
        expectedOnHand:
          outcome.expected === undefined ? undefined : fromDecimalString(outcome.expected),
        userId: ctx.userId,
        now,
      });
      return stockRowResult(row, sku, written, outcome.issues);
    });
  }

  private async finish(
    ctx: JobContext,
    job: ImportJobRow,
    results: readonly RowResult[],
    notes: readonly ImportNote[],
    resultPrefix?: string,
  ): Promise<ApplyOutcome> {
    let insert = 0;
    let update = 0;
    let error = 0;
    let warning = 0;
    for (const result of results) {
      if (result.result === 'insert') insert++;
      else if (result.result === 'update') update++;
      else if (result.result === 'error') error++;
      // F3.7a: değişmeyen müşteri fiyatı yalnız uyarı sayısına girer.
      if (result.result !== 'error' && result.issues.length > 0) warning++;
    }
    const problemsMax = await this.settings.get('imports.preview_problems_max');
    const problems: ImportRowProblem[] = results
      .filter((result) => result.issues.length > 0)
      .slice(0, problemsMax)
      .map((result) => ({ row: result.row, sku: result.sku, issues: [...result.issues] }));
    const t = await translator(
      this.i18n,
      job.type === 'stock' ? [...RESULT_KEYS, ...STOCK_REPORT_KEYS] : RESULT_KEYS,
      job.locale,
    );
    const reportId = await this.files.storeGenerated(ctx, {
      purpose: 'import',
      contentType: XLSX_CONTENT_TYPE,
      body: await buildResultReport({
        t,
        results,
        notes,
        ...(resultPrefix === undefined ? {} : { resultPrefix }),
      }),
    });

    ImportJobStateMachine.assertTransition('applying', 'done');
    const moved = await withTenantTx(ctx, async (tx) => {
      const ok = await this.repository.transitionTx(
        tx,
        job.id,
        'applying',
        {
          status: 'done',
          stats: { insert, update, error, warning, notes: [...notes], problems },
          resultReportFileId: reportId,
        },
        this.clock.now(),
      );
      if (ok) {
        // K16: iş başına tek kayıt (ürün başına audit yok; yeni ürün `draft`).
        await this.audit.record(tx, {
          actor: { type: 'user', userId: ctx.userId },
          businessId: ctx.businessId,
          action: 'import.applied',
          targetType: 'import_job',
          targetId: job.id,
          before: null,
          after: {
            insert,
            update,
            error,
            ...(job.buyerId === null ? {} : { buyerId: job.buyerId, warning }),
            // F3.11c K10: stok işi depo ve değişmeyen satır sayısıyla (hareket başına audit yok).
            ...(job.warehouseId === null ? {} : { warehouseId: job.warehouseId, warning }),
          },
        });
      }
      return ok;
    });
    return moved ? 'done' : 'skipped';
  }

  private async fail(
    ctx: JobContext,
    jobId: string,
    failureCode: ImportFailureCode,
  ): Promise<ApplyOutcome> {
    ImportJobStateMachine.assertTransition('applying', 'failed');
    const moved = await withTenantTx(ctx, (tx) =>
      this.repository.transitionTx(
        tx,
        jobId,
        'applying',
        { status: 'failed', failureCode, stats: EMPTY_STATS },
        this.clock.now(),
      ),
    );
    return moved ? 'failed' : 'skipped';
  }
}
