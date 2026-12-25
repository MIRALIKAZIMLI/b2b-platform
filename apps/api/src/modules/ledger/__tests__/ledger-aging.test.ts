// F5.6a FIFO yaşlandırma ve tutar kuralı (birim). Tablo testleri: alacak en eski vadeden düşer;
// "bugün" sınırları; fazla alacak; 0,1 + 0,2 ve numeric(14,2) sınırı (R65, US-050 AC3, AC10).
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../core/errors/domain-error';
import { add, fromDecimalString, LINE_TOTAL_SCALE, toDecimalString } from '../../../core/money';
import { addDays, ageFifo, type DebitBucket, ledgerDay } from '../ledger-aging';
import { assertLedgerAmount } from '../ledger.service';

const TODAY = '2026-12-25';

function debits(rows: readonly (readonly [string, string])[]): DebitBucket[] {
  return rows.map(([dueDay, amount]) => ({ dueDay, amount: fromDecimalString(amount) }));
}

function aged(rows: readonly (readonly [string, string])[], credit: string) {
  const result = ageFifo(debits(rows), fromDecimalString(credit), TODAY);
  return {
    balance: toDecimalString(result.balance, LINE_TOTAL_SCALE),
    overdue: toDecimalString(result.overdue, LINE_TOTAL_SCALE),
    dueNext7Days: toDecimalString(result.dueNext7Days, LINE_TOTAL_SCALE),
  };
}

describe('F5.6a FIFO yaşlandırma', () => {
  it.each([
    {
      name: 'alacak yok: geçmiş vade gecikmiş, 7 gün içi yaklaşan, sonrası hiçbiri',
      rows: [
        ['2026-12-01', '100.00'],
        ['2026-12-28', '50.00'],
        ['2027-01-10', '30.00'],
      ],
      credit: '0',
      expected: { balance: '180.00', overdue: '100.00', dueNext7Days: '50.00' },
    },
    {
      name: 'alacak en eski borçtan düşer (sıra verilişe değil vadeye bağlı)',
      rows: [
        ['2026-12-28', '50.00'],
        ['2026-12-01', '100.00'],
      ],
      credit: '120.00',
      expected: { balance: '30.00', overdue: '0.00', dueNext7Days: '30.00' },
    },
    {
      name: 'alacak kovanın bir kısmını kapatır',
      rows: [
        ['2026-11-01', '100.00'],
        ['2026-12-10', '100.00'],
      ],
      credit: '150.00',
      expected: { balance: '50.00', overdue: '50.00', dueNext7Days: '0.00' },
    },
    {
      name: 'bugün vadeli borç gecikmiş değil, yaklaşan',
      rows: [[TODAY, '10.00']],
      credit: '0',
      expected: { balance: '10.00', overdue: '0.00', dueNext7Days: '10.00' },
    },
    {
      name: 'bugün + 7 dahil, + 8 hariç',
      rows: [
        ['2027-01-01', '7.00'],
        ['2027-01-02', '8.00'],
      ],
      credit: '0',
      expected: { balance: '15.00', overdue: '0.00', dueNext7Days: '7.00' },
    },
    {
      name: 'dün vadeli borç gecikmiş',
      rows: [['2026-12-24', '1.00']],
      credit: '0',
      expected: { balance: '1.00', overdue: '1.00', dueNext7Days: '0.00' },
    },
    {
      name: 'alacak borcu aşar: bakiye eksi, gecikme ve yaklaşan sıfır',
      rows: [['2026-12-01', '40.00']],
      credit: '100.00',
      expected: { balance: '-60.00', overdue: '0.00', dueNext7Days: '0.00' },
    },
    {
      name: 'yalnız alacak (borç yok)',
      rows: [],
      credit: '25.50',
      expected: { balance: '-25.50', overdue: '0.00', dueNext7Days: '0.00' },
    },
  ] as const)('US-050-AC3 $name', ({ rows, credit, expected }) => {
    expect(aged(rows, credit)).toEqual(expected);
  });

  it('US-050-AC3 "bugün" toptancının saat diliminde (UTC gece yarısı öncesi Bakü ertesi gün)', () => {
    const instant = new Date('2026-12-24T21:30:00Z');
    expect(ledgerDay(instant, 'Asia/Baku')).toBe('2026-12-25');
    expect(ledgerDay(instant, 'UTC')).toBe('2026-12-24');
  });

  it('US-050-AC3 gün ekleme ay ve yıl sınırını aşar', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-02-25', 7)).toBe('2028-03-03');
  });
});

describe('F5.6a tutar kuralı', () => {
  it('F5.6a-AC10 0,1 + 0,2 tam 0,30 (Decimal, number yok)', () => {
    const sum = add(fromDecimalString('0.1'), fromDecimalString('0.2'));
    expect(toDecimalString(sum, LINE_TOTAL_SCALE)).toBe('0.30');
    const result = ageFifo(
      debits([
        ['2026-12-01', '0.10'],
        ['2026-12-01', '0.20'],
      ]),
      fromDecimalString('0.3'),
      TODAY,
    );
    expect(toDecimalString(result.balance, LINE_TOTAL_SCALE)).toBe('0.00');
  });

  it('F5.6a-AC10 numeric(14,2) sınırı: 999999999999.99 geçer, üstü ve 3 ondalık VALIDATION_FAILED', () => {
    expect(() => {
      assertLedgerAmount(fromDecimalString('999999999999.99'));
    }).not.toThrow();
    for (const bad of ['1000000000000.00', '1.005', '0', '0.00']) {
      expect(() => {
        assertLedgerAmount(fromDecimalString(bad));
      }).toThrow(DomainError);
    }
    try {
      assertLedgerAmount(fromDecimalString('1000000000000'));
    } catch (error) {
      expect(error).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });

  it('F5.6a-AC10 büyük tutarlarda toplam kesin kalır', () => {
    const result = ageFifo(
      debits([
        ['2026-01-01', '999999999999.99'],
        ['2026-01-02', '0.01'],
      ]),
      fromDecimalString('0.01'),
      TODAY,
    );
    expect(toDecimalString(result.balance, LINE_TOTAL_SCALE)).toBe('999999999999.99');
    expect(toDecimalString(result.overdue, LINE_TOTAL_SCALE)).toBe('999999999999.99');
  });
});
