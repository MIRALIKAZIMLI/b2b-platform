// Şube indirimi (F3.8; US-036 AC2, D3, ADR-0019; kullanıcı kararları S1–S5 = A). Kural bir şubeye,
// tüm ürünler / bir marka / bir kategori (alt kategoriler dahil) için yüzde indirim verir; perakendecinin
// fiyatında kademeden sonra uygulanır ve ayrı alan olarak döner (`branchDiscountPercent`). Yazım plan
// hakkı + aktif bağlantı + aktif şube ister (`BranchPricingService.writableTx`); kaldırma istemez (S5).
import { Inject, Injectable } from '@nestjs/common';
import {
  type BranchDiscountCreate,
  type BranchDiscountPage,
  type BranchDiscountsQuery,
  branchDiscountState,
  type BranchDiscountUpdate,
  type BranchDiscountView,
} from '@b2b/shared';
import { type AuditRecorder, type AuditRequestContext, AuditService } from '../../core/audit';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { fromDecimalString, LINE_TOTAL_SCALE, toDecimalString } from '../../core/money';
import type { TenantContext } from '../../core/tenant-context';
import {
  BranchDiscountDuplicate,
  type BranchDiscountRow,
  BranchDiscountsRepository,
} from './branch-discounts.repository';
import { BranchPricingService } from './branch-pricing.service';
import { CustomerPriceBuyerArchived } from './customer-prices.repository';
import { PriceListsRepository } from './price-lists.repository';
import { isFutureDay, localMidnight, nextDay } from './valid-from';

function percentText(value: string): string {
  return toDecimalString(fromDecimalString(value), LINE_TOTAL_SCALE);
}

@Injectable()
export class BranchDiscountsService {
  constructor(
    @Inject(BranchDiscountsRepository) private readonly repository: BranchDiscountsRepository,
    @Inject(BranchPricingService) private readonly branches: BranchPricingService,
    @Inject(PriceListsRepository) private readonly lists: PriceListsRepository,
    @Inject(AuditService) private readonly audit: AuditRecorder,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
  ) {}

  /** `GET /branch-discounts`: aktif bağlantı (aksi 404); temsilci yalnız atandığı müşteri. */
  async list(tenant: TenantContext, query: BranchDiscountsQuery): Promise<BranchDiscountPage> {
    return await withTenantTx(tenant, async (tx) => {
      await this.branches.viewableConnectionTx(tx, tenant, query.buyerId);
      const rows = await this.repository.listTx(
        tx,
        tenant.businessId,
        query.buyerId,
        query.branchId,
      );
      const now = this.clock.now();
      return { items: rows.map((row) => this.view(row, now)) };
    });
  }

