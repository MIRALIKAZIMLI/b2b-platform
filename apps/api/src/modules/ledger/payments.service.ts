// Tahsilat, kapıda tahsilat ve kargocu nakdi (F5.7a; US-051 AC1–AC4; state-machines §7, §7a; R64,
// R66–R68; kararlar S3 = A, K1 = A; Mimar M1–M3, E1–E9, C1–C3). Cariye yazım yalnız
// `LedgerService.postPaymentTx` (ödeme `posted` olduğu işlemde). Kapsam rol adına değil izin kapsamına
// bakar: `ledger.payment.create` `all` → `posted`; `assigned` → yalnız çiftin son bağlantısındaki
// temsilci, `pending_review`. Kapıda tahsilat yalnız kendi kargocusunun "Teslim ettim" işleminde
// (`postDoorCashTx`, `delivery` modülü çağırır). 🔒 Not / inceleme notu log, audit ve outbox'a girmez.
import { Inject, Injectable } from '@nestjs/common';
import type {
  CashCollected,
  CourierCashListView,
  CourierCashMineQuery,
  CourierCashQuery,
  CourierCashView,
  PaymentCreateInput,
  PaymentListView,
  PaymentReviewInput,
  PaymentsQuery,
  PaymentView,
} from '@b2b/shared';
import { type AuditRequestContext, AuditService } from '../../core/audit';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { fromDecimalString, LINE_TOTAL_SCALE, toDecimalString } from '../../core/money';
import { OutboxWriter } from '../../core/outbox';
import type { TenantContext } from '../../core/tenant-context';
import { SettingsService } from '../settings';
import { LedgerRepository, pgErrorOf } from './ledger.repository';
import { assertLedgerAmount, LedgerService } from './ledger.service';
import {
  type CourierCashRow,
  type PaymentListScope,
  type PaymentRow,
  PaymentsRepository,
} from './payments.repository';

const MS_PER_MINUTE = 60_000;

/** `delivery` modülünün kapıda tahsilat girdisi (kilitli, kendi kargocusunun `in_transit` teslimatı). */
export interface DoorCashInput {
  readonly deliveryId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  /** Siparişin para birimi (M1: nakit bununla eşleşmeli). */
  readonly orderCurrency: string;
  /** Bildirilen teslim anı (`receivedAt`). */
  readonly receivedAt: Date;
  readonly cash: CashCollected;
}

