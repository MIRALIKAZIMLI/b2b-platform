// Cari okuma ve yazımları (F5.6a). Kendi P tablosu RLS'iyle (taraflar okur, satıcı ekler); karşı
// taraf ünvanı, satıcı saat dilimi ve son bağlantı yalnız 0058 DEFINER `ledger_counterparties` ile
// (alıcı satıcının `businesses` satırını göremez). Bağlantı varlığı ve temsilci kapsamı `connections`
// P tablosundan salt-okunur alt sorguyla (c4 `ledger → connections`). Kayıt güncellenmez/silinmez;
// `app_user`'ın UPDATE yetkisi olmadığından satır kilidi de yoktur (yarış benzersiz dizinlerle).
import { Injectable } from '@nestjs/common';
import type { LedgerEntryType } from '@b2b/shared';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../../core/db';
import { ledgerEntries } from './ledger.schema';

export type LedgerSideView = 'seller' | 'buyer';

/** Okuma kapsamı (`ledger.view`): satıcı `all` / `assigned` (temsilci), alıcı `all`; diğeri hiçbir şey. */
export type LedgerScope =
  | { readonly side: 'seller'; readonly kind: 'all' }
  | { readonly side: 'seller'; readonly kind: 'assigned'; readonly membershipId: string }
  | { readonly side: 'buyer'; readonly kind: 'all' }
  | { readonly side: LedgerSideView; readonly kind: 'none' };

export interface LedgerEntryRow {
  readonly id: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currencyCode: string;
  readonly type: LedgerEntryType;
  readonly debit: string;
  readonly credit: string;
  readonly orderId: string | null;
  readonly paymentId: string | null;
  readonly reversesEntryId: string | null;
  readonly dueDate: string | null;
  readonly note: string | null;
  readonly postedAt: Date;
}

export interface LedgerInsert {
  readonly id: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currencyCode: string;
  readonly type: LedgerEntryType;
  readonly debit: string;
  readonly credit: string;
  readonly reversesEntryId: string | null;
  readonly dueDate: string | null;
  /** F5.3a: teslim borcunda gerekçe yok. */
  readonly note: string | null;
  /** F5.3a: yalnız `order_delivered`. */
  readonly orderId?: string;
  /** F5.7a: yalnız `payment` (bekçi: kesinleşmiş ödeme, tutar kadar alacak). */
  readonly paymentId?: string;
  readonly postedAt: Date;
  /** F5.3a: otomatik onay borcunda boş (bekçi: yalnız otomatik onaylı sipariş). */
  readonly createdBy: string | null;
}

export interface CounterpartyRow {
  readonly counterpartyId: string;
  readonly legalName: string;
  readonly sellerTimezone: string;
  readonly connectionStatus: 'active' | 'cancelled';
  readonly paymentTermDays: number;
  readonly salesRepMembershipId: string | null;
}

export interface AgingRow {
  readonly counterpartyId: string;
  readonly currencyCode: string;
  readonly dueDay: string;
  readonly debit: string;
  readonly credit: string;
}

/** Hareket satırı; `postedAt` ISO metni (UTC, milisaniye). */
export interface EntryWithBalanceRow extends Omit<LedgerEntryRow, 'postedAt'> {
  readonly postedAt: string;
  readonly runningBalance: string;
}

export interface EntryFilter {
  readonly currency?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly cursor?: string | undefined;
  /** `null`: sınırsız (F5.8 ekstre; dönem `documents.statement_max_days` ile sınırlı). */
  readonly limit: number | null;
}

const entryColumns = {
  id: ledgerEntries.id,
  sellerId: ledgerEntries.sellerId,
  buyerId: ledgerEntries.buyerId,
  currencyCode: ledgerEntries.currencyCode,
  type: sql<LedgerEntryType>`${ledgerEntries.type}`,
  debit: ledgerEntries.debit,
  credit: ledgerEntries.credit,
  orderId: ledgerEntries.orderId,
  paymentId: ledgerEntries.paymentId,
  reversesEntryId: ledgerEntries.reversesEntryId,
  dueDate: ledgerEntries.dueDate,
  note: ledgerEntries.note,
  postedAt: ledgerEntries.postedAt,
};

