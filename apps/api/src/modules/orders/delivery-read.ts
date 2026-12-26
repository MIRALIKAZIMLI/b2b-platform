// F5.1a okuma istisnası (Mimar E1; c4-component §3): `orders`, `delivery` modülünün tablosunu
// yalnız burada ve yalnız salt okuma SQL'iyle okur (TS içe aktarma yok; bağımlılık yönü
// `delivery → orders` korunur). İki kullanım: kargocunun `orders.view (assigned)` kapsamı (V1) ve
// sipariş liste/detayındaki `delivery` özeti (F5.2a: kanıt/deneme özeti ve kanıt fotoğrafı nesnesi;
// F5.5: dış kargo firması ve takip no; F5.3a: sipariş detayındaki son itiraz özeti ve fotoğrafı).
// Teslimat yazımı (iptal dahil, ADR-0025) yalnız `delivery` modülündedir.
import type {
  DeliveryProviderCode,
  DeliveryStatus,
  DeliverySummaryView,
  DisputeStatus,
  DisputeSummaryView,
  DisputeType,
} from '@b2b/shared';
import { type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { orders } from './orders.schema';

/** `delivery_courier_names` kimlik sınırı (22023); sayfa boyu (≤ 100) bunu aşmaz. */
export const DELIVERY_COURIER_NAMES_MAX = 100;

/** V1: kargocuya atanmış teslimatın siparişi (üyelik kimliğiyle). */
export function courierAssignedCondition(membershipId: string): SQL {
  return sql`exists (select 1 from deliveries d where d.order_id = ${orders.id} and d.courier_membership_id = ${membershipId})`;
}

/**
 * Siparişlerin teslimat özeti (yoksa haritada yok). Kargocu adları 100'lük parçalarla. F5.2a: teslim
 * anı, otomatik onay anı, deneme sayısı; V7 konum uyuşmazlığı ve mesafe yalnız toptancı bakışında
 * (`viewerBusinessId` teslimatın satıcısıysa). Ham konum hiç okunmaz.
 */
export async function deliverySummariesTx(
  tx: Tx,
  viewerBusinessId: string,
  orderIds: readonly string[],
): Promise<Map<string, DeliverySummaryView>> {
  const result = new Map<string, DeliverySummaryView>();
  if (orderIds.length === 0) return result;
  const rows = await tx.execute<{
    id: string;
    order_id: string;
    seller_id: string;
    provider: DeliveryProviderCode;
    carrier_name: string | null;
    tracking_no: string | null;
    status: DeliveryStatus;
    assigned_at: Date | string;
    departed_at: Date | string | null;
    delivered_at: Date | string | null;
    auto_confirm_at: Date | string | null;
    location_mismatch: boolean;
    attempt_count: number | string;
    distance_m: number | null;
  }>(
    sql`select d.id, d.order_id, d.seller_id, d.provider, d.carrier_name, d.tracking_no, d.status, d.assigned_at, d.departed_at,
               d.delivered_at, d.auto_confirm_at, d.location_mismatch,
               (select count(*) from delivery_attempts a where a.delivery_id = d.id) as attempt_count,
               (select p.distance_m from delivery_proofs p
                 where p.delivery_id = d.id and p.kind = 'courier_delivered') as distance_m
          from deliveries d
         where d.order_id = any(${`{${orderIds.join(',')}}`}::uuid[])`,
  );
  const names = await courierNamesTx(
    tx,
    rows.rows.map((row) => row.id),
  );
  for (const row of rows.rows) {
    const base: DeliverySummaryView = {
      id: row.id,
      provider: row.provider,
      status: row.status,
      courierName: names.get(row.id) ?? null,
      // F5.5 K1 = A: dış kargo firması ve takip no iki tarafa da döner.
      carrierName: row.carrier_name,
      trackingNo: row.tracking_no,
      assignedAt: iso(row.assigned_at),
      departedAt: isoOrNull(row.departed_at),
      deliveredAt: isoOrNull(row.delivered_at),
      autoConfirmAt: isoOrNull(row.auto_confirm_at),
      attemptCount: Number(row.attempt_count),
    };
    result.set(
      row.order_id,
      row.seller_id === viewerBusinessId
        ? { ...base, locationMismatch: row.location_mismatch, distanceM: row.distance_m }
        : base,
    );
  }
  return result;
}

/**
 * F5.2a (V7): teslim kanıtı fotoğrafının depo nesnesi (DEFINER `delivery_proof_file_ref`; yalnız
 * teslimatın taraflarına). Fotoğraf yoksa undefined.
 */
export async function deliveryProofFileTx(
  tx: Tx,
  deliveryId: string,
): Promise<{ bucket: 'public' | 'private'; objectKey: string } | undefined> {
  const rows = await tx.execute<{ bucket: 'public' | 'private'; object_key: string }>(
    sql`select bucket, object_key from delivery_proof_file_ref(${deliveryId}::uuid)`,
  );
  const row = rows.rows[0];
  return row === undefined ? undefined : { bucket: row.bucket, objectKey: row.object_key };
}

/**
 * F5.3a (US-048 AC2): siparişin son itirazı (taraflara RLS `disputes_party_select`). Fotoğraf
 * nesnesi perakendecinin dosyası olduğundan DEFINER `dispute_file_ref` ile; okuma adresi çağıranda.
 */
export async function disputeSummaryTx(
  tx: Tx,
  orderId: string,
): Promise<{
  readonly view: Omit<DisputeSummaryView, 'photoUrl'>;
  readonly photo: { bucket: 'public' | 'private'; objectKey: string } | undefined;
} | null> {
  const rows = await tx.execute<{
    id: string;
    type: DisputeType;
    description: string;
    status: DisputeStatus;
    created_at: Date | string;
    file_id: string | null;
    resolution_note: string | null;
    resolved_at: Date | string | null;
  }>(
    sql`select id, type, description, status, created_at, file_id, resolution_note, resolved_at
          from disputes
         where order_id = ${orderId} order by created_at desc, id desc limit 1`,
  );
  const row = rows.rows[0];
  if (row === undefined) return null;
  let photo: { bucket: 'public' | 'private'; objectKey: string } | undefined;
  if (row.file_id !== null) {
    const files = await tx.execute<{ bucket: 'public' | 'private'; object_key: string }>(
      sql`select bucket, object_key from dispute_file_ref(${orderId}::uuid)`,
    );
    const file = files.rows[0];
    photo = file === undefined ? undefined : { bucket: file.bucket, objectKey: file.object_key };
  }
  return {
    view: {
      id: row.id,
      type: row.type,
      description: row.description,
      status: row.status,
      openedAt: iso(row.created_at),
      resolutionNote: row.resolution_note,
      resolvedAt: isoOrNull(row.resolved_at),
    },
    photo,
  };
}

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function isoOrNull(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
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
