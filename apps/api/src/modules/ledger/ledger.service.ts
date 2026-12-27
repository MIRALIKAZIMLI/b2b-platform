// Cari çekirdeği (F5.6a; US-050; ADR-0020; R63–R65, R68; kullanıcı kararları S5 = A, S6 = A,
// K1 = A, K2 = A; Mimar E1 ve notları). `postTx` diğer modüllerin cariye tek yazma yoludur (F5.3a
// teslimde borç, F5.7a tahsilat); `reverseTx` ters kayıt (F5.4, F5.7a). Kayıt asla değiştirilmez.
// Bakiye saklanmaz: her okumada sorgu + FIFO (`ledger-aging.ts`). "Bugün" toptancının saat diliminde.
// Bağlantı iptali cariyi kesmez (R68): iptal edilmiş bağlantının carisi görünür ve yazılabilir.
// 🔒 Gerekçe (serbest metin) audit, log ve bildirime girmez; kayıtta değişmeden saklıdır.
import { Inject, Injectable } from '@nestjs/common';
import type {
  LedgerAdjustmentInput,
  LedgerBalanceListView,
  LedgerBalancesQuery,
  LedgerBalanceView,
  LedgerEntriesQuery,
  LedgerEntryPageView,
  LedgerEntryType,
  LedgerEntryView,
  LedgerOpeningBalanceInput,
  LedgerSide,
} from '@b2b/shared';
import { type AuditRequestContext, AuditService } from '../../core/audit';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import {
  add,
  compare,
  fromDecimalString,
  LINE_TOTAL_SCALE,
  type Money,
  toDecimalString,
  ZERO,
} from '../../core/money';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import { addDays, ageFifo, type DebitBucket, ledgerDay } from './ledger-aging';
import {
  type CounterpartyRow,
  type LedgerEntryRow,
  LedgerRepository,
  type LedgerScope,
  type LedgerSideView,
  pgErrorOf,
} from './ledger.repository';

/** F5.8 ekstre kaynağı (tutarlar metin, 2 ondalık; `postedAt` ISO UTC). */
export interface LedgerStatementSource {
  readonly sellerTimezone: string;
  readonly carry: readonly { readonly currency: string; readonly amount: string }[];
  readonly entries: readonly {
    readonly id: string;
    readonly currency: string;
    readonly type: LedgerEntryType;
    readonly debit: string;
    readonly credit: string;
    readonly orderId: string | null;
    readonly reversesEntryId: string | null;
    readonly note: string | null;
    readonly postedAt: string;
    readonly runningBalance: string;
  }[];
}

/** `numeric(14,2)` üst sınırı (Mimar notu 1: taşma 422, 500 değil). */
const MAX_AMOUNT = fromDecimalString('999999999999.99');

/**
 * F5.3a teslim borcu girdisi (US-048 AC1, AC3; US-050 AC1; R63; S9 = A). Tutar siparişin `total`'ı
 * (bekçi aynı tutarı ister), vade = teslimatın bildirilen teslim günü (toptancının saat diliminde) +
 * siparişin vadesi. Çağıran siparişi aynı işlemde önce `delivered` yapar.
 */
export interface OrderDeliveredPostInput {
  readonly orderId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currency: string;
  /** `orders.total` metni. */
  readonly total: string;
  /** `deliveries.delivered_at` (bildirilen teslim anı). */
  readonly deliveredAt: Date;
  readonly paymentTermDays: number;
  /** Onaylayan kullanıcı; otomatik onayda null. */
  readonly createdBy: string | null;
  /** Çağıranın işletmesi (alıcı ya da satıcı); saat dilimi karşı taraf DEFINER'ından okunur. */
  readonly viewerBusinessId: string;
}

