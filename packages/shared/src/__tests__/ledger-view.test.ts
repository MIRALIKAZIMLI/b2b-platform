// F5.6b cari ekranı kuralları (web; mobil F5.6c aynısını kullanır). Sunucu yine doğrular.
import { describe, expect, it } from 'vitest';
import { formatMoney } from '../format';
import {
  ledgerAdjustmentSchema,
  ledgerOpeningBalanceSchema,
  type LedgerBalanceView,
} from '../ledger';
import {
  canAdjustLedger,
  canViewLedger,
  checkLedgerForm,
  filterLedgerGroups,
  groupLedgerBalances,
  ledgerAbs,
  ledgerBalanceLabel,
  ledgerCell,
  ledgerCursorBefore,
  ledgerDefaultRange,
  ledgerSign,
  ledgerSubmitErrorTarget,
  ledgerTotalsByCurrency,
  normalizeLedgerAmount,
} from '../ledger-view';
import { visibleMenu } from '../menu';

const BUYER = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b';
const AZN = { code: 'AZN', symbol: '₼', decimals: 2 };

function row(partial: Partial<LedgerBalanceView>): LedgerBalanceView {
  return {
    counterpartyId: BUYER,
    counterpartyName: 'Market',
    connectionStatus: 'active',
    currency: 'AZN',
    balance: '0.00',
    overdue: '0.00',
    dueNext7Days: '0.00',
    ...partial,
  };
}

const perms = (...codes: string[]) => codes.map((code) => ({ code }));

describe('F5.6b-AC2 görünürlük', () => {
  it('F5.6b-AC2 ledger.view yoksa menüde Cari / Borcum yok, sayfa no_access', () => {
    expect(canViewLedger(perms('orders.view'))).toBe(false);
    expect(visibleMenu('seller', ['orders.view']).map((item) => item.key)).not.toContain('ledger');
    expect(visibleMenu('buyer', ['orders.view']).map((item) => item.key)).not.toContain('my_debt');
  });

  it('F5.6b-AC2 ledger.view varsa menü öğesi /ledger adresine gider', () => {
    expect(canViewLedger(perms('ledger.view'))).toBe(true);
    const seller = visibleMenu('seller', ['ledger.view']).find((item) => item.key === 'ledger');
    const buyer = visibleMenu('buyer', ['ledger.view']).find((item) => item.key === 'my_debt');
    expect(seller).toMatchObject({ ready: true, path: 'ledger' });
    expect(buyer).toMatchObject({ ready: true, path: 'ledger' });
  });

  it('F5.6b-AC2 düğmeler yalnız toptancıda ve ledger.adjust ile', () => {
    expect(canAdjustLedger(perms('ledger.view'), 'seller')).toBe(false);
    expect(canAdjustLedger(perms('ledger.view', 'ledger.adjust'), 'seller')).toBe(true);
    expect(canAdjustLedger(perms('ledger.view', 'ledger.adjust'), 'buyer')).toBe(false);
  });
});