function sellerView(row: PaymentRow): PaymentView {
  return {
    id: row.id,
    counterpartyId: row.buyerId,
    currency: row.currencyCode,
    amount: money(row.amount),
    method: row.method,
    status: row.status,
    receivedAt: row.receivedAt.toISOString(),
    deliveryId: row.deliveryId,
    enteredByUserId: row.enteredByUserId,
    enteredByName: row.enteredByName,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    note: row.note,
    reviewNote: row.reviewNote,
    ledgerEntryId: row.ledgerEntryId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Alıcıya: satıcının iç alanları (giren, inceleyen, notlar) boş. */
function buyerView(row: PaymentRow): PaymentView {
  return {
    ...sellerView(row),
    counterpartyId: row.sellerId,
    enteredByUserId: null,
    // Mimar E2: toptancı personel adı karşı tarafa gitmez.
    enteredByName: null,
    reviewedByUserId: null,
    note: null,
    reviewNote: null,
  };
}

function cashView(row: CourierCashRow): CourierCashView {
  return {
    id: row.id,
    paymentId: row.paymentId,
    deliveryId: row.deliveryId,
    buyerId: row.buyerId,
    courierMembershipId: row.courierMembershipId,
    courierName: row.courierName,
    currency: row.currencyCode,
    amount: money(row.amount),
    status: row.status,
    handedOverAt: row.handedOverAt?.toISOString() ?? null,
    confirmedBy: row.confirmedBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function money(text: string): string {
  return toDecimalString(fromDecimalString(text), LINE_TOTAL_SCALE);
}

/** Tutar metni (şema biçimi denetledi) → `numeric(14,2)` metni; taşma ve sıfır 422. */
function amountText(amount: string): string {
  const value = fromDecimalString(amount);
  assertLedgerAmount(value);
  return toDecimalString(value, LINE_TOTAL_SCALE);
}

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PaymentsRepository) private readonly repository: PaymentsRepository,
    @Inject(LedgerRepository) private readonly ledgerRepository: LedgerRepository,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  /**
   * `POST /payments` (US-051 AC1, AC4; E1, E4; M3). Kapsam `all` → `posted` + alacak + K1 bildirimi;
   * `assigned` → yalnız temsilcisi olduğu çift (aksi `404`), `pending_review` + inceleyici bildirimi.
   */
  async create(
    tenant: TenantContext,
    input: PaymentCreateInput,
    context: AuditRequestContext,
  ): Promise<PaymentView> {
    const scope = tenant.permissions.get('ledger.payment.create');
    if (scope !== 'all' && scope !== 'assigned') throw new DomainError('PERMISSION_DENIED');
    const amount = amountText(input.amount);
    const now = this.clock.now();
    const receivedAt = new Date(input.receivedAt);
    // Ayar kendi bağlantısıyla okunur: işlem açılmadan önce (iç içe işlem yok).
    const skew = await this.settings.get('delivery.client_clock_skew_minutes', tenant.businessId);
    if (receivedAt.getTime() > now.getTime() + skew * MS_PER_MINUTE) {
      throw new DomainError('VALIDATION_FAILED', { reason: 'RECEIVED_AT_IN_FUTURE' });
    }
    return await withTenantTx(tenant, async (tx) => {
      if (!(await this.ledgerRepository.pairExistsTx(tx, tenant.businessId, input.buyerId))) {
        throw new DomainError('LEDGER_PAIR_NOT_FOUND');
      }
      if (
        scope === 'assigned' &&
        !(await this.ledgerRepository.counterpartyVisibleTx(
          tx,
          tenant.businessId,
          { side: 'seller', kind: 'assigned', membershipId: tenant.membershipId },
          input.buyerId,
        ))
      ) {
        throw new DomainError('NOT_FOUND');
      }
      const id = this.ids.next();
      const status = scope === 'all' ? 'posted' : 'pending_review';
      await this.repository.insertTx(tx, {
        id,
        sellerId: tenant.businessId,
        buyerId: input.buyerId,
        currencyCode: input.currency,
        amount,
        method: input.method,
        status,
        receivedAt,
        enteredByUserId: tenant.userId,
        deliveryId: null,
        note: input.note ?? null,
        now,
      });
      if (status === 'posted') {
        await this.postTx(tx, {
          id,
          sellerId: tenant.businessId,
          buyerId: input.buyerId,
          currency: input.currency,
          amount,
          userId: tenant.userId,
        });
      } else {
        for (const userId of await this.repository.reviewersTx(
          tx,
          tenant.businessId,
          tenant.userId,
        )) {
          await this.outbox.write(tx, {
            type: 'payment.pending_review',
            aggregateType: 'payment',
            aggregateId: id,
            businessIds: [tenant.businessId],
            payload: { paymentId: id, sellerId: tenant.businessId, buyerId: input.buyerId, userId },
          });
        }
      }
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'payment.created',
        targetType: 'payment',
        targetId: id,
        after: {
          buyerId: input.buyerId,
          status,
          method: input.method,
          amount,
          currency: input.currency,
          deliveryId: null,
        },
        context,
      });
      return sellerView(await this.mustFindTx(tx, id));
    });
  }

  /**
   * `POST /payments/{id}/review` (US-051 AC4; V14; M2). `FOR UPDATE`; `pending_review` değilse `409`;
   * giren kendi kaydına karar veremez (`403`). `post` → alacak + K1; `reject` → girene bildirim.
   */
  async review(
    tenant: TenantContext,
    paymentId: string,
    input: PaymentReviewInput,
    context: AuditRequestContext,
  ): Promise<PaymentView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const payment = await this.repository.lockForReviewTx(tx, tenant.businessId, paymentId);
      if (payment === undefined) throw new DomainError('NOT_FOUND');
      if (payment.status !== 'pending_review') throw new DomainError('INVALID_STATE_TRANSITION');
      if (payment.enteredByUserId === tenant.userId) {
        throw new DomainError('PERMISSION_DENIED', { reason: 'OWN_PAYMENT' });
      }
      const status = input.decision === 'post' ? 'posted' : 'rejected';
      await this.repository.decideTx(tx, paymentId, {
        status,
        reviewedBy: tenant.userId,
        reviewNote: input.note ?? null,
        now,
      });
      if (status === 'posted') {
        await this.postTx(tx, {
          id: payment.id,
          sellerId: payment.sellerId,
          buyerId: payment.buyerId,
          currency: payment.currencyCode,
          amount: payment.amount,
          userId: tenant.userId,
        });
      } else {
        await this.outbox.write(tx, {
          type: 'payment.rejected',
          aggregateType: 'payment',
          aggregateId: payment.id,
          businessIds: [payment.sellerId],
          payload: {
            paymentId: payment.id,
            sellerId: payment.sellerId,
            buyerId: payment.buyerId,
            userId: payment.enteredByUserId,
          },
        });
      }
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'payment.reviewed',
        targetType: 'payment',
        targetId: payment.id,
        before: { status: payment.status },
        after: { status, decision: input.decision },
        context,
      });
      return sellerView(await this.mustFindTx(tx, payment.id));
    });
  }

  /** `GET /payments` (`ledger.view`; E3: alıcı yalnız `posted`). */
  async list(tenant: TenantContext, query: PaymentsQuery): Promise<PaymentListView> {
    const side = tenant.capabilities.includes('seller') ? 'seller' : 'buyer';
    const viewScope = tenant.permissions.get('ledger.view');
    let scope: PaymentListScope;
    if (side === 'buyer') {
      scope = { side };
    } else if (viewScope === 'all') {
      scope = { side, kind: 'all' };
    } else if (viewScope === 'assigned') {
      scope = { side, kind: 'assigned', membershipId: tenant.membershipId };
    } else {
      return { items: [], nextCursor: null };
    }
    if (side === 'buyer' && query.status !== undefined && query.status !== 'posted') {
      return { items: [], nextCursor: null };
    }
    return await withTenantTx(tenant, async (tx) => {
      const rows = await this.repository.listTx(tx, tenant.businessId, scope, {
        status: query.status,
        counterpartyId: query.counterpartyId,
        cursor: query.cursor,
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const view = side === 'seller' ? sellerView : buyerView;
      return {
        items: page.map(view),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /**
   * F5.7a kapıda tahsilat (US-051 AC2; S3 = A; V12; M1; R66). Çağıranın (`delivery`) işleminde,
   * teslimat kilitli ve hâlâ `in_transit` iken: ödeme `posted` (nakit) + cari alacağı + kargocu
   * nakdi `held`. Para birimi siparişinki değilse `422`; işlem geri alınır (kanıt yazılmaz).
   */
  async postDoorCashTx(tx: Tx, tenant: TenantContext, input: DoorCashInput): Promise<PaymentRow> {
    if (input.cash.currency !== input.orderCurrency) {
      throw new DomainError('VALIDATION_FAILED', { reason: 'CASH_CURRENCY_MISMATCH' });
    }
    const amount = amountText(input.cash.amount);
    const now = this.clock.now();
    const id = this.ids.next();
    try {
      await this.repository.insertTx(tx, {
        id,
        sellerId: input.sellerId,
        buyerId: input.buyerId,
        currencyCode: input.cash.currency,
        amount,
        method: 'cash',
        status: 'posted',
        receivedAt: input.receivedAt,
        enteredByUserId: tenant.userId,
        deliveryId: input.deliveryId,
        note: null,
        now,
      });
    } catch (error) {
      if (pgErrorOf(error, '23505', 'payments_delivery_uq')) {
        throw new DomainError('INVALID_STATE_TRANSITION');
      }
      throw error;
    }
    await this.postTx(tx, {
      id,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      currency: input.cash.currency,
      amount,
      userId: tenant.userId,
    });
    await this.repository.insertCashTx(tx, {
      id: this.ids.next(),
      sellerId: input.sellerId,
      paymentId: id,
      deliveryId: input.deliveryId,
      buyerId: input.buyerId,
      courierMembershipId: tenant.membershipId,
      currencyCode: input.cash.currency,
      amount,
      now,
    });
    await this.audit.record(tx, {
      actor: { type: 'user', userId: tenant.userId },
      businessId: tenant.businessId,
      action: 'payment.created',
      targetType: 'payment',
      targetId: id,
      after: {
        buyerId: input.buyerId,
        status: 'posted',
        method: 'cash',
        amount,
        currency: input.cash.currency,
        deliveryId: input.deliveryId,
      },
    });
    return await this.mustFindTx(tx, id);
  }

  /** `GET /courier-cash` (`ledger.courier_cash.manage`). */
  async courierCash(tenant: TenantContext, query: CourierCashQuery): Promise<CourierCashListView> {
    return await this.cashPage(tenant, query, query.courierMembershipId);
  }

  /**
   * F5.7b `GET /courier-cash/mine` (`delivery.update_own`, #134 E8): yalnız çağıranın kargocu
   * üyeliği; süzgeç istemciden alınmaz (F5.7b-AC4).
   */
  async courierCashMine(
    tenant: TenantContext,
    query: CourierCashMineQuery,
  ): Promise<CourierCashListView> {
    return await this.cashPage(tenant, query, tenant.membershipId);
  }

  private async cashPage(
    tenant: TenantContext,
    query: CourierCashMineQuery,
    courierMembershipId: string | undefined,
  ): Promise<CourierCashListView> {
    return await withTenantTx(tenant, async (tx) => {
      const { rows, totals } = await this.repository.listCashTx(tx, tenant.businessId, {
        status: query.status,
        courierMembershipId,
        cursor: query.cursor,
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      return {
        items: page.map(cashView),
        totals: totals.map((total) => ({ amount: money(total.amount), currency: total.currency })),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /** `POST /courier-cash/{id}/hand-over` (US-051 AC3). `FOR UPDATE`; `held` değilse `409`. */
  async handOver(
    tenant: TenantContext,
    cashId: string,
    context: AuditRequestContext,
  ): Promise<CourierCashView> {
    const now = this.clock.now();
    return await withTenantTx(tenant, async (tx) => {
      const cash = await this.repository.lockCashTx(tx, tenant.businessId, cashId);
      if (cash === undefined) throw new DomainError('NOT_FOUND');
      if (cash.status !== 'held') throw new DomainError('INVALID_STATE_TRANSITION');
      const updated = await this.repository.handOverTx(tx, cashId, tenant.userId, now);
      await this.audit.record(tx, {
        actor: { type: 'user', userId: tenant.userId },
        businessId: tenant.businessId,
        action: 'courier_cash.handed_over',
        targetType: 'courier_cash',
        targetId: cashId,
        before: { status: 'held' },
        after: {
          status: 'handed_over',
          paymentId: cash.paymentId,
          courierMembershipId: cash.courierMembershipId,
          amount: money(cash.amount),
          currency: cash.currencyCode,
        },
        context,
      });
      return cashView(updated);
    });
  }

  /** Ödeme `posted`: alacak + perakendeci adminlerine `payment_posted` (K1 = A). */
  private async postTx(
    tx: Tx,
    payment: {
      readonly id: string;
      readonly sellerId: string;
      readonly buyerId: string;
      readonly currency: string;
      readonly amount: string;
      readonly userId: string;
    },
  ): Promise<void> {
    await this.ledger.postPaymentTx(tx, {
      paymentId: payment.id,
      sellerId: payment.sellerId,
      buyerId: payment.buyerId,
      currency: payment.currency,
      amount: payment.amount,
      createdBy: payment.userId,
    });
    for (const userId of await this.ledgerRepository.buyerAdminsTx(tx, payment.buyerId)) {
      await this.outbox.write(tx, {
        type: 'payment.posted',
        aggregateType: 'payment',
        aggregateId: payment.id,
        businessIds: [payment.sellerId, payment.buyerId],
        payload: {
          paymentId: payment.id,
          sellerId: payment.sellerId,
          buyerId: payment.buyerId,
          userId,
          amount: money(payment.amount),
          currency: payment.currency,
        },
      });
    }
  }

  private async mustFindTx(tx: Tx, id: string): Promise<PaymentRow> {
    const row = await this.repository.findTx(tx, id);
    if (row === undefined) throw new Error('payments: yazılan satır okunamadı');
    return row;
  }
}