  /**
   * `POST /branch-discounts` (US-036 AC2). Ön koşullar `writableTx`; marka/kategori aktif olmalı
   * (`422`); başlangıç günü verilirse yarın veya sonrası (`must_be_future_day`), bitiş günü dahil ve
   * başlangıçtan önce olamaz (`before_valid_from`); aynı şube + hedef ikinci kez `422 duplicate`.
   */
  async create(
    tenant: TenantContext,
    input: BranchDiscountCreate,
    context: AuditRequestContext,
  ): Promise<BranchDiscountView> {
    return await withTenantTx(tenant, async (tx) => {
      const sellerId = tenant.businessId;
      await this.branches.writableTx(tx, tenant, input.buyerId, input.branchId);
      if (
        input.brandId !== undefined &&
        !(await this.repository.brandActiveTx(tx, input.brandId))
      ) {
        throw new DomainError('VALIDATION_FAILED', { brandId: ['not_found'] });
      }
      if (
        input.categoryId !== undefined &&
        !(await this.repository.categoryActiveTx(tx, input.categoryId))
      ) {
        throw new DomainError('VALIDATION_FAILED', { categoryId: ['not_found'] });
      }
      const timezone = await this.timezoneTx(tx, sellerId);
      const now = this.clock.now();
      let validFrom = now;
      if (input.validFrom !== undefined) {
        if (!isFutureDay(input.validFrom, now, timezone)) {
          throw new DomainError('VALIDATION_FAILED', { validFrom: ['must_be_future_day'] });
        }
        validFrom = localMidnight(input.validFrom, timezone);
      }
      const validTo = this.endOf(input.validTo, timezone, validFrom);

      const id = this.ids.next();
      try {
        await this.repository.insertTx(tx, {
          id,
          sellerId,
          buyerId: input.buyerId,
          branchId: input.branchId,
          target: input.target,
          brandId: input.brandId ?? null,
          categoryId: input.categoryId ?? null,
          percent: percentText(input.percent),
          validFrom,
          validTo,
          createdAt: now,
          createdBy: tenant.userId,
          updatedAt: now,
        });
      } catch (error) {
        if (error instanceof BranchDiscountDuplicate) {
          throw new DomainError('VALIDATION_FAILED', { target: ['duplicate'] });
        }
        if (error instanceof CustomerPriceBuyerArchived) throw new DomainError('NOT_FOUND');
        throw error;
      }
      const row = await this.repository.findTx(tx, sellerId, id);
      if (row === undefined) throw new Error('branch_discounts: eklenen satır okunamadı');
      const view = this.view(row, now);
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: sellerId,
        action: 'branch_discount.created',
        targetType: 'branch_discount',
        targetId: id,
        before: null,
        after: this.snapshot(row),
        context,
      });
      return view;
    });
  }

  /**
   * `PATCH /branch-discounts/{id}`: yalnız yüzde ve bitiş günü. Yazım ön koşulları ekleme ile aynı
   * (S5 = A: plan hakkı yoksa değiştirilemez). Başka satıcının kuralı 404.
   */
  async update(
    tenant: TenantContext,
    id: string,
    input: BranchDiscountUpdate,
    context: AuditRequestContext,
  ): Promise<BranchDiscountView> {
    return await withTenantTx(tenant, async (tx) => {
      const sellerId = tenant.businessId;
      const existing = await this.repository.findTx(tx, sellerId, id);
      if (existing === undefined) throw new DomainError('NOT_FOUND');
      await this.branches.writableTx(tx, tenant, existing.buyerId, existing.branchId);
      const before = await this.repository.findTx(tx, sellerId, id, true);
      if (before === undefined) throw new DomainError('NOT_FOUND');
      const now = this.clock.now();
      const timezone = await this.timezoneTx(tx, sellerId);
      await this.repository.updateTx(tx, sellerId, id, {
        ...(input.percent === undefined ? {} : { percent: percentText(input.percent) }),
        ...(input.validTo === undefined
          ? {}
          : { validTo: this.endOf(input.validTo, timezone, before.validFrom) }),
        updatedAt: now,
      });
      const after = await this.repository.findTx(tx, sellerId, id);
      if (after === undefined) throw new DomainError('NOT_FOUND');
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: sellerId,
        action: 'branch_discount.updated',
        targetType: 'branch_discount',
        targetId: id,
        before: this.snapshot(before),
        after: this.snapshot(after),
        context,
      });
      return this.view(after, now);
    });
  }

  /** `DELETE /branch-discounts/{id}`: bağlantı ve plan hakkı aranmaz (S5 = A); yoksa 404. */
  async remove(
    tenant: TenantContext,
    id: string,
    context: AuditRequestContext,
  ): Promise<{ id: string }> {
    return await withTenantTx(tenant, async (tx) => {
      const sellerId = tenant.businessId;
      const before = await this.repository.findTx(tx, sellerId, id, true);
      if (before === undefined) throw new DomainError('NOT_FOUND');
      await this.repository.deleteTx(tx, sellerId, id);
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: sellerId,
        action: 'branch_discount.removed',
        targetType: 'branch_discount',
        targetId: id,
        before: this.snapshot(before),
        after: null,
        context,
      });
      return { id };
    });
  }

  /**
   * Bitiş günü (dahil) → hariç sınır: ertesi gün 00:00 (toptancının saat dilimi). `null` = süresiz.
   * Sınır başlangıçtan sonra olmalı (aksi `422 before_valid_from`).
   */
  private endOf(day: string | null | undefined, timezone: string, validFrom: Date): Date | null {
    if (day === undefined || day === null) return null;
    const end = localMidnight(nextDay(day), timezone);
    if (end.getTime() <= validFrom.getTime()) {
      throw new DomainError('VALIDATION_FAILED', { validTo: ['before_valid_from'] });
    }
    return end;
  }

  private async timezoneTx(tx: Tx, sellerId: string): Promise<string> {
    const seller = await this.lists.sellerContextTx(tx, sellerId);
    if (seller === undefined) throw new DomainError('NOT_FOUND');
    return seller.timezone;
  }

  private snapshot(row: BranchDiscountRow) {
    return {
      buyerId: row.buyerId,
      branchId: row.branchId,
      target: row.target,
      brandId: row.brandId,
      categoryId: row.categoryId,
      percent: row.percent,
      validFrom: row.validFrom.toISOString(),
      validTo: row.validTo?.toISOString() ?? null,
    };
  }

  private view(row: BranchDiscountRow, now: Date): BranchDiscountView {
    return {
      id: row.id,
      buyerId: row.buyerId,
      branchId: row.branchId,
      target: row.target,
      brandId: row.brandId,
      brandName: row.brandName,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      percent: percentText(row.percent),
      validFrom: row.validFrom.toISOString(),
      validTo: row.validTo?.toISOString() ?? null,
      state: branchDiscountState(row.validFrom, row.validTo, now),
    };
  }
}