describe('F5.6b-AC4 tutarlar number olmadan', () => {
  it('F5.6b-AC4 0,1 + 0,2 toplamı tam 0.30', () => {
    const totals = ledgerTotalsByCurrency([
      row({ balance: '0.10', overdue: '0.10' }),
      row({ counterpartyId: 'x', balance: '0.20', overdue: '0.20', dueNext7Days: '0.20' }),
    ]);
    expect(totals).toEqual([
      { currency: 'AZN', balance: '0.30', overdue: '0.30', dueNext7Days: '0.20' },
    ]);
  });

  it('F5.6b-AC4 14,2 sınırındaki tutarlar kaybolmadan toplanır ve biçimlenir', () => {
    const totals = ledgerTotalsByCurrency([
      row({ balance: '999999999999.99' }),
      row({ counterpartyId: 'x', balance: '0.01' }),
    ]);
    expect(totals[0]?.balance).toBe('1000000000000.00');
    expect(
      formatMoney({ amount: ledgerAbs('-999999999999.99'), currency: 'AZN' }, 'az', AZN),
    ).toMatch(/999.999.999.999,99/);
  });

  it('F5.6b-AC4 para birimi başına ayrı toplam, AZN önce', () => {
    const totals = ledgerTotalsByCurrency([
      row({ currency: 'USD', balance: '5.00' }),
      row({ currency: 'AZN', balance: '7.50' }),
      row({ currency: 'EUR', balance: '1.00' }),
    ]);
    expect(totals.map((total) => total.currency)).toEqual(['AZN', 'EUR', 'USD']);
  });

  it('F5.6b-AC4 işaret, mutlak değer ve boş hücre', () => {
    expect(ledgerSign('-0.00')).toBe('zero');
    expect(ledgerSign('-12.50')).toBe('negative');
    expect(ledgerSign('0.01')).toBe('positive');
    expect(ledgerAbs('-12.5')).toBe('12.50');
    expect(ledgerCell('0.00')).toBeNull();
    expect(ledgerCell('3.1')).toBe('3.10');
  });
});