/** F5.7a tahsilat alacağı girdisi (ödeme aynı işlemde `posted`). */
export interface PaymentPostInput {
  readonly paymentId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currency: string;
  /** `payments.amount` metni. */
  readonly amount: string;
  /** Ödemeyi kesinleştiren kullanıcı (giren ya da onaylayan; bekçi `app.user_id`). */
  readonly createdBy: string;
}

/** Diğer modüllerin yazdığı kayıt (F5.6a'da yalnız açılış, düzeltme, ters kayıt; bekçi diğerlerini reddeder). */
export interface LedgerPostInput {
  readonly sellerId: string;
  readonly buyerId: string;
  readonly currency: string;
  readonly type: Extract<LedgerEntryType, 'opening_balance' | 'adjustment' | 'reversal'>;
  readonly side: LedgerSide;
  readonly amount: Money;
  readonly dueDate: string | null;
  readonly note: string;
  readonly reversesEntryId?: string;
  /** Kaydı giren kullanıcı (bekçi: `app.user_id`). */
  readonly createdBy: string;
}

/** `ledger.view` kapsamı; işletmenin bakışı satıcı yeteneği varsa satıcı (sipariş kuralıyla aynı). */
export function ledgerScope(tenant: TenantContext): LedgerScope {
  const side: LedgerSideView = tenant.capabilities.includes('seller') ? 'seller' : 'buyer';
  const scope = tenant.permissions.get('ledger.view');
  if (side === 'seller') {
    if (scope === 'all') return { side, kind: 'all' };
    if (scope === 'assigned') return { side, kind: 'assigned', membershipId: tenant.membershipId };
    return { side, kind: 'none' };
  }
  return scope === 'all' ? { side, kind: 'all' } : { side, kind: 'none' };
}

/** Tutar kuralı (R65, F5.6a-AC10): > 0, en çok 2 ondalık, `numeric(14,2)` sınırında. */
export function assertLedgerAmount(amount: Money): void {
  if (compare(amount, ZERO) <= 0) {
    throw new DomainError('VALIDATION_FAILED', { reason: 'AMOUNT_NOT_POSITIVE' });
  }
  if (amount.decimalPlaces() > LINE_TOTAL_SCALE) {
    throw new DomainError('VALIDATION_FAILED', { reason: 'AMOUNT_SCALE' });
  }
  if (compare(amount, MAX_AMOUNT) > 0) {
    throw new DomainError('VALIDATION_FAILED', { reason: 'AMOUNT_TOO_LARGE' });
  }
}

function entryView(row: LedgerEntryRow, side: LedgerSideView): LedgerEntryView {
  return {
    id: row.id,
    counterpartyId: side === 'seller' ? row.buyerId : row.sellerId,
    currency: row.currencyCode,
    type: row.type,
    debit: row.debit,
    credit: row.credit,
    orderId: row.orderId,
    paymentId: row.paymentId,
    reversesEntryId: row.reversesEntryId,
    dueDate: row.dueDate,
    note: row.note,
    postedAt: row.postedAt.toISOString(),
  };
}

function money(text: string): string {
  return toDecimalString(fromDecimalString(text), LINE_TOTAL_SCALE);
}

