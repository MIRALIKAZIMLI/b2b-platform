// Cari (F5.6a; data-model §4.14, ADR-0020; openapi `ledger` etiketi; US-050). API isteği burada
// doğrulanır; web (F5.6b) ve mobil "Borcum" (F5.6c) ekranları aynı türleri kullanır. Tutarlar
// openapi `Decimal` metnidir; istemcide `number`'a çevrilmez.
import { z } from 'zod';

export const LEDGER_ENTRY_TYPES = [
  'order_delivered',
  'payment',
  'adjustment',
  'reversal',
  'opening_balance',
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const LEDGER_SIDES = ['debit', 'credit'] as const;
export type LedgerSide = (typeof LEDGER_SIDES)[number];

/** `numeric(14,2)`: en çok 12 tam hane, 2 ondalık; sıfırdan büyük (taşma 422, Mimar notu 1). */
export const LEDGER_AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
export const LEDGER_NOTE_MAX = 500;
export const LEDGER_PAGE_MAX = 100;
export const LEDGER_PAGE_DEFAULT = 50;

const amountSchema = z
  .string()
  .regex(LEDGER_AMOUNT_PATTERN)
  .refine((value) => /[1-9]/.test(value), { message: 'amount_must_be_positive' });
const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const noteSchema = z.string().trim().min(1).max(LEDGER_NOTE_MAX);

/** `POST /ledger/opening-balances` (S5 = A; K1 = A: vade isteğe bağlı). */
export const ledgerOpeningBalanceSchema = z.strictObject({
  buyerId: z.uuid(),
  currency: currencySchema,
  side: z.enum(LEDGER_SIDES),
  amount: amountSchema,
  dueDate: z.iso.date().nullable().optional(),
  note: noteSchema,
});
export type LedgerOpeningBalanceInput = z.infer<typeof ledgerOpeningBalanceSchema>;

/** `POST /ledger/adjustments` (S6 = A). */
export const ledgerAdjustmentSchema = z.strictObject({
  buyerId: z.uuid(),
  currency: currencySchema,
  side: z.enum(LEDGER_SIDES),
  amount: amountSchema,
  note: noteSchema,
});
export type LedgerAdjustmentInput = z.infer<typeof ledgerAdjustmentSchema>;

/** `GET /ledger/balances`. */
export const ledgerBalancesQuerySchema = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(LEDGER_PAGE_DEFAULT),
});
export type LedgerBalancesQuery = z.infer<typeof ledgerBalancesQuerySchema>;

/** `GET /ledger/entries` (US-050 AC2); `from` / `to` toptancının günü, dahil. */
export const ledgerEntriesQuerySchema = z
  .strictObject({
    counterpartyId: z.uuid(),
    currency: currencySchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(LEDGER_PAGE_DEFAULT),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    message: 'from_after_to',
    path: ['to'],
  });
export type LedgerEntriesQuery = z.infer<typeof ledgerEntriesQuerySchema>;

/** openapi `Balance`. `balance = Σborç − Σalacak` (artı = perakendeci borçlu). */
export interface LedgerBalanceView {
  readonly counterpartyId: string;
  readonly counterpartyName: string;
  readonly connectionStatus: 'active' | 'cancelled';
  readonly currency: string;
  readonly balance: string;
  readonly overdue: string;
  readonly dueNext7Days: string;
}

export interface LedgerBalanceListView {
  readonly items: readonly LedgerBalanceView[];
  readonly nextCursor: string | null;
}

/** openapi `LedgerEntry`. */
export interface LedgerEntryView {
  readonly id: string;
  readonly counterpartyId: string;
  readonly currency: string;
  readonly type: LedgerEntryType;
  readonly debit: string;
  readonly credit: string;
  readonly orderId: string | null;
  readonly paymentId: string | null;
  readonly reversesEntryId: string | null;
  readonly dueDate: string | null;
  readonly note: string | null;
  readonly postedAt: string;
}

export interface LedgerEntryRowView extends LedgerEntryView {
  readonly runningBalance: string;
}

/** openapi `LedgerEntryPage`. */
export interface LedgerEntryPageView {
  readonly counterpartyId: string;
  readonly openingCarry: readonly { readonly amount: string; readonly currency: string }[];
  readonly items: readonly LedgerEntryRowView[];
  readonly nextCursor: string | null;
}