describe('US-050-AC3 bakiye dili ve liste', () => {
  it('US-050-AC3 toptancı Alacağımız / Avans, perakendeci Borcum / Avansım', () => {
    expect(ledgerBalanceLabel('seller', '12.00')).toBe('receivable');
    expect(ledgerBalanceLabel('seller', '-1.00')).toBe('advance_received');
    expect(ledgerBalanceLabel('buyer', '12.00')).toBe('debt');
    expect(ledgerBalanceLabel('buyer', '-1.00')).toBe('advance_paid');
    expect(ledgerBalanceLabel('buyer', '0.00')).toBe('settled');
  });

  it('US-050-AC3 karşı taraf başına tek kart; iptal edilmiş bağlantı listede kalır', () => {
    const groups = groupLedgerBalances([
      row({ currency: 'AZN', balance: '10.00' }),
      row({ currency: 'USD', balance: '2.00' }),
      row({ counterpartyId: 'b', counterpartyName: 'Köhnə Topdan', connectionStatus: 'cancelled' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.lines.map((line) => line.currency)).toEqual(['AZN', 'USD']);
    expect(groups[1]?.connectionStatus).toBe('cancelled');
  });

  it('US-050-AC3 istemci araması harf büyüklüğü ve İ/ı fark etmez; yalnız gecikmiş süzgeci', () => {
    const groups = groupLedgerBalances([
      row({ counterpartyName: 'İnci Market', overdue: '5.00' }),
      row({ counterpartyId: 'b', counterpartyName: 'Bakı Topdan' }),
    ]);
    expect(filterLedgerGroups(groups, 'inci').map((g) => g.counterpartyName)).toEqual([
      'İnci Market',
    ]);
    expect(filterLedgerGroups(groups, 'BAKI').map((g) => g.counterpartyName)).toEqual([
      'Bakı Topdan',
    ]);
    expect(filterLedgerGroups(groups, '', { onlyOverdue: true })).toHaveLength(1);
  });

  it('US-050-AC2 tek karşı taraf imleci kimliğin bir öncesidir', () => {
    expect(ledgerCursorBefore('0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b')).toBe(
      '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2a',
    );
    expect(ledgerCursorBefore('0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1000')).toBe(
      '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f0fff',
    );
    expect(ledgerCursorBefore('00000000-0000-0000-0000-000000000000')).toBeUndefined();
  });

  it('US-050-AC2 varsayılan aralık toptancının gününde son 90 gün', () => {
    // 2026-12-25 21:30 UTC = Bakı'da 26 Aralık 01:30.
    const now = new Date('2026-12-25T21:30:00Z');
    expect(ledgerDefaultRange(now, 'Asia/Baku')).toEqual({ from: '2026-09-27', to: '2026-12-26' });
    expect(ledgerDefaultRange(now, 'UTC', 7)).toEqual({ from: '2026-12-18', to: '2026-12-25' });
  });
});

describe('F5.6b-AC1 açılış ve düzeltme formu', () => {
  const ctx = { buyerId: BUYER, currency: 'AZN' };
  const base = { side: 'debit' as const, amount: '12,50', note: ' Köhnə borc ' };

  it.each([
    ['', 'amount_required'],
    ['abc', 'amount_format'],
    ['1.234', 'amount_format'],
    ['1,2,3', 'amount_format'],
    ['-5', 'amount_format'],
    ['0', 'amount_positive'],
    ['0.00', 'amount_positive'],
    ['1000000000000', 'amount_too_large'],
  ])('F5.6b-AC1 tutar %j → %s', (amount, error) => {
    const check = checkLedgerForm('adjustment', { ...base, amount }, ctx);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.amount).toBe(error);
  });

  it.each([
    ['12,50', '12.5'],
    ['1 234.5', '1234.5'],
    ['007', '7'],
    ['999999999999.99', '999999999999.99'],
    ['0.01', '0.01'],
  ])('F5.6b-AC1 tutar %j → gövdede %s (sunucu şemasından geçer)', (amount, expected) => {
    const check = checkLedgerForm('adjustment', { ...base, amount }, ctx);
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.body.amount).toBe(expected);
      expect(ledgerAdjustmentSchema.safeParse(check.body).success).toBe(true);
    }
  });

  it('F5.6b-AC1 gerekçe ve taraf zorunlu, gerekçe en çok 500', () => {
    const check = checkLedgerForm('adjustment', { side: '', amount: '1', note: '   ' }, ctx);
    expect(check).toEqual({ ok: false, errors: { side: 'side_required', note: 'note_required' } });
    const long = checkLedgerForm('adjustment', { ...base, note: 'x'.repeat(501) }, ctx);
    expect(!long.ok && long.errors.note).toBe('note_too_long');
  });

  it('F5.6b-AC1 açılışta vade isteğe bağlı (K1 = A); geçersiz tarih hata', () => {
    const empty = checkLedgerForm('opening', { ...base, dueDate: '' }, ctx);
    expect(empty).toEqual({
      ok: true,
      body: {
        buyerId: BUYER,
        currency: 'AZN',
        side: 'debit',
        amount: '12.5',
        note: 'Köhnə borc',
        dueDate: null,
      },
    });
    if (empty.ok) expect(ledgerOpeningBalanceSchema.safeParse(empty.body).success).toBe(true);
    const dated = checkLedgerForm('opening', { ...base, dueDate: '2027-01-31' }, ctx);
    expect(dated.ok && dated.body.dueDate).toBe('2027-01-31');
    const bad = checkLedgerForm('opening', { ...base, dueDate: '2027-02-30' }, ctx);
    expect(!bad.ok && bad.errors.dueDate).toBe('due_date_invalid');
  });

  it('F5.6b-AC1 düzeltmede vade alanı gövdeye girmez', () => {
    const check = checkLedgerForm('adjustment', { ...base, dueDate: '2027-01-31' }, ctx);
    expect(check.ok && 'dueDate' in check.body).toBe(false);
  });

  it('F5.6b-AC3 409 LEDGER_OPENING_EXISTS ayrı bilgiye, doğrulama forma iner', () => {
    expect(ledgerSubmitErrorTarget('LEDGER_OPENING_EXISTS')).toBe('opening_exists');
    expect(ledgerSubmitErrorTarget('VALIDATION_FAILED')).toBe('form');
    expect(ledgerSubmitErrorTarget('LEDGER_PAIR_NOT_FOUND')).toBe('general');
  });

  it('normalizeLedgerAmount boşluk ve virgül', () => {
    expect(normalizeLedgerAmount(' 1\u00a0000,5 ')).toBe('1000.5');
  });
});
