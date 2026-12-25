// Cari yaşlandırma (F5.6a; ADR-0020 m.4, state-machines §3 VARSAYIM; R65; Mimar E1). Saf fonksiyon:
// çift + para birimi başına toplam alacak, borçlara vade günü sırasıyla (en eski önce) düşülür (FIFO).
// Kalan borçta vade < bugün → `overdue`; bugün ≤ vade ≤ bugün + 7 → `dueNext7Days`. Vadesiz borç
// (düzeltme, alacağın ters kaydı, vadesiz açılış) kayıt günü vadeli gelir (SQL gruplaması). Alacak
// borcu aşarsa fazlası vadesizdir (bakiye eksi). Günler `YYYY-MM-DD`, toptancının saat diliminde.
import { add, compare, type Money, subtract, ZERO } from '../../core/money';

export const DUE_SOON_DAYS = 7;

export interface DebitBucket {
  /** Vade günü (`YYYY-MM-DD`). */
  readonly dueDay: string;
  readonly amount: Money;
}

export interface Aging {
  readonly balance: Money;
  readonly overdue: Money;
  readonly dueNext7Days: Money;
}

/** `instant` anının `timeZone` içindeki takvim günü (`YYYY-MM-DD`). */
export function ledgerDay(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Takvim gününe gün ekler (`YYYY-MM-DD`; saat dilimi yok). */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/**
 * FIFO yaşlandırma. `debits` sırası önemsiz (vade gününe göre sıralanır); aynı gün birden çok kova
 * toplanmış sayılır. Tutarlar eksi olamaz (CHECK).
 */
export function ageFifo(debits: readonly DebitBucket[], totalCredit: Money, today: string): Aging {
  const sorted = [...debits].sort((a, b) =>
    a.dueDay < b.dueDay ? -1 : a.dueDay > b.dueDay ? 1 : 0,
  );
  const soonLimit = addDays(today, DUE_SOON_DAYS);
  let remainingCredit = totalCredit;
  let totalDebit = ZERO;
  let overdue = ZERO;
  let dueNext7Days = ZERO;
  for (const bucket of sorted) {
    totalDebit = add(totalDebit, bucket.amount);
    let open = bucket.amount;
    if (compare(remainingCredit, ZERO) > 0) {
      if (compare(remainingCredit, open) >= 0) {
        remainingCredit = subtract(remainingCredit, open);
        open = ZERO;
      } else {
        open = subtract(open, remainingCredit);
        remainingCredit = ZERO;
      }
    }
    if (compare(open, ZERO) === 0) continue;
    if (bucket.dueDay < today) overdue = add(overdue, open);
    else if (bucket.dueDay <= soonLimit) dueNext7Days = add(dueNext7Days, open);
  }
  return { balance: subtract(totalDebit, totalCredit), overdue, dueNext7Days };
}
