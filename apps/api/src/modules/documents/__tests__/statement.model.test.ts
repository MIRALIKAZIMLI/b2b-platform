// F5.8 ekstre içerik modeli ve PDF yerleşimi (birim; US-052 AC1, V15, Mimar E2, C1, C2): para
// birimi başına bölüm, devir, yürüyen bakiye, dönem toplamı ve sonu, sipariş no, gerekçe, tarih
// satıcının gününde, boş dönem, özet içerikle değişir ve üretim saatinden bağımsızdır; üç dilde PDF,
// çok sayfa.
import { DOCUMENT_LANGUAGES } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { extractPdfText } from '../../../../test/pdf-text';
import { STATEMENT_MESSAGES } from '../../i18n';
import { buildStatementModel, type StatementSourceEntry, statementHash } from '../statement.model';
import { renderStatement } from '../statement.renderer';

function labelsFor(language: (typeof DOCUMENT_LANGUAGES)[number]) {
  return Object.fromEntries(
    Object.entries(STATEMENT_MESSAGES).map(([key, text]) => [key, text[language]]),
  ) as Record<keyof typeof STATEMENT_MESSAGES, string>;
}

const parties = {
  sellerLegalName: 'Şəki Ticarət MMC',
  sellerVoen: '1234567891',
  sellerTimezone: 'Asia/Baku',
  buyerLegalName: 'Gəncə Market',
  buyerVoen: '9876543212',
};

function entry(input: Partial<StatementSourceEntry> & { postedAt: string }): StatementSourceEntry {
  return {
    currency: 'AZN',
    type: 'adjustment',
    debit: '0.00',
    credit: '0.00',
    orderNumber: null,
    note: null,
    runningBalance: '0.00',
    ...input,
  };
}

const entries: StatementSourceEntry[] = [
  // 2026-11-30 21:00 UTC = 2026-12-01 01:00 Bakı.
  entry({
    type: 'order_delivered',
    debit: '120.00',
    orderNumber: '2026-000045',
    postedAt: '2026-11-30T21:00:00.000Z',
    runningBalance: '170.00',
  }),
  entry({
    currency: 'USD',
    debit: '7.00',
    postedAt: '2026-12-02T08:00:00.000Z',
    runningBalance: '7.00',
  }),
  entry({
    type: 'payment',
    credit: '200.00',
    postedAt: '2026-12-05T08:00:00.000Z',
    runningBalance: '-30.00',
  }),
  entry({
    type: 'reversal',
    debit: '5.00',
    note: '  Səhv məbləğ  ',
    postedAt: '2026-12-06T08:00:00.000Z',
    runningBalance: '-25.00',
  }),
];

const base = {
  language: 'az' as const,
  labels: labelsFor('az'),
  from: '2026-12-01',
  to: '2026-12-31',
  parties,
  carry: [{ currency: 'AZN', amount: '50.00' }],
  entries,
};

describe('F5.8 ekstre modeli', () => {
  it('US-052-AC1 para birimi başına bölüm (sıralı): devir, satırlar, toplam, dönem sonu; tarih Bakı günü; sipariş no ve gerekçe', () => {
    const model = buildStatementModel(base);
    expect(model.periodFrom).toBe('01.12.2026');
    expect(model.periodTo).toBe('31.12.2026');
    expect(model.seller).toEqual({ legalName: 'Şəki Ticarət MMC', voen: '1234567891' });
    expect(model.sections.map((s) => s.currency)).toEqual(['AZN', 'USD']);
    const [azn, usd] = model.sections;
    expect(azn).toMatchObject({
      opening: '50.00',
      totalDebit: '125.00',
      totalCredit: '200.00',
      closing: '-25.00',
    });
    expect(azn?.lines).toEqual([
      {
        date: '01.12.2026',
        description: 'Çatdırılmış sifariş · Sifariş № 2026-000045',
        debit: '120.00',
        credit: '',
        balance: '170.00',
      },
      { date: '05.12.2026', description: 'Ödəniş', debit: '', credit: '200.00', balance: '-30.00' },
      {
        date: '06.12.2026',
        description: 'Ləğv qeydi · Səhv məbləğ',
        debit: '5.00',
        credit: '',
        balance: '-25.00',
      },
    ]);
    // Devri olmayan para birimi 0'dan başlar.
    expect(usd).toMatchObject({ opening: '0.00', closing: '7.00', totalDebit: '7.00' });
  });

  it('US-052-AC1 hareketsiz dönem: devir varsa dönem sonu = devir; hiçbir şey yoksa bölüm yok', () => {
    const quiet = buildStatementModel({ ...base, entries: [] });
    expect(quiet.sections).toEqual([
      {
        currency: 'AZN',
        opening: '50.00',
        lines: [],
        totalDebit: '0.00',
        totalCredit: '0.00',
        closing: '50.00',
      },
    ]);
    expect(buildStatementModel({ ...base, entries: [], carry: [] }).sections).toEqual([]);
  });

  it('F5.8-C2 özet: aynı içerik aynı özet; satır, dönem, dil, ünvan, VÖEN değişince değişir', () => {
    const hash = statementHash(buildStatementModel(base));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(statementHash(buildStatementModel(base))).toBe(hash);
    const variants = [
      { ...base, to: '2026-12-30' },
      { ...base, language: 'ru' as const, labels: labelsFor('ru') },
      { ...base, parties: { ...parties, buyerVoen: '9876543222' } },
      { ...base, parties: { ...parties, sellerLegalName: 'Şəki Ticarət ASC' } },
      { ...base, entries: entries.slice(1) },
      { ...base, carry: [{ currency: 'AZN', amount: '51.00' }] },
    ];
    for (const variant of variants) {
      expect(statementHash(buildStatementModel(variant))).not.toBe(hash);
    }
  });

  it('US-052-AC1 PDF üç dilde: başlık, taraflar, bölüm, devir, satır, bilgi notu; çok satırda birden fazla sayfa', async () => {
    for (const language of DOCUMENT_LANGUAGES) {
      const model = buildStatementModel({ ...base, language, labels: labelsFor(language) });
      const pdf = await extractPdfText(await renderStatement(model));
      for (const expected of [
        STATEMENT_MESSAGES['documents.statement.title'][language],
        'Şəki Ticarət MMC',
        '9876543212',
        STATEMENT_MESSAGES['documents.statement.opening'][language],
        'Səhv məbləğ',
        '-25.00',
        STATEMENT_MESSAGES['documents.statement.info_only'][language],
      ]) {
        expect(pdf.text, `${language}: ${expected}`).toContain(expected);
      }
    }
    const many = Array.from({ length: 120 }, (_, index) =>
      entry({
        debit: '1.00',
        postedAt: '2026-12-10T08:00:00.000Z',
        runningBalance: `${String(51 + index)}.00`,
      }),
    );
    const pdf = await extractPdfText(
      await renderStatement(buildStatementModel({ ...base, entries: many })),
    );
    expect(pdf.pages).toBeGreaterThan(1);
    expect(pdf.text).toContain('170.00');
    expect(pdf.text).toContain(`Səhifə ${String(pdf.pages)} / ${String(pdf.pages)}`);
  });
});