@Injectable()
export class LedgerService {
  constructor(
    @Inject(LedgerRepository) private readonly repository: LedgerRepository,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * F5.3a: teslimde borç (tek kayıt, R63). Toplamı 0 olan siparişte kayıt yazılmaz (E6; tutar > 0
   * kuralı) ve `null` döner. Tekillik ihlali (aynı siparişe ikinci borç) `409 INVALID_STATE_TRANSITION`.
   */
  async postOrderDeliveredTx(
    tx: Tx,
    input: OrderDeliveredPostInput,
  ): Promise<LedgerEntryRow | null> {
    const amount = fromDecimalString(input.total);
    if (compare(amount, ZERO) === 0) return null;
    assertLedgerAmount(amount);
    const counterpartyId =
      input.viewerBusinessId === input.sellerId ? input.buyerId : input.sellerId;
    const [counterparty] = await this.repository.counterpartiesTx(tx, [counterpartyId]);
    if (counterparty === undefined) throw new DomainError('NOT_FOUND');
    const dueDate = addDays(
      ledgerDay(input.deliveredAt, counterparty.sellerTimezone),
      input.paymentTermDays,
    );
    try {
      return await this.repository.insertTx(tx, {
        id: this.ids.next(),
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        currencyCode: input.currency,
        type: 'order_delivered',
        debit: toDecimalString(amount, LINE_TOTAL_SCALE),
        credit: '0.00',
        reversesEntryId: null,
        dueDate,
        note: null,
        orderId: input.orderId,
        postedAt: this.clock.now(),
        createdBy: input.createdBy,
      });
    } catch (error) {
      if (pgErrorOf(error, '23505', 'ledger_entries_order_delivered_uq')) {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }
      throw error;
    }
  }

  /**
   * F5.7a (US-051): kesinleşen tahsilatın alacağı (ödeme başına tek kayıt; vadesiz, gerekçesiz).
   * Çağıran ödemeyi aynı işlemde önce `posted` yazar (bekçi ödemenin durumuna bakar). Tekillik
   * ihlali (aynı ödemeye ikinci alacak) `409 INVALID_STATE_TRANSITION`.
   */
  async postPaymentTx(tx: Tx, input: PaymentPostInput): Promise<LedgerEntryRow> {
    const amount = fromDecimalString(input.amount);
    assertLedgerAmount(amount);
    try {
      return await this.repository.insertTx(tx, {
        id: this.ids.next(),
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        currencyCode: input.currency,
        type: 'payment',
        debit: '0.00',
        credit: toDecimalString(amount, LINE_TOTAL_SCALE),
        reversesEntryId: null,
        dueDate: null,
        note: null,
        paymentId: input.paymentId,
        postedAt: this.clock.now(),
        createdBy: input.createdBy,
      });
    } catch (error) {
      if (pgErrorOf(error, '23505', 'ledger_entries_payment_uq')) {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }
      throw error;
    }
  }

  /**
   * Cariye tek yazma yolu (c4 §4). Çağıranın işlemi içinde; `posted_at` `Clock`'tan. Tekillik ihlali
   * (eşzamanlı ikinci açılış / ikinci ters kayıt) alan koduna çevrilir.
   */
  async postTx(tx: Tx, input: LedgerPostInput): Promise<LedgerEntryRow> {
    assertLedgerAmount(input.amount);
    const amount = toDecimalString(input.amount, LINE_TOTAL_SCALE);
    try {
      return await this.repository.insertTx(tx, {
        id: this.ids.next(),
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        currencyCode: input.currency,
        type: input.type,
        debit: input.side === 'debit' ? amount : '0.00',
        credit: input.side === 'credit' ? amount : '0.00',
        reversesEntryId: input.reversesEntryId ?? null,
        dueDate: input.dueDate,
        note: input.note,
        postedAt: this.clock.now(),
        createdBy: input.createdBy,
      });
    } catch (error) {
      if (pgErrorOf(error, '23505', 'ledger_entries_opening_uq')) {
        throw new DomainError('LEDGER_OPENING_EXISTS');
      }
      if (pgErrorOf(error, '23505', 'ledger_entries_reverses_uq')) {
        throw new DomainError('LEDGER_ALREADY_REVERSED');
      }
      throw error;
    }
  }

  /**
   * Ters kayıt (ADR-0020 m.2): aynı çift, para birimi ve tutar; borç↔alacak yer değiştirir. Ters
   * kaydın tersi yok (`409 INVALID_STATE_TRANSITION`); ikinci kez `409 LEDGER_ALREADY_REVERSED`
   * (eşzamanlıda benzersiz dizin, Mimar notu 3). Uç yok; F5.4 / F5.7a kendi işleminde çağırır.
   */
  async reverseTx(
    tx: Tx,
    actor: { readonly sellerId: string; readonly userId: string },
    entryId: string,
    reason: string,
  ): Promise<LedgerEntryRow> {
    const target = await this.repository.findTx(tx, actor.sellerId, entryId);
    if (target === undefined) throw new DomainError('NOT_FOUND');
    if (target.type === 'reversal') throw new DomainError('INVALID_STATE_TRANSITION');
    if (await this.repository.isReversedTx(tx, entryId)) {
      throw new DomainError('LEDGER_ALREADY_REVERSED');
    }
    const debit = fromDecimalString(target.debit);
    const isDebit = compare(debit, ZERO) > 0;
    return await this.postTx(tx, {
      sellerId: target.sellerId,
      buyerId: target.buyerId,
      currency: target.currencyCode,
      type: 'reversal',
      side: isDebit ? 'credit' : 'debit',
      amount: isDebit ? debit : fromDecimalString(target.credit),
      dueDate: null,
      note: reason.trim(),
      reversesEntryId: target.id,
      createdBy: actor.userId,
    });
  }

  /** `GET /ledger/balances` (US-050 AC3; R65, R68). */
  async balances(
    tenant: TenantContext,
    query: LedgerBalancesQuery,
  ): Promise<LedgerBalanceListView> {
    const scope = ledgerScope(tenant);
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const ids = await this.repository.balanceCounterpartiesTx(
        tx,
        tenant.businessId,
        scope,
        query.cursor,
        query.limit + 1,
      );
      const page = ids.slice(0, query.limit);
      const counterparties = new Map(
        (await this.repository.counterpartiesTx(tx, page)).map((row) => [row.counterpartyId, row]),
      );
      const visible = page
        .map((id) => counterparties.get(id))
        .filter((row): row is CounterpartyRow => row !== undefined);
      const rows = await this.repository.agingRowsTx(
        tx,
        tenant.businessId,
        scope.side,
        visible.map((row) => ({ id: row.counterpartyId, timezone: row.sellerTimezone })),
      );
      const groups = new Map<string, { debits: DebitBucket[]; credit: Money }>();
      for (const row of rows) {
        const key = `${row.counterpartyId}|${row.currencyCode}`;
        const group = groups.get(key) ?? { debits: [], credit: ZERO };
        const debit = fromDecimalString(row.debit);
        if (compare(debit, ZERO) > 0) group.debits.push({ dueDay: row.dueDay, amount: debit });
        group.credit = add(group.credit, fromDecimalString(row.credit));
        groups.set(key, group);
      }
      const items: LedgerBalanceView[] = [];
      for (const [key, group] of groups) {
        const [counterpartyId, currency] = key.split('|') as [string, string];
        const counterparty = counterparties.get(counterpartyId);
        if (counterparty === undefined) continue;
        const aging = ageFifo(
          group.debits,
          group.credit,
          ledgerDay(now, counterparty.sellerTimezone),
        );
        items.push({
          counterpartyId,
          counterpartyName: counterparty.legalName,
          connectionStatus: counterparty.connectionStatus,
          currency,
          balance: toDecimalString(aging.balance, LINE_TOTAL_SCALE),
          overdue: toDecimalString(aging.overdue, LINE_TOTAL_SCALE),
          dueNext7Days: toDecimalString(aging.dueNext7Days, LINE_TOTAL_SCALE),
        });
      }
      return {
        items,
        nextCursor: ids.length > query.limit ? (page[page.length - 1] ?? null) : null,
      };
    });
  }

  /** `GET /ledger/entries` (US-050 AC2): devir + yürüyen bakiye; görünmeyen karşı taraf `404`. */
  async entries(tenant: TenantContext, query: LedgerEntriesQuery): Promise<LedgerEntryPageView> {
    const scope = ledgerScope(tenant);
    return await withTenantTx(tenant, async (tx) => {
      const visible = await this.repository.counterpartyVisibleTx(
        tx,
        tenant.businessId,
        scope,
        query.counterpartyId,
      );
      const counterparty = visible
        ? (await this.repository.counterpartiesTx(tx, [query.counterpartyId]))[0]
        : undefined;
      if (counterparty === undefined) throw new DomainError('NOT_FOUND');
      const timezone = counterparty.sellerTimezone;
      const carry = await this.repository.carryTx(
        tx,
        tenant.businessId,
        scope.side,
        query.counterpartyId,
        timezone,
        query,
      );
      const rows = await this.repository.entriesTx(
        tx,
        tenant.businessId,
        scope.side,
        query.counterpartyId,
        timezone,
        { ...query, limit: query.limit + 1 },
      );
      const page = rows.slice(0, query.limit);
      return {
        counterpartyId: query.counterpartyId,
        openingCarry: carry.map((row) => ({
          amount: money(row.amount),
          currency: row.currencyCode,
        })),
        items: page.map((row) => ({
          id: row.id,
          counterpartyId: query.counterpartyId,
          currency: row.currencyCode,
          type: row.type,
          debit: row.debit,
          credit: row.credit,
          orderId: row.orderId,
          paymentId: row.paymentId,
          reversesEntryId: row.reversesEntryId,
          dueDate: row.dueDate,
          note: row.note,
          postedAt: row.postedAt,
          runningBalance: money(row.runningBalance),
        })),
        nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
      };
    });
  }

  /**
   * F5.8 (US-052, Mimar E1/C1): ekstre kaynağı. `/ledger/entries` ile aynı hesap (satıcının günü,
   * devir + yürüyen bakiye), sayfasız. Kapsam denetimi çağıranda (`statementCounterpartyVisibleTx`);
   * burada yalnız RLS ve çift. Karşı taraf okunamazsa `undefined`.
   */
  async statementSourceTx(
    tx: Tx,
    input: {
      readonly businessId: string;
      readonly side: LedgerSideView;
      readonly counterpartyId: string;
      readonly from: string;
      readonly to: string;
    },
  ): Promise<LedgerStatementSource | undefined> {
    const [counterparty] = await this.repository.counterpartiesTx(tx, [input.counterpartyId]);
    if (counterparty === undefined) return undefined;
    const timezone = counterparty.sellerTimezone;
    const filter = { from: input.from, to: input.to, limit: null };
    const carry = await this.repository.carryTx(
      tx,
      input.businessId,
      input.side,
      input.counterpartyId,
      timezone,
      filter,
    );
    const entries = await this.repository.entriesTx(
      tx,
      input.businessId,
      input.side,
      input.counterpartyId,
      timezone,
      filter,
    );
    return {
      sellerTimezone: timezone,
      carry: carry.map((row) => ({ currency: row.currencyCode, amount: money(row.amount) })),
      entries: entries.map((row) => ({
        id: row.id,
        currency: row.currencyCode,
        type: row.type,
        debit: row.debit,
        credit: row.credit,
        orderId: row.orderId,
        reversesEntryId: row.reversesEntryId,
        note: row.note,
        postedAt: row.postedAt,
        runningBalance: money(row.runningBalance),
      })),
    };
  }

  /**
   * F5.8 (Mimar E6): ekstre isteyen `ledger.view` kapsamında bu karşı tarafı görüyor mu. İzin yoksa
   * `403`; kapsam dışı veya bağlantısız çift `false` (çağıran `404`).
   */
  async statementCounterpartyVisibleTx(
    tx: Tx,
    tenant: TenantContext,
    counterpartyId: string,
  ): Promise<{ readonly visible: boolean; readonly side: LedgerSideView }> {
    const scope = ledgerScope(tenant);
    if (scope.kind === 'none') throw new DomainError('PERMISSION_DENIED');
    const visible = await this.repository.counterpartyVisibleTx(
      tx,
      tenant.businessId,
      scope,
      counterpartyId,
    );
    return { visible, side: scope.side };
  }

  /** `POST /ledger/opening-balances` (S5 = A; K1 = A vade isteğe bağlı; K2 = A bildirim). */
  async postOpeningBalance(
    tenant: TenantContext,
    body: LedgerOpeningBalanceInput,
    context: AuditRequestContext,
  ): Promise<LedgerEntryView> {
    const amount = fromDecimalString(body.amount);
    assertLedgerAmount(amount);
    return await withTenantTx(tenant, async (tx) => {
      await this.assertPairTx(tx, tenant, body.buyerId);
      if (
        await this.repository.openingExistsTx(tx, tenant.businessId, body.buyerId, body.currency)
      ) {
        throw new DomainError('LEDGER_OPENING_EXISTS');
      }
      const row = await this.postTx(tx, {
        sellerId: tenant.businessId,
        buyerId: body.buyerId,
        currency: body.currency,
        type: 'opening_balance',
        side: body.side,
        amount,
        dueDate: body.dueDate ?? null,
        note: body.note,
        createdBy: tenant.userId,
      });
      await this.recordTx(tx, tenant, row, 'ledger.opening_balance_posted', body.side, context);
      return entryView(row, 'seller');
    });
  }

  /** `POST /ledger/adjustments` (S6 = A; vade yok, kayıt günü vadeli). */
  async postAdjustment(
    tenant: TenantContext,
    body: LedgerAdjustmentInput,
    context: AuditRequestContext,
  ): Promise<LedgerEntryView> {
    const amount = fromDecimalString(body.amount);
    assertLedgerAmount(amount);
    return await withTenantTx(tenant, async (tx) => {
      await this.assertPairTx(tx, tenant, body.buyerId);
      const row = await this.postTx(tx, {
        sellerId: tenant.businessId,
        buyerId: body.buyerId,
        currency: body.currency,
        type: 'adjustment',
        side: body.side,
        amount,
        dueDate: null,
        note: body.note,
        createdBy: tenant.userId,
      });
      await this.recordTx(tx, tenant, row, 'ledger.adjustment_posted', body.side, context);
      return entryView(row, 'seller');
    });
  }

  private async assertPairTx(tx: Tx, tenant: TenantContext, buyerId: string): Promise<void> {
    if (!(await this.repository.pairExistsTx(tx, tenant.businessId, buyerId))) {
      throw new DomainError('LEDGER_PAIR_NOT_FOUND');
    }
  }

  /** Audit (gerekçesiz) + K2 = A bildirimi: perakendecinin her aktif admini için bir olay. */
  private async recordTx(
    tx: Tx,
    tenant: TenantContext,
    row: LedgerEntryRow,
    action: 'ledger.opening_balance_posted' | 'ledger.adjustment_posted',
    side: LedgerSide,
    context: AuditRequestContext,
  ): Promise<void> {
    const amount = money(side === 'debit' ? row.debit : row.credit);
    await this.audit.record(tx, {
      actor: { type: 'user', userId: tenant.userId },
      businessId: tenant.businessId,
      action,
      targetType: 'ledger_entry',
      targetId: row.id,
      after: {
        buyerId: row.buyerId,
        type: row.type,
        side,
        amount,
        currency: row.currencyCode,
        dueDate: row.dueDate,
      },
      context,
    });
    const kind = row.type === 'opening_balance' ? 'opening_balance' : 'adjustment';
    for (const userId of await this.repository.buyerAdminsTx(tx, row.buyerId)) {
      await this.outbox.write(tx, {
        type: 'ledger.entry_posted',
        aggregateType: 'ledger_entry',
        aggregateId: row.id,
        businessIds: [row.sellerId, row.buyerId],
        payload: {
          entryId: row.id,
          sellerId: row.sellerId,
          buyerId: row.buyerId,
          userId,
          kind,
          side,
          amount,
          currency: row.currencyCode,
        },
      });
    }
  }
}
