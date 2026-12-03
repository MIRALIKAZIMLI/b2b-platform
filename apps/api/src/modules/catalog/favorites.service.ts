// Favoriler (F3.14, US-045 AC2). Favori kullanıcıya özeldir; yalnız çağırana görünen ürüne eklenir
// (görünmeyen veya olmayan ürün aynı `404`, varlık sızmaz; R26). Çıkarma her zaman `204` (zaten yoksa
// da). Bağlantı bitince satır kalır, liste görünürlükten geçtiği için görünmez (S1 = A). Sınır yok (S2 = A).
import { Inject, Injectable } from '@nestjs/common';
import { withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import type { TenantContext } from '../../core/tenant-context';
import { FavoritesRepository } from './favorites.repository';

@Injectable()
export class FavoritesService {
  constructor(@Inject(FavoritesRepository) private readonly repository: FavoritesRepository) {}

  async add(tenant: TenantContext, productId: string): Promise<void> {
    await withTenantTx(tenant, async (tx) => {
      if (!(await this.repository.productVisibleTx(tx, productId))) {
        throw new DomainError('NOT_FOUND');
      }
      await this.repository.addTx(tx, tenant.businessId, tenant.userId, productId);
    });
  }

  async remove(tenant: TenantContext, productId: string): Promise<void> {
    await withTenantTx(tenant, async (tx) => {
      await this.repository.removeTx(tx, tenant.businessId, tenant.userId, productId);
    });
  }
}
