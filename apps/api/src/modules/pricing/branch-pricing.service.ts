// Şube fiyatlandırması ortak kuralları (F3.8; US-036, R31; kullanıcı kararları S3 = A, S5 = A).
// Toptancı perakendecinin şubelerini yalnız D fonksiyonuyla ve yalnız aktif bağlantıda okur. Yazım
// (şube fiyatı, şube indirimi) plan hakkı `feature.branch_pricing` ister; okuma ve kaldırma istemez
// (S5 = A: hak kaybında var olanlar çalışır ve temizlenebilir).
import { Inject, Injectable } from '@nestjs/common';
import type { BranchPricingQuery, BranchPricingView } from '@b2b/shared';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import type { TenantContext } from '../../core/tenant-context';
import { EntitlementService } from '../billing';
import {
  type BuyerBranchRow,
  type BuyerConnection,
  CustomerPricesRepository,
} from './customer-prices.repository';

@Injectable()
export class BranchPricingService {
  constructor(
    @Inject(CustomerPricesRepository) private readonly repository: CustomerPricesRepository,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  /**
   * `GET /branch-pricing` (R31): aktif bağlantılı perakendecinin şubeleri (ad, bölge, durum), bağlantıda
   * şube fiyatının açık olup olmadığı ve plan hakkı. Bağlantı yoksa 404; `assigned` kapsamlı üye
   * (temsilci) yalnız kendisine atanmış müşteriyi görür (404).
   */
  async summary(tenant: TenantContext, query: BranchPricingQuery): Promise<BranchPricingView> {
    return await withTenantTx(tenant, async (tx) => {
      const connection = await this.viewableConnectionTx(tx, tenant, query.buyerId);
      const branches = await this.repository.buyerBranchesTx(tx, query.buyerId);
      return {
        branchPricingEnabled: connection.branchPricingEnabled,
        entitled: await this.entitlements.isEnabled(
          'feature.branch_pricing',
          tenant.businessId,
          tx,
        ),
        branches: branches.map((branch) => ({ ...branch })),
      };
    });
  }

  /** Okuma: aktif bağlantı (aksi 404) ve temsilci kapsamı (`pricing.view` `assigned`). */
  async viewableConnectionTx(
    tx: Tx,
    tenant: TenantContext,
    buyerId: string,
  ): Promise<BuyerConnection> {
    const connection = await this.repository.activeConnectionTx(tx, tenant.businessId, buyerId);
    if (connection === undefined) throw new DomainError('NOT_FOUND');
    if (
      tenant.permissions.get('pricing.view') === 'assigned' &&
      connection.salesRepMembershipId !== tenant.membershipId
    ) {
      throw new DomainError('NOT_FOUND');
    }
    return connection;
  }

  /** Perakendecinin şubesi (herhangi durumda; bağlantı yoksa boş liste → `undefined`). */
  async branchTx(tx: Tx, buyerId: string, branchId: string): Promise<BuyerBranchRow | undefined> {
    const branches = await this.repository.buyerBranchesTx(tx, buyerId);
    return branches.find((branch) => branch.id === branchId);
  }

  /**
   * Yazım ön koşulları (sıra: plan hakkı → aktif bağlantı `FOR SHARE` → şube aktif ve perakendecinin).
   * Hak yoksa `403 ENTITLEMENT_LIMIT_REACHED`; bağlantı yoksa 404; şube yoksa veya pasifse `422`
   * (`branchId: [not_found | inactive]`, V4).
   */
  async writableTx(
    tx: Tx,
    tenant: TenantContext,
    buyerId: string,
    branchId: string,
  ): Promise<BuyerConnection> {
    if (!(await this.entitlements.isEnabled('feature.branch_pricing', tenant.businessId, tx))) {
      throw new DomainError('ENTITLEMENT_LIMIT_REACHED', { key: 'feature.branch_pricing' });
    }
    const connection = await this.repository.activeConnectionTx(
      tx,
      tenant.businessId,
      buyerId,
      'share',
    );
    if (connection === undefined) throw new DomainError('NOT_FOUND');
    const branch = await this.branchTx(tx, buyerId, branchId);
    if (branch === undefined)
      throw new DomainError('VALIDATION_FAILED', { branchId: ['not_found'] });
    if (branch.status !== 'active') {
      throw new DomainError('VALIDATION_FAILED', { branchId: ['inactive'] });
    }
    return connection;
  }
}
