// F5.1a okuma istisnası (Mimar E1; c4-component §3): `orders`, `delivery` modülünün tablosunu
// yalnız burada ve yalnız salt okuma SQL'iyle okur (TS içe aktarma yok; bağımlılık yönü
// `delivery → orders` korunur). İki kullanım: kargocunun `orders.view (assigned)` kapsamı (V1) ve
// sipariş liste/detayındaki `delivery` özeti. Teslimat yazımı yalnız `delivery` modülündedir.
import type { DeliveryProviderCode, DeliveryStatus, DeliverySummaryView } from '@b2b/shared';
import { type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { orders } from './orders.schema';

/** `delivery_courier_names` kimlik sınırı (22023); sayfa boyu (≤ 100) bunu aşmaz. */
export const DELIVERY_COURIER_NAMES_MAX = 100;

/** V1: kargocuya atanmış teslimatın siparişi (üyelik kimliğiyle). */
export function courierAssignedCondition(membershipId: string): SQL {
  return sql`exists (select 1 from deliveries d where d.order_id = ${orders.id} and d.courier_membership_id = ${membershipId})`;
}

/** Siparişlerin teslimat özeti (yoksa haritada yok). Kargocu adları 100'lük parçalarla. */
export async function deliverySummariesTx(
  tx: Tx,
  orderIds: readonly string[],
): Promise<Map<string, DeliverySummaryView>> {
  const result = new Map<string, DeliverySummaryView>();
  if (orderIds.length === 0) return result;
  const rows = await tx.execute<{
    id: string;
    order_id: string;
    provider: DeliveryProviderCode;
    status: DeliveryStatus;
    assigned_at: Date | string;
    departed_at: Date | string | null;
  }>(
    sql`select id, order_id, provider, status, assigned_at, departed_at from deliveries
         where order_id = any(${`{${orderIds.join(',')}}`}::uuid[])`,
  );
  const names = await courierNamesTx(
    tx,
    rows.rows.map((row) => row.id),
  );
  for (const row of rows.rows) {
    result.set(row.order_id, {
      id: row.id,
      provider: row.provider,
      status: row.status,
      courierName: names.get(row.id) ?? null,
      assignedAt: new Date(row.assigned_at).toISOString(),
      departedAt: row.departed_at === null ? null : new Date(row.departed_at).toISOString(),
    });
  }
  return result;
}

/** Teslimat kimliği → kargocu adı (DEFINER `delivery_courier_names`; yalnız taraflara). */
export async function courierNamesTx(
  tx: Tx,
  deliveryIds: readonly string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (let start = 0; start < deliveryIds.length; start += DELIVERY_COURIER_NAMES_MAX) {
    const chunk = deliveryIds.slice(start, start + DELIVERY_COURIER_NAMES_MAX);
    const rows = await tx.execute<{ delivery_id: string; full_name: string }>(
      sql`select delivery_id, full_name from delivery_courier_names(${`{${chunk.join(',')}}`}::uuid[])`,
    );
    for (const row of rows.rows) result.set(row.delivery_id, row.full_name);
  }
  return result;
}
