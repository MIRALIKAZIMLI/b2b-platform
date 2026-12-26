// Teslimat yazımları ve okumaları (F5.1a). Kendi P tablosu RLS'iyle (satıcı yazar, taraflar okur);
// kargocu uygunluğu ve adları yalnız 0055 DEFINER'larıyla. Toptancı listesinin depo kapsamı siparişin
// karşılama deposundan (izinli yön `delivery → orders`).
import { Injectable } from '@nestjs/common';
import type { DeliveryProviderCode, DeliveryStatus } from '@b2b/shared';
import { and, asc, count, desc, eq, inArray, lt, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { orders } from '../orders';
import { deliveries, deliveryAttempts, deliveryProofs, disputes } from './delivery.schema';

export interface DeliveryRow {
  readonly id: string;
  readonly orderId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly provider: DeliveryProviderCode;
  readonly status: DeliveryStatus;
  readonly courierMembershipId: string | null;
  readonly assignedAt: Date;
  readonly departedAt: Date | null;
  readonly assignedBy: string | null;
  /** F5.2a bildirilen teslim anı (S9 = A vade başlangıcı). */
  readonly deliveredAt: Date | null;
  /** F5.3a: otomatik onay anı (sunucu kayıt anı + ayar). */
  readonly autoConfirmAt: Date | null;
}

/** F5.3a: otomatik onayı gelen sipariş (DEFINER `delivery_due_auto_confirms`). */
export interface DueAutoConfirmRow {
  readonly orderId: string;
  readonly sellerId: string;
  readonly buyerId: string;
}

/** F5.3a (K1 = A): hatırlatma talebi satırı (alıcı başına bir satır). */
export interface ConfirmReminderRow extends DueAutoConfirmRow {
  readonly userId: string;
  readonly hoursLeft: number;
}

export interface CourierRow {
  readonly membershipId: string;
  readonly userId: string;
  readonly fullName: string;
}

const deliveryColumns = {
  id: deliveries.id,
  orderId: deliveries.orderId,
  sellerId: deliveries.sellerId,
  buyerId: deliveries.buyerId,
  provider: sql<DeliveryProviderCode>`${deliveries.provider}`,
  status: sql<DeliveryStatus>`${deliveries.status}`,
  courierMembershipId: deliveries.courierMembershipId,
  assignedAt: deliveries.assignedAt,
  departedAt: deliveries.departedAt,
  assignedBy: deliveries.assignedBy,
  deliveredAt: deliveries.deliveredAt,
  autoConfirmAt: deliveries.autoConfirmAt,
};

@Injectable()
export class DeliveryRepository {
  /** Siparişin teslimatı `FOR UPDATE` (çağıran siparişi önce kilitledi: sipariş → teslimat). */
  async lockByOrderTx(tx: Tx, sellerId: string, orderId: string): Promise<DeliveryRow | undefined> {
    const rows = await tx
      .select(deliveryColumns)
      .from(deliveries)
      .where(and(eq(deliveries.orderId, orderId), eq(deliveries.sellerId, sellerId)))
      .for('update');
    return rows[0];
  }

  /** F5.3a: alıcının siparişinin teslimatı `FOR UPDATE` (çağıran siparişi önce kilitledi). */
  async lockByOrderForBuyerTx(
    tx: Tx,
    buyerId: string,
    orderId: string,
  ): Promise<DeliveryRow | undefined> {
    const rows = await tx
      .select(deliveryColumns)
      .from(deliveries)
      .where(and(eq(deliveries.orderId, orderId), eq(deliveries.buyerId, buyerId)))
      .for('update');
    return rows[0];
  }

  /** Kilitsiz okuma (yola çıkışta siparişi bulmak için; kilit sırası sipariş → teslimat). */
  async findTx(tx: Tx, sellerId: string, deliveryId: string): Promise<DeliveryRow | undefined> {
    const rows = await tx
      .select(deliveryColumns)
      .from(deliveries)
      .where(and(eq(deliveries.id, deliveryId), eq(deliveries.sellerId, sellerId)))
      .limit(1);
    return rows[0];
  }

  async insertTx(
    tx: Tx,
    input: {
      id: string;
      orderId: string;
      sellerId: string;
      buyerId: string;
      provider: DeliveryProviderCode;
      status: DeliveryStatus;
      courierMembershipId: string;
      assignedBy: string;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(deliveries).values({
      assignedBy: input.assignedBy,
      id: input.id,
      orderId: input.orderId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      provider: input.provider,
      status: input.status,
      courierMembershipId: input.courierMembershipId,
      assignedAt: input.now,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  /**
   * F5.5 (US-049 AC1): dış kargo teslimatı `in_transit` doğar (çıkış anı = atama anı; kargocu yok).
   * Firma ve takip no yalnız burada yazılır (UPDATE izni yok).
   */
  async insertManualTx(
    tx: Tx,
    input: {
      id: string;
      orderId: string;
      sellerId: string;
      buyerId: string;
      carrierName: string;
      trackingNo: string;
      assignedBy: string;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(deliveries).values({
      id: input.id,
      orderId: input.orderId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      provider: 'manual_carrier',
      status: 'in_transit',
      carrierName: input.carrierName,
      trackingNo: input.trackingNo,
      assignedBy: input.assignedBy,
      assignedAt: input.now,
      departedAt: input.now,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  /** V3: yalnız kargocu, atama anı ve atayan (guard yalnız bu kolonlara izin verir). */
  async reassignTx(
    tx: Tx,
    deliveryId: string,
    input: { courierMembershipId: string; assignedBy: string; now: Date },
  ): Promise<void> {
    await tx
      .update(deliveries)
      .set({
        courierMembershipId: input.courierMembershipId,
        assignedBy: input.assignedBy,
        assignedAt: input.now,
        updatedAt: input.now,
      })
      .where(eq(deliveries.id, deliveryId));
  }

  /** "Yola çıktım": `assigned → in_transit` + çıkış anı. */
  async departTx(tx: Tx, deliveryId: string, now: Date): Promise<void> {
    await tx
      .update(deliveries)
      .set({ status: 'in_transit', departedAt: now, updatedAt: now })
      .where(eq(deliveries.id, deliveryId));
  }

  /**
   * F5.2a "Teslim ettim": `in_transit → delivered_pending` + teslim anı, otomatik onay anı, konum
   * işareti (guard yalnız bu kolonlara izin verir; kanıt önce yazılır).
   */
  async markDeliveredTx(
    tx: Tx,
    deliveryId: string,
    input: {
      deliveredAt: Date;
      autoConfirmAt: Date;
      /** F5.3a (K1 = A): hatırlatma anı; otomatik onaydan önce değilse boş. */
      confirmReminderAt: Date | null;
      locationMismatch: boolean;
      now: Date;
    },
  ): Promise<void> {
    await tx
      .update(deliveries)
      .set({
        status: 'delivered_pending',
        deliveredAt: input.deliveredAt,
        autoConfirmAt: input.autoConfirmAt,
        confirmReminderAt: input.confirmReminderAt,
        locationMismatch: input.locationMismatch,
        updatedAt: input.now,
      })
      .where(eq(deliveries.id, deliveryId));
  }

  /**
   * F5.3a: perakendecinin onayı / itirazı ya da otomatik onay (`delivered_pending → confirmed |
   * disputed`; alıcı bağlamı, guard yalnız durum ve `updated_at` değişimine izin verir).
   */
  async settleTx(
    tx: Tx,
    deliveryId: string,
    status: 'confirmed' | 'disputed',
    now: Date,
  ): Promise<void> {
    await tx
      .update(deliveries)
      .set({ status, updatedAt: now })
      .where(eq(deliveries.id, deliveryId));
  }

  /** F5.3a (US-048 AC2): itiraz (🔒 açıklama yalnız tabloya; log/outbox/audit'e girmez). */
  async insertDisputeTx(
    tx: Tx,
    input: {
      id: string;
      deliveryId: string;
      orderId: string;
      sellerId: string;
      buyerId: string;
      type: string;
      description: string;
      fileId: string | null;
      openedBy: string;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(disputes).values({
      id: input.id,
      deliveryId: input.deliveryId,
      orderId: input.orderId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      type: input.type,
      description: input.description,
      fileId: input.fileId,
      status: 'open',
      openedBy: input.openedBy,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  /** F5.4: siparişin açık itirazı `FOR UPDATE` (kilit sırası sipariş → teslimat → itiraz). */
  async lockOpenDisputeTx(
    tx: Tx,
    sellerId: string,
    orderId: string,
  ): Promise<{ readonly id: string; readonly type: string } | undefined> {
    const rows = await tx
      .select({ id: disputes.id, type: disputes.type })
      .from(disputes)
      .where(
        and(
          eq(disputes.orderId, orderId),
          eq(disputes.sellerId, sellerId),
          eq(disputes.status, 'open'),
        ),
      )
      .for('update');
    return rows[0];
  }

  /** F5.4 (K1 = A): itiraz çözümü; 🔒 not yalnız tabloya (log/outbox/audit'e girmez). */
  async resolveDisputeTx(
    tx: Tx,
    disputeId: string,
    input: {
      readonly status: 'accepted' | 'rejected';
      readonly note: string;
      readonly resolvedBy: string;
      readonly now: Date;
    },
  ): Promise<void> {
    await tx
      .update(disputes)
      .set({
        status: input.status,
        resolutionNote: input.note,
        resolvedBy: input.resolvedBy,
        resolvedAt: input.now,
        updatedAt: input.now,
      })
      .where(eq(disputes.id, disputeId));
  }

  /** F5.4: `disputed → resolved` (satıcı; guard yalnız durum ve `updated_at`). */
  async markResolvedTx(tx: Tx, deliveryId: string, now: Date): Promise<void> {
    await tx
      .update(deliveries)
      .set({ status: 'resolved', updatedAt: now })
      .where(eq(deliveries.id, deliveryId));
  }

  /** F5.3a (US-048 AC3): süresi dolmuş, onay bekleyen siparişler (yalnız bağlamsız sistem işlemi). */
  async dueAutoConfirmsTx(
    tx: Tx,
    now: Date,
    limit: number,
    exclude: readonly string[],
  ): Promise<DueAutoConfirmRow[]> {
    const rows = await tx.execute<{ order_id: string; seller_id: string; buyer_id: string }>(
      sql`select order_id, seller_id, buyer_id
            from delivery_due_auto_confirms(${now.toISOString()}::timestamptz, ${limit}::integer,
                                            ${`{${exclude.join(',')}}`}::uuid[])`,
    );
    return rows.rows.map((row) => ({
      orderId: row.order_id,
      sellerId: row.seller_id,
      buyerId: row.buyer_id,
    }));
  }

  /**
   * F5.3a (K1 = A): zamanı gelen hatırlatmaları işaretler ve alıcılarıyla döner (tek işlemde bir kez;
   * çağıran aynı işlemde outbox'a yazar).
   */
  async claimConfirmRemindersTx(tx: Tx, now: Date, limit: number): Promise<ConfirmReminderRow[]> {
    const rows = await tx.execute<{
      order_id: string;
      seller_id: string;
      buyer_id: string;
      user_id: string;
      hours_left: number | string;
    }>(
      sql`select order_id, seller_id, buyer_id, user_id, hours_left
            from delivery_claim_confirm_reminders(${now.toISOString()}::timestamptz, ${limit}::integer)`,
    );
    return rows.rows.map((row) => ({
      orderId: row.order_id,
      sellerId: row.seller_id,
      buyerId: row.buyer_id,
      userId: row.user_id,
      hoursLeft: Number(row.hours_left),
    }));
  }

  /** F5.2a (S2 = B): sipariş iptaliyle teslimat `cancelled` (yalnız durum). */
  async cancelTx(tx: Tx, deliveryId: string, now: Date): Promise<void> {
    await tx
      .update(deliveries)
      .set({ status: 'cancelled', updatedAt: now })
      .where(eq(deliveries.id, deliveryId));
  }

  /** F5.2a teslim kanıtı (🔒 konum yalnız tabloya; log/outbox/audit'e girmez). */
  async insertProofTx(
    tx: Tx,
    input: {
      id: string;
      deliveryId: string;
      sellerId: string;
      buyerId: string;
      /** F5.5 (E1): dış kargoda toptancının kaydı `seller_delivered` (dosya/konum boş). */
      kind?: 'courier_delivered' | 'seller_delivered';
      fileId: string | null;
      geoLat: string | null;
      geoLng: string | null;
      distanceM: number | null;
      userId: string;
      reportedAt: Date;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(deliveryProofs).values({
      id: input.id,
      deliveryId: input.deliveryId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      kind: input.kind ?? 'courier_delivered',
      fileId: input.fileId,
      geoLat: input.geoLat,
      geoLng: input.geoLng,
      distanceM: input.distanceM,
      userId: input.userId,
      reportedAt: input.reportedAt,
      createdAt: input.now,
    });
  }

  /** F5.2a "teslim edilemedi" denemesi (yalnız ekleme). */
  async insertAttemptTx(
    tx: Tx,
    input: {
      id: string;
      deliveryId: string;
      sellerId: string;
      buyerId: string;
      reason: string;
      note: string | null;
      geoLat: string | null;
      geoLng: string | null;
      userId: string;
      now: Date;
    },
  ): Promise<void> {
    await tx.insert(deliveryAttempts).values({
      id: input.id,
      deliveryId: input.deliveryId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      reason: input.reason,
      note: input.note,
      geoLat: input.geoLat,
      geoLng: input.geoLng,
      userId: input.userId,
      createdAt: input.now,
    });
  }

  async attemptCountTx(tx: Tx, deliveryId: string): Promise<number> {
    const rows = await tx
      .select({ value: count() })
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, deliveryId));
    return rows[0]?.value ?? 0;
  }

  /** V13: "teslim edilemedi" alıcıları (DEFINER `delivery_failed_recipients`). */
  async failedRecipientsTx(tx: Tx, deliveryId: string): Promise<string[]> {
    const rows = await tx.execute<{ user_id: string }>(
      sql`select user_id from delivery_failed_recipients(${deliveryId}::uuid)`,
    );
    return rows.rows.map((row) => row.user_id);
  }

  /**
   * F5.4 (#129 b, Mimar E4): alıcı bağlamında toptancı personeline bildirim. DEFINER
   * `delivery_notify_seller_staff` alıcıları DB'de çözer ve outbox'a yazar; kimlik uygulamaya dönmez.
   */
  async notifySellerStaffTx(
    tx: Tx,
    deliveryId: string,
    type: 'order.delivered' | 'order.disputed',
    code: string,
  ): Promise<void> {
    await tx.execute(
      sql`select delivery_notify_seller_staff(${deliveryId}::uuid, ${type}::text, ${code}::text)`,
    );
  }

  /**
   * US-046 AC3 (Müfettiş #122 N1): kargocuya atanmış, verilen durumlardaki teslimatlar; atama sırası
   * (en eski önce, eşitlikte id). İmleç son satırın kimliği; o satırın (atama anı, id) çiftinden sonrası.
   */
  async listMineTx(
    tx: Tx,
    input: {
      sellerId: string;
      membershipId: string;
      statuses: readonly DeliveryStatus[];
      cursor?: string | undefined;
      limit: number;
    },
  ): Promise<DeliveryRow[]> {
    const conditions: SQL[] = [
      eq(deliveries.sellerId, input.sellerId),
      eq(deliveries.courierMembershipId, input.membershipId),
      inArray(deliveries.status, [...input.statuses]),
    ];
    if (input.cursor !== undefined) {
      conditions.push(
        sql`(${deliveries.assignedAt}, ${deliveries.id}) > (select c.assigned_at, c.id from deliveries c where c.id = ${input.cursor}::uuid)`,
      );
    }
    return await tx
      .select(deliveryColumns)
      .from(deliveries)
      .where(and(...conditions))
      .orderBy(asc(deliveries.assignedAt), asc(deliveries.id))
      .limit(input.limit);
  }

  /** Toptancı teslimat listesi; `warehouseId` doluysa yalnız o deponun siparişleri. */
  async listSellerTx(
    tx: Tx,
    input: {
      sellerId: string;
      warehouseId?: string | undefined;
      status?: DeliveryStatus | undefined;
      courierMembershipId?: string | undefined;
      cursor?: string | undefined;
      limit: number;
    },
  ): Promise<DeliveryRow[]> {
    const conditions: SQL[] = [eq(deliveries.sellerId, input.sellerId)];
    if (input.warehouseId !== undefined) {
      conditions.push(
        inArray(
          deliveries.orderId,
          tx
            .select({ id: orders.id })
            .from(orders)
            .where(
              and(
                eq(orders.sellerId, input.sellerId),
                eq(orders.fulfillmentWarehouseId, input.warehouseId),
              ),
            ),
        ),
      );
    }
    if (input.status !== undefined) conditions.push(eq(deliveries.status, input.status));
    if (input.courierMembershipId !== undefined) {
      conditions.push(eq(deliveries.courierMembershipId, input.courierMembershipId));
    }
    if (input.cursor !== undefined) conditions.push(lt(deliveries.id, input.cursor));
    return await tx
      .select(deliveryColumns)
      .from(deliveries)
      .where(and(...conditions))
      .orderBy(desc(deliveries.id))
      .limit(input.limit);
  }

  /** V2: üyelik toptancının uygun kargocusuysa kullanıcı kimliği (DEFINER `delivery_courier_user`). */
  async courierUserTx(tx: Tx, sellerId: string, membershipId: string): Promise<string | null> {
    const rows = await tx.execute<{ user_id: string | null }>(
      sql`select delivery_courier_user(${sellerId}::uuid, ${membershipId}::uuid) as user_id`,
    );
    return rows.rows[0]?.user_id ?? null;
  }

  /** E2: çağıran toptancının atanabilir kargocuları (ad; telefon yok). */
  async couriersTx(tx: Tx): Promise<CourierRow[]> {
    const rows = await tx.execute<{ membership_id: string; user_id: string; full_name: string }>(
      sql`select membership_id, user_id, full_name from delivery_couriers()`,
    );
    return rows.rows.map((row) => ({
      membershipId: row.membership_id,
      userId: row.user_id,
      fullName: row.full_name,
    }));
  }
}
