// Sipariş okuma kapsamı (F4.6a, R50; c4 §5 `orders.view`). Liste ve detay aynı kuralla okunur:
// listede görünmeyen sipariş detayda `404`. Kapsam servis katmanında; RLS yalnız taraf sınırını
// (satıcı veya alıcı) çizer, işletme içindeki kapsam buradadır. Bilinmeyen kapsam hiçbir şey görmez.
import type { OrderHistoryActor, OrderStatus, PermissionCode } from '@b2b/shared';
import type { TenantContext } from '../../core/tenant-context';
import { OrderStateMachine } from './order.state-machine';

export type OrderSide = 'seller' | 'buyer';

export type OrderScope =
  | { readonly side: 'seller'; readonly kind: 'all' }
  /**
   * Satış temsilcisi: bağlantısında temsilci olarak atandığı müşteriler (F2.14a); kargocu (F5.1a V1):
   * kendisine atanmış teslimatların siparişleri. İkisi VEYA ile (rol adına değil kapsama bakılır).
   */
  | { readonly side: 'seller'; readonly kind: 'assigned'; readonly membershipId: string }
  /** K1: karşılama deposu üyenin deposu olan siparişler (depo boş sipariş görünmez). */
  | { readonly side: 'seller'; readonly kind: 'warehouse'; readonly warehouseId: string }
  | { readonly side: 'buyer'; readonly kind: 'all' }
  | { readonly side: 'buyer'; readonly kind: 'branch'; readonly branchId: string }
  | { readonly side: OrderSide; readonly kind: 'none' };

/** İşletmenin bakışı (bağlantı listesiyle aynı kural): satıcı yeteneği varsa satıcı. */
export function orderSide(tenant: TenantContext): OrderSide {
  return tenant.capabilities.includes('seller') ? 'seller' : 'buyer';
}

/**
 * Siparişe erişim kapsamı. Varsayılan `orders.view`; F4.7 belge ucu aynı kuralı `documents.generate`
 * kapsamıyla kullanır (c4 §5: `all` / `branch` / `assigned`; `warehouse` bu izinde yok → `none`).
 */
export function orderScope(
  tenant: TenantContext,
  code: Extract<PermissionCode, 'orders.view' | 'documents.generate'> = 'orders.view',
): OrderScope {
  const side = orderSide(tenant);
  const scope = tenant.permissions.get(code);
  if (side === 'seller') {
    if (scope === 'all') return { side, kind: 'all' };
    if (scope === 'assigned') return { side, kind: 'assigned', membershipId: tenant.membershipId };
    if (scope === 'warehouse' && tenant.warehouseId !== null) {
      return { side, kind: 'warehouse', warehouseId: tenant.warehouseId };
    }
    return { side, kind: 'none' };
  }
  if (scope === 'all') return { side, kind: 'all' };
  if (scope === 'branch' && tenant.branchId !== null) {
    return { side, kind: 'branch', branchId: tenant.branchId };
  }
  return { side, kind: 'none' };
}

/**
 * Durum geçmişindeki taraf: kişisiz kayıt `system`; kişili kayıtta geçiş tablosundaki `system`
 * olmayan taraf (state-machines §3'te her geçişin tek kişi tarafı var). İlk kayıt (`→ submitted`)
 * perakendecinindir.
 */
export function historyActor(
  from: OrderStatus | null,
  to: OrderStatus,
  actorUserId: string | null,
): OrderHistoryActor {
  if (actorUserId === null) return 'system';
  if (from === null) return 'buyer';
  return OrderStateMachine.personActor(from, to) ?? 'system';
}
