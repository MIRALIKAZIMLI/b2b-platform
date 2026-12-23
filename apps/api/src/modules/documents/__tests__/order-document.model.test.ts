// F4.7 içerik modeli (birim): onaylı miktarla tutar, 0'a inen satır, lot / son kullanma, tarih
// toptancının saat diliminde, iletişim yok, özet içerikle değişir (US-044 AC1, AC2; plan T4, T6).
import { DOCUMENT_LANGUAGES } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_MESSAGES } from '../../i18n';
import {
  buildOrderDocumentModel,
  documentDate,
  type OrderDocumentSourceItem,
  orderDocumentHash,
  quantityText,
  unitPriceText,
} from '../order-document.model';

export function labelsFor(language: (typeof DOCUMENT_LANGUAGES)[number]) {
  return Object.fromEntries(
    Object.entries(DOCUMENT_MESSAGES).map(([key, text]) => [key, text[language]]),
  ) as Record<keyof typeof DOCUMENT_MESSAGES, string>;
}

const order = {
  number: '2026-000123',
  currencyCode: 'AZN',
  vatIncluded: true,
  subtotal: '16.95',
  discountTotal: '2.00',
  vatTotal: '3.05',
  total: '20.00',
  // 2026-12-31 22:30 UTC = 2027-01-01 02:30 Bakı (UTC+4).
  submittedAt: new Date('2026-12-31T22:30:00Z'),
  branchName: 'Mərkəz filialı',
  addressLine: 'Bakı, Nizami küç. 5',
};

const parties = {
  sellerLegalName: 'Şəki Ticarət MMC',
  sellerVoen: '1234567891',
  sellerTimezone: 'Asia/Baku',
  buyerLegalName: 'Gəncə Market',
  buyerVoen: '9876543212',
};

function item(overrides: Partial<OrderDocumentSourceItem> = {}): OrderDocumentSourceItem {
  return {
    name: { az: 'Çay "Azərçay" 100 q', ru: 'Чай «Азерчай» 100 г' },
    unitCode: 'H87',
    unitAbbreviation: { az: 'əd', ru: 'шт', tr: 'adet' },
    qtyOrdered: '10.000',
    qtyApproved: '4.000',
    unitPrice: '5.0000',
    baseUnitPrice: '5.5000',
    vatRate: '18.00',
    vatIncluded: true,
    lotNo: 'L-77',
    expiryDate: '2027-03-01',
    ...overrides,
  };
}

function build(items: OrderDocumentSourceItem[], language: 'az' | 'ru' | 'tr' = 'az') {
  return buildOrderDocumentModel({ language, labels: labelsFor(language), order, items, parties });
}

describe('F4.7 belge içerik modeli', () => {
  it('US-044-AC1: tutar onaylı miktarla, indirim taban fiyattan; ad ve birim dilde', () => {
    const model = build([item()], 'ru');
    expect(model.lines).toEqual([
      {
        no: 1,
        name: 'Чай «Азерчай» 100 г',
        unit: 'шт',
        qty: '4',
        unitPrice: '5.00',
        discount: '2.00',
        amount: '20.00',
        lotNo: 'L-77',
        expiryDate: '01.03.2027',
      },
    ]);
    expect(model.seller).toEqual({ legalName: 'Şəki Ticarət MMC', voen: '1234567891' });
    expect(model.totals.total).toBe('20.00');
  });

  it('US-044-AC1: dilde ad yoksa az; kısaltma yoksa birim kodu', () => {
    const model = build([item({ unitAbbreviation: null })], 'tr');
    expect(model.lines[0]?.name).toBe('Çay "Azərçay" 100 q');
    expect(model.lines[0]?.unit).toBe('H87');
  });

  it('US-044-AC1: kısmi onayda 0 yapılan satır belgeye girmez; onaysız satır sipariş miktarıyla', () => {
    const model = build([item({ qtyApproved: '0.000' }), item({ qtyApproved: null })]);
    expect(model.lines).toHaveLength(1);
    expect(model.lines[0]).toMatchObject({ no: 1, qty: '10', amount: '50.00', discount: '5.00' });
  });

  it('US-044-AC2: lot ve son kullanma yoksa boş', () => {
    const model = build([item({ lotNo: null, expiryDate: null, baseUnitPrice: '5.0000' })]);
    expect(model.lines[0]).toMatchObject({ lotNo: null, expiryDate: null, discount: '' });
  });

  it('US-044-AC1: tarih toptancının saat diliminde (gün.ay.yıl)', () => {
    expect(build([item()]).date).toBe('01.01.2027');
    expect(documentDate(new Date('2026-12-31T22:30:00Z'), 'UTC')).toBe('31.12.2026');
  });

  it('F4.7-R53: modelde iletişim adı ve telefonu yok, yalnız şube ve adres', () => {
    const text = JSON.stringify(build([item()]));
    expect(text).toContain('Bakı, Nizami küç. 5');
    expect(text).not.toMatch(/contact|phone|\+994/i);
  });

  it('F4.7-AC5: özet aynı içerikte aynı, lot / miktar / dil değişince farklı', () => {
    const base = orderDocumentHash(build([item()]));
    expect(orderDocumentHash(build([item()]))).toBe(base);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(orderDocumentHash(build([item({ lotNo: 'L-78' })]))).not.toBe(base);
    expect(orderDocumentHash(build([item({ qtyApproved: '3.000' })]))).not.toBe(base);
    expect(orderDocumentHash(build([item()], 'ru'))).not.toBe(base);
  });

  it('F4.7 gösterim yardımcıları', () => {
    expect(quantityText('10.000')).toBe('10');
    expect(quantityText('2.500')).toBe('2.5');
    expect(quantityText('7')).toBe('7');
    expect(unitPriceText('12.5000')).toBe('12.50');
    expect(unitPriceText('1.2345')).toBe('1.2345');
    expect(unitPriceText('3')).toBe('3.00');
  });

  it('US-044-AC3: üç dilde "vergi faturası değildir" metni var', () => {
    for (const language of DOCUMENT_LANGUAGES) {
      expect(labelsFor(language)['documents.order.not_tax_invoice']).not.toBe('');
    }
    expect(labelsFor('tr')['documents.order.not_tax_invoice']).toBe(
      'Bu belge vergi faturası değildir.',
    );
  });
});
