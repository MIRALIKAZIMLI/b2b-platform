// Tahsilat ve kargocu nakdi okuma/yazımları (F5.7a). `payments` P tablosu (alıcı RLS'te yalnız
// `posted`), `courier_cash` satıcının T tablosu. Karar ve teslim alma satır kilidiyle (`FOR UPDATE`;
// `app_user`'ın kolon düzeyinde UPDATE izni var). Temsilci kapsamı cari ile aynı tek kural
// (`assignedCondition`: çiftin son bağlantısındaki temsilci). İnceleyici alıcıları satıcı bağlamında
// `memberships` + `role_permissions` (T) üzerinden (Mimar E6; DEFINER yok).
import { Injectable } from '@nestjs/common';
import type { CourierCashStatus, PaymentMethod, PaymentStatus } from '@b2b/shared';
import { type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { assignedCondition } from './ledger.repository';
import { courierCash, payments } from './payments.schema';

export interface PaymentRow {
  readonly id: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currencyCode: string;
  readonly amount: string;
  readonly method: PaymentMethod;
  readonly status: PaymentStatus;
  readonly receivedAt: Date;
  readonly deliveryId: string | null;
  readonly enteredByUserId: string;
  /** F5.7b (Mimar E2): girenin adı; yalnız satıcı bağlamında okunur (users RLS: aktif üye). */
  readonly enteredByName: string | null;
  readonly reviewedByUserId: string | null;
  readonly reviewedAt: Date | null;
  readonly note: string | null;
  readonly reviewNote: string | null;
  readonly ledgerEntryId: string | null;
  readonly createdAt: Date;
}

export interface PaymentInsert {
  readonly id: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currencyCode: string;
  readonly amount: string;
  readonly method: PaymentMethod;
  readonly status: 'posted' | 'pending_review';
  readonly receivedAt: Date;
  readonly enteredByUserId: string;
  readonly deliveryId: string | null;
  readonly note: string | null;
  readonly now: Date;
}

export interface CourierCashRow {
  readonly id: string;
  readonly sellerId: string;
  readonly paymentId: string;
  readonly deliveryId: string;
  readonly buyerId: string;
  readonly courierMembershipId: string;
  /** F5.7b (Mimar E3): kargocunun adı (aynı kiracının üyelik + kullanıcı satırı; çıkarılmışsa boş). */
  readonly courierName: string | null;
  readonly currencyCode: string;
  readonly amount: string;
  readonly status: CourierCashStatus;
  readonly handedOverAt: Date | null;
  readonly confirmedBy: string | null;
  readonly createdAt: Date;
}

/** Ödeme listesi kapsamı: satıcı `all` / `assigned` (temsilci), alıcı (RLS: yalnız `posted`). */
export type PaymentListScope =
  | { readonly side: 'seller'; readonly kind: 'all' }
  | { readonly side: 'seller'; readonly kind: 'assigned'; readonly membershipId: string }
  | { readonly side: 'buyer' };

interface PaymentSqlRow extends Record<string, unknown> {
  id: string;
  seller_id: string;
  buyer_id: string;
  currency_code: string;
  amount: string;
  method: PaymentMethod;
  status: PaymentStatus;
  received_at: string | Date;
  delivery_id: string | null;
  entered_by_user_id: string;
  entered_by_name: string | null;
  reviewed_by_user_id: string | null;
  reviewed_at: string | Date | null;
  note: string | null;
  review_note: string | null;
  ledger_entry_id: string | null;
  created_at: string | Date;
}

interface CourierCashSqlRow extends Record<string, unknown> {
  id: string;
  seller_id: string;
  payment_id: string;
  delivery_id: string;
  buyer_id: string;
  courier_membership_id: string;
  courier_name?: string | null;
  currency_code: string;
  amount: string;
  status: CourierCashStatus;
  handed_over_at: string | Date | null;
  confirmed_by: string | null;
  created_at: string | Date;
}

const date = (value: string | Date): Date => (value instanceof Date ? value : new Date(value));
const dateOrNull = (value: string | Date | null): Date | null =>
  value === null ? null : date(value);

function paymentRow(row: PaymentSqlRow): PaymentRow {
  return {
    id: row.id,
    sellerId: row.seller_id,
    buyerId: row.buyer_id,
    currencyCode: row.currency_code,
    amount: row.amount,
    method: row.method,
    status: row.status,
    receivedAt: date(row.received_at),
    deliveryId: row.delivery_id,
    enteredByUserId: row.entered_by_user_id,
    enteredByName: row.entered_by_name,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewedAt: dateOrNull(row.reviewed_at),
    note: row.note,
    reviewNote: row.review_note,
    ledgerEntryId: row.ledger_entry_id,
    createdAt: date(row.created_at),
  };
}

function courierCashRow(row: CourierCashSqlRow): CourierCashRow {
  return {
    id: row.id,
    sellerId: row.seller_id,
    paymentId: row.payment_id,
    deliveryId: row.delivery_id,
    buyerId: row.buyer_id,
    courierMembershipId: row.courier_membership_id,
    courierName: row.courier_name ?? null,
    currencyCode: row.currency_code,
    amount: row.amount,
    status: row.status,
    handedOverAt: dateOrNull(row.handed_over_at),
    confirmedBy: row.confirmed_by,
    createdAt: date(row.created_at),
  };
}

const PAYMENT_SELECT = sql`select p.id, p.seller_id, p.buyer_id, p.currency_code, p.amount, p.method,
         p.status, p.received_at, p.delivery_id, p.entered_by_user_id, p.reviewed_by_user_id,
         p.reviewed_at, p.note, p.review_note, p.created_at,
         (select u.full_name from users u where u.id = p.entered_by_user_id) as entered_by_name,
         (select e.id from ledger_entries e
           where e.payment_id = p.id and e.type = 'payment') as ledger_entry_id
    from payments p`;

const CASH_SELECT = sql`select c.id, c.seller_id, c.payment_id, c.delivery_id, c.buyer_id,
         c.courier_membership_id, c.currency_code, c.amount, c.status, c.handed_over_at,
         c.confirmed_by, c.created_at,
         (select u.full_name from memberships m join users u on u.id = m.user_id
           where m.id = c.courier_membership_id) as courier_name
    from courier_cash c`;

@Injectable()
export class PaymentsRepository {
  async insertTx(tx: Tx, row: PaymentInsert): Promise<void> {
    await tx.insert(payments).values({
      id: row.id,
      sellerId: row.sellerId,
      buyerId: row.buyerId,
      currencyCode: row.currencyCode,
      amount: row.amount,
      method: row.method,
      receivedAt: row.receivedAt,
      status: row.status,
      enteredByUserId: row.enteredByUserId,
      deliveryId: row.deliveryId,
      note: row.note,
      createdAt: row.now,
      updatedAt: row.now,
    });
  }

  async findTx(tx: Tx, id: string): Promise<PaymentRow | undefined> {
    const result = await tx.execute<PaymentSqlRow>(sql`${PAYMENT_SELECT} where p.id = ${id}::uuid`);
    const row = result.rows[0];
    return row === undefined ? undefined : paymentRow(row);
  }

  /** Karar için satıcının ödemesi, satır kilidiyle. */
  async lockForReviewTx(tx: Tx, sellerId: string, id: string): Promise<PaymentRow | undefined> {
    const locked = await tx.execute<{ id: string }>(
      sql`select id from payments
           where id = ${id}::uuid and seller_id = ${sellerId}::uuid
           for update`,
    );
    if (locked.rows[0] === undefined) return undefined;
    return await this.findTx(tx, id);
  }

  async decideTx(
    tx: Tx,
    id: string,
    input: {
      readonly status: 'posted' | 'rejected';
      readonly reviewedBy: string;
      readonly reviewNote: string | null;
      readonly now: Date;
    },
  ): Promise<void> {
    await tx.execute(
      sql`update payments
             set status = ${input.status}, reviewed_by_user_id = ${input.reviewedBy}::uuid,
                 reviewed_at = ${input.now}, review_note = ${input.reviewNote},
                 updated_at = ${input.now}
           where id = ${id}::uuid`,
    );
  }

  async listTx(
    tx: Tx,
    businessId: string,
    scope: PaymentListScope,
    filter: {
      readonly status?: PaymentStatus | undefined;
      readonly counterpartyId?: string | undefined;
      readonly cursor?: string | undefined;
      readonly limit: number;
    },
  ): Promise<PaymentRow[]> {
    const conditions: SQL[] = [];
    if (scope.side === 'seller') {
      conditions.push(sql`p.seller_id = ${businessId}::uuid`);
      if (scope.kind === 'assigned') {
        conditions.push(assignedCondition(businessId, scope.membershipId, sql`p.buyer_id`));
      }
      if (filter.counterpartyId !== undefined) {
        conditions.push(sql`p.buyer_id = ${filter.counterpartyId}::uuid`);
      }
    } else {
      conditions.push(sql`p.buyer_id = ${businessId}::uuid`, sql`p.status = 'posted'`);
      if (filter.counterpartyId !== undefined) {
        conditions.push(sql`p.seller_id = ${filter.counterpartyId}::uuid`);
      }
    }
    if (filter.status !== undefined) conditions.push(sql`p.status = ${filter.status}`);
    if (filter.cursor !== undefined) {
      conditions.push(
        sql`(p.received_at, p.id) < (select c.received_at, c.id from payments c
                                       where c.id = ${filter.cursor}::uuid)`,
      );
    }
    const result = await tx.execute<PaymentSqlRow>(
      sql`${PAYMENT_SELECT} where ${sql.join(conditions, sql` and `)}
           order by p.received_at desc, p.id desc
           limit ${filter.limit}`,
    );
    return result.rows.map(paymentRow);
  }

  /** E6: `payment_pending_review` alıcıları (aktif, `ledger.payment.review`, giren hariç; M2). */
  async reviewersTx(tx: Tx, sellerId: string, enteredBy: string): Promise<string[]> {
    const result = await tx.execute<{ user_id: string }>(
      sql`select distinct m.user_id
            from memberships m
            join role_permissions rp on rp.role_id = m.role_id
           where m.business_id = ${sellerId}::uuid and m.status = 'active'
             and rp.permission_code = 'ledger.payment.review'
             and m.user_id <> ${enteredBy}::uuid
           order by m.user_id`,
    );
    return result.rows.map((row) => row.user_id);
  }

  async insertCashTx(
    tx: Tx,
    row: Omit<
      CourierCashRow,
      'status' | 'handedOverAt' | 'confirmedBy' | 'createdAt' | 'courierName'
    > & {
      readonly now: Date;
    },
  ): Promise<void> {
    await tx.insert(courierCash).values({
      id: row.id,
      sellerId: row.sellerId,
      courierMembershipId: row.courierMembershipId,
      paymentId: row.paymentId,
      deliveryId: row.deliveryId,
      buyerId: row.buyerId,
      amount: row.amount,
      currencyCode: row.currencyCode,
      status: 'held',
      createdAt: row.now,
      updatedAt: row.now,
    });
  }

  async lockCashTx(tx: Tx, sellerId: string, id: string): Promise<CourierCashRow | undefined> {
    const result = await tx.execute<CourierCashSqlRow>(
      sql`${CASH_SELECT} where c.id = ${id}::uuid and c.seller_id = ${sellerId}::uuid for update`,
    );
    const row = result.rows[0];
    return row === undefined ? undefined : courierCashRow(row);
  }

  async handOverTx(tx: Tx, id: string, confirmedBy: string, now: Date): Promise<CourierCashRow> {
    const result = await tx.execute<CourierCashSqlRow>(
      sql`update courier_cash
             set status = 'handed_over', handed_over_at = ${now}, confirmed_by = ${confirmedBy}::uuid,
                 updated_at = ${now}
           where id = ${id}::uuid
       returning id, seller_id, payment_id, delivery_id, buyer_id, courier_membership_id,
                 currency_code, amount, status, handed_over_at, confirmed_by, created_at`,
    );
    if (result.rows[0] === undefined) throw new Error('courier_cash: güncellenen satır okunamadı');
    const updated = await tx.execute<CourierCashSqlRow>(
      sql`${CASH_SELECT} where c.id = ${id}::uuid`,
    );
    const row = updated.rows[0];
    if (row === undefined) throw new Error('courier_cash: güncellenen satır okunamadı');
    return courierCashRow(row);
  }

  async findCashByPaymentTx(tx: Tx, paymentId: string): Promise<CourierCashRow | undefined> {
    const result = await tx.execute<CourierCashSqlRow>(
      sql`${CASH_SELECT} where c.payment_id = ${paymentId}::uuid`,
    );
    const row = result.rows[0];
    return row === undefined ? undefined : courierCashRow(row);
  }

  async listCashTx(
    tx: Tx,
    sellerId: string,
    filter: {
      readonly status: CourierCashStatus;
      readonly courierMembershipId?: string | undefined;
      readonly cursor?: string | undefined;
      readonly limit: number;
    },
  ): Promise<{ rows: CourierCashRow[]; totals: { amount: string; currency: string }[] }> {
    const base: SQL[] = [sql`c.seller_id = ${sellerId}::uuid`, sql`c.status = ${filter.status}`];
    if (filter.courierMembershipId !== undefined) {
      base.push(sql`c.courier_membership_id = ${filter.courierMembershipId}::uuid`);
    }
    const page = [...base];
    if (filter.cursor !== undefined) {
      page.push(
        sql`(c.created_at, c.id) < (select x.created_at, x.id from courier_cash x
                                      where x.id = ${filter.cursor}::uuid)`,
      );
    }
    const rows = await tx.execute<CourierCashSqlRow>(
      sql`${CASH_SELECT} where ${sql.join(page, sql` and `)}
           order by c.created_at desc, c.id desc
           limit ${filter.limit}`,
    );
    const totals = await tx.execute<{ currency_code: string; total: string }>(
      sql`select c.currency_code, sum(c.amount)::text as total
            from courier_cash c
           where ${sql.join(base, sql` and `)}
           group by c.currency_code
           order by c.currency_code`,
    );
    return {
      rows: rows.rows.map(courierCashRow),
      totals: totals.rows.map((row) => ({ amount: row.total, currency: row.currency_code })),
    };
  }
}