/** Bir pg hatası (sürücü sarmalı dahil) bu kod ve kısıtla mı. */
export function pgErrorOf(error: unknown, code: string, constraint?: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    if ('code' in current && current.code === code) {
      return (
        constraint === undefined || ('constraint' in current && current.constraint === constraint)
      );
    }
    current = 'cause' in current ? current.cause : undefined;
  }
  return false;
}

/** Çağıranın taraf kolonu ve karşı taraf kolonu (SQL). */
function sideColumns(side: LedgerSideView): { mine: SQL; other: SQL } {
  return side === 'seller'
    ? { mine: sql`e.seller_id`, other: sql`e.buyer_id` }
    : { mine: sql`e.buyer_id`, other: sql`e.seller_id` };
}

/**
 * Temsilci kapsamı: çiftin **son** bağlantısında (en yeni `started_at`) temsilci bu üyelik. Satıcı
 * bağlamında `connections` satıcının kendi satırlarıdır (P RLS).
 */
export function assignedCondition(businessId: string, membershipId: string, buyerColumn: SQL): SQL {
  return sql`exists (
    select 1 from connections c
     where c.seller_id = ${businessId}::uuid and c.buyer_id = ${buyerColumn}
       and c.sales_rep_membership_id = ${membershipId}::uuid
       and not exists (
         select 1 from connections c2
          where c2.seller_id = c.seller_id and c2.buyer_id = c.buyer_id
            and (c2.started_at, c2.id) > (c.started_at, c.id)))`;
}

@Injectable()
export class LedgerRepository {
  async insertTx(tx: Tx, row: LedgerInsert): Promise<LedgerEntryRow> {
    await tx.insert(ledgerEntries).values({ ...row, createdAt: row.postedAt });
    const rows = await tx
      .select(entryColumns)
      .from(ledgerEntries)
      .where(eq(ledgerEntries.id, row.id));
    const inserted = rows[0];
    if (inserted === undefined) throw new Error('ledger_entries: eklenen satır okunamadı');
    return inserted;
  }

  async findTx(tx: Tx, sellerId: string, entryId: string): Promise<LedgerEntryRow | undefined> {
    const rows = await tx
      .select(entryColumns)
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.sellerId, sellerId)));
    return rows[0];
  }

  async isReversedTx(tx: Tx, entryId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.reversesEntryId, entryId))
      .limit(1);
    return rows.length > 0;
  }

  async openingExistsTx(
    tx: Tx,
    sellerId: string,
    buyerId: string,
    currencyCode: string,
  ): Promise<boolean> {
    const rows = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.sellerId, sellerId),
          eq(ledgerEntries.buyerId, buyerId),
          eq(ledgerEntries.currencyCode, currencyCode),
          eq(ledgerEntries.type, 'opening_balance'),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  /** Çiftin en az bir bağlantı kaydı (iptal dahil) var mı; satıcı bağlamında. */
  async pairExistsTx(tx: Tx, sellerId: string, buyerId: string): Promise<boolean> {
    const result = await tx.execute<{ ok: boolean }>(
      sql`select exists (select 1 from connections c
                          where c.seller_id = ${sellerId}::uuid and c.buyer_id = ${buyerId}::uuid) as ok`,
    );
    return result.rows[0]?.ok === true;
  }

  /** Karşı taraf kapsamda mı (bağlantı kaydı + temsilci kuralı). */
  async counterpartyVisibleTx(
    tx: Tx,
    businessId: string,
    scope: LedgerScope,
    counterpartyId: string,
  ): Promise<boolean> {
    if (scope.kind === 'none') return false;
    const pair =
      scope.side === 'seller'
        ? sql`c.seller_id = ${businessId}::uuid and c.buyer_id = ${counterpartyId}::uuid`
        : sql`c.buyer_id = ${businessId}::uuid and c.seller_id = ${counterpartyId}::uuid`;
    const assigned =
      scope.kind === 'assigned'
        ? sql` and ${assignedCondition(businessId, scope.membershipId, sql`${counterpartyId}::uuid`)}`
        : sql``;
    const result = await tx.execute<{ ok: boolean }>(
      sql`select exists (select 1 from connections c where ${pair})${assigned} as ok`,
    );
    return result.rows[0]?.ok === true;
  }

  /** Bakiye listesinin bir sayfası: cari hareketi olan karşı taraflar (kimlik sırası). */
  async balanceCounterpartiesTx(
    tx: Tx,
    businessId: string,
    scope: LedgerScope,
    cursor: string | undefined,
    limit: number,
  ): Promise<string[]> {
    if (scope.kind === 'none') return [];
    const { mine, other } = sideColumns(scope.side);
    const conditions: SQL[] = [sql`${mine} = ${businessId}::uuid`];
    if (cursor !== undefined) conditions.push(sql`${other} > ${cursor}::uuid`);
    if (scope.kind === 'assigned') {
      conditions.push(assignedCondition(businessId, scope.membershipId, other));
    }
    const result = await tx.execute<{ id: string }>(
      sql`select distinct ${other} as id from ledger_entries e
           where ${sql.join(conditions, sql` and `)}
           order by 1 limit ${limit}`,
    );
    return result.rows.map((row) => row.id);
  }

  async counterpartiesTx(tx: Tx, ids: readonly string[]): Promise<CounterpartyRow[]> {
    if (ids.length === 0) return [];
    const result = await tx.execute<{
      counterparty_id: string;
      legal_name: string;
      seller_timezone: string;
      connection_status: 'active' | 'cancelled';
      payment_term_days: number;
      sales_rep_membership_id: string | null;
    }>(
      sql`select * from ledger_counterparties(${sql`array[${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )}]`})`,
    );
    return result.rows.map((row) => ({
      counterpartyId: row.counterparty_id,
      legalName: row.legal_name,
      sellerTimezone: row.seller_timezone,
      connectionStatus: row.connection_status,
      paymentTermDays: row.payment_term_days,
      salesRepMembershipId: row.sales_rep_membership_id,
    }));
  }

  /**
   * Yaşlandırma girdisi (Mimar E1): karşı taraf × para birimi × vade günü başına borç ve alacak
   * toplamı. Vadesiz kayıt, kayıt günü (satıcının saat diliminde) vadelidir. Satır sayısı gün
   * sayısıyla sınırlıdır; FIFO `ledger-aging.ts`'te.
   */
  async agingRowsTx(
    tx: Tx,
    businessId: string,
    side: LedgerSideView,
    counterparties: readonly { readonly id: string; readonly timezone: string }[],
  ): Promise<AgingRow[]> {
    if (counterparties.length === 0) return [];
    const { mine, other } = sideColumns(side);
    const pairs = sql.join(
      counterparties.map((cp) => sql`(${cp.id}::uuid, ${cp.timezone}::text)`),
      sql`, `,
    );
    const result = await tx.execute<{
      counterparty_id: string;
      currency_code: string;
      due_day: string;
      debit: string;
      credit: string;
    }>(
      sql`select ${other} as counterparty_id, e.currency_code,
                 to_char(coalesce(e.due_date, (e.posted_at at time zone cp.tz)::date), 'YYYY-MM-DD') as due_day,
                 sum(e.debit)::text as debit, sum(e.credit)::text as credit
            from ledger_entries e
            join (values ${pairs}) as cp(id, tz) on cp.id = ${other}
           where ${mine} = ${businessId}::uuid
           group by 1, 2, 3
           order by 1, 2, 3`,
    );
    return result.rows.map((row) => ({
      counterpartyId: row.counterparty_id,
      currencyCode: row.currency_code,
      dueDay: row.due_day,
      debit: row.debit,
      credit: row.credit,
    }));
  }

  /** `from` öncesi devir (para birimi başına `Σborç − Σalacak`). */
  async carryTx(
    tx: Tx,
    businessId: string,
    side: LedgerSideView,
    counterpartyId: string,
    timezone: string,
    filter: Pick<EntryFilter, 'currency' | 'from'>,
  ): Promise<{ currencyCode: string; amount: string }[]> {
    if (filter.from === undefined) return [];
    const { mine, other } = sideColumns(side);
    const currency =
      filter.currency === undefined ? sql`` : sql` and e.currency_code = ${filter.currency}`;
    const result = await tx.execute<{ currency_code: string; amount: string }>(
      sql`select e.currency_code, (sum(e.debit) - sum(e.credit))::numeric(16,2)::text as amount
            from ledger_entries e
           where ${mine} = ${businessId}::uuid and ${other} = ${counterpartyId}::uuid${currency}
             and (e.posted_at at time zone ${timezone}::text)::date < ${filter.from}::date
           group by 1 order by 1`,
    );
    return result.rows.map((row) => ({ currencyCode: row.currency_code, amount: row.amount }));
  }

  /**
   * Hareketler (US-050 AC2): `posted_at, id` sırası; yürüyen bakiye para birimi başına devir dahil
   * (pencere fonksiyonu tüm aralıkta, sayfa sonra kesilir).
   */
  async entriesTx(
    tx: Tx,
    businessId: string,
    side: LedgerSideView,
    counterpartyId: string,
    timezone: string,
    filter: EntryFilter,
  ): Promise<EntryWithBalanceRow[]> {
    const { mine, other } = sideColumns(side);
    const conditions: SQL[] = [
      sql`${mine} = ${businessId}::uuid`,
      sql`${other} = ${counterpartyId}::uuid`,
    ];
    if (filter.currency !== undefined) conditions.push(sql`e.currency_code = ${filter.currency}`);
    if (filter.to !== undefined) {
      conditions.push(
        sql`(e.posted_at at time zone ${timezone}::text)::date <= ${filter.to}::date`,
      );
    }
    // Devir: `from` öncesi satırlar pencereye girer, sonra süzülür (yürüyen bakiye devirden başlar).
    const from =
      filter.from === undefined
        ? sql`true`
        : sql`(w.posted_at at time zone ${timezone}::text)::date >= ${filter.from}::date`;
    const cursor =
      filter.cursor === undefined
        ? sql`true`
        : sql`(w.posted_at, w.id) > (select c.posted_at, c.id from ledger_entries c where c.id = ${filter.cursor}::uuid)`;
    const result = await tx.execute<{
      id: string;
      seller_id: string;
      buyer_id: string;
      currency_code: string;
      type: LedgerEntryType;
      debit: string;
      credit: string;
      order_id: string | null;
      payment_id: string | null;
      reverses_entry_id: string | null;
      due_date: string | null;
      note: string | null;
      posted_iso: string;
      running_balance: string;
    }>(
      sql`select w.* from (
            select e.id, e.seller_id, e.buyer_id, e.currency_code, e.type, e.debit::text, e.credit::text,
                   e.order_id, e.payment_id, e.reverses_entry_id, to_char(e.due_date, 'YYYY-MM-DD') as due_date,
                   e.note, e.posted_at,
                   to_char(e.posted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as posted_iso,
                   (sum(e.debit - e.credit) over (partition by e.currency_code order by e.posted_at, e.id))::numeric(16,2)::text as running_balance
              from ledger_entries e
             where ${sql.join(conditions, sql` and `)}
          ) w
          where ${from} and ${cursor}
          order by w.posted_at, w.id
          ${filter.limit === null ? sql`` : sql`limit ${filter.limit}`}`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      sellerId: row.seller_id,
      buyerId: row.buyer_id,
      currencyCode: row.currency_code,
      type: row.type,
      debit: row.debit,
      credit: row.credit,
      orderId: row.order_id,
      paymentId: row.payment_id,
      reversesEntryId: row.reverses_entry_id,
      dueDate: row.due_date,
      note: row.note,
      postedAt: row.posted_iso,
      runningBalance: row.running_balance,
    }));
  }

  /** K2 = A alıcıları (DEFINER `ledger_buyer_admins`). */
  async buyerAdminsTx(tx: Tx, buyerId: string): Promise<string[]> {
    const result = await tx.execute<{ user_id: string }>(
      sql`select user_id from ledger_buyer_admins(${buyerId}::uuid)`,
    );
    return result.rows.map((row) => row.user_id);
  }
}
