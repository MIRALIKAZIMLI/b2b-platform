// F4.7 PDF yerleşimi (birim, gerçek pdfkit + Noto Sans; metin `pdfjs-dist` ile çıkarılır):
// üç dilde harfler (ə, ğ, ı, ş, ç, ö, ü, Kiril), alanlar, lot, ibare, çok sayfa (US-044 AC1–AC3).
import { describe, expect, it } from 'vitest';
import { extractPdfText } from '../../../../test/pdf-text';
import { buildOrderDocumentModel, type OrderDocumentSourceItem } from '../order-document.model';
import { renderOrderDocument } from '../order-document.renderer';
import { labelsFor } from './order-document.model.test';

const order = {
  number: '2026-000123',
  currencyCode: 'AZN',
  vatIncluded: false,
  subtotal: '100.00',
  discountTotal: '0.00',
  vatTotal: '18.00',
  total: '118.00',
  submittedAt: new Date('2026-12-20T08:00:00Z'),
  branchName: 'Gəncə filialı',
  addressLine: 'Gəncə şəh., Atatürk pr. 12',
};
const parties = {
  sellerLegalName: 'Şəki Ticarət MMC',
  sellerVoen: '1234567891',
  sellerTimezone: 'Asia/Baku',
  buyerLegalName: 'Öz Ürün Çiçək ğı',
  buyerVoen: '9876543212',
};

function line(
  index: number,
  overrides: Partial<OrderDocumentSourceItem> = {},
): OrderDocumentSourceItem {
  return {
    name: { az: `Şokolad ğıəöüç ${String(index)}`, ru: `Шоколад жёлтый ${String(index)}` },
    unitCode: 'H87',
    unitAbbreviation: { az: 'əd', ru: 'шт', tr: 'adet' },
    qtyOrdered: '2.000',
    qtyApproved: '2.000',
    unitPrice: '50.0000',
    baseUnitPrice: '50.0000',
    vatRate: '18.00',
    vatIncluded: false,
    lotNo: index === 1 ? 'LOT-ƏŞ-1' : null,
    expiryDate: index === 1 ? '2027-05-31' : null,
    ...overrides,
  };
}

async function textOf(language: 'az' | 'ru' | 'tr', items: OrderDocumentSourceItem[]) {
  const model = buildOrderDocumentModel({
    language,
    labels: labelsFor(language),
    order,
    items,
    parties,
  });
  const body = await renderOrderDocument(model);
  expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  return await extractPdfText(body);
}

describe('F4.7 PDF yerleşimi', () => {
  it('US-044-AC1: az — numara, tarih, ünvan, VÖEN, adres, satır, toplam, Azerbaycan harfleri', async () => {
    const pdf = await textOf('az', [line(1)]);
    for (const expected of [
      'Sifariş sənədi',
      '2026-000123',
      '20.12.2026',
      'Şəki Ticarət MMC',
      'Öz Ürün Çiçək ğı',
      '1234567891',
      '9876543212',
      'Gəncə şəh., Atatürk pr. 12',
      'Şokolad ğıəöüç 1',
      'əd',
      '50.00',
      '100.00',
      '118.00',
      'Qiymətlərə ƏDV daxil deyil',
    ]) {
      expect(pdf.text, expected).toContain(expected);
    }
    expect(pdf.title).toBe('Sifariş sənədi 2026-000123');
  });

  it('US-044-AC1: ru — Kiril başlıklar ve ad', async () => {
    const pdf = await textOf('ru', [line(1)]);
    expect(pdf.text).toContain('Документ заказа');
    expect(pdf.text).toContain('Шоколад жёлтый 1');
    expect(pdf.text).toContain('шт');
    expect(pdf.text).toContain('Цены без НДС');
  });

  it('US-044-AC2: lot ve son kullanma satırda; yoksa yazılmaz', async () => {
    const pdf = await textOf('tr', [line(1), line(2)]);
    expect(pdf.text).toContain('Lot: LOT-ƏŞ-1');
    expect(pdf.text).toContain('Son kullanma: 31.05.2027');
    expect(pdf.text.match(/Lot:/g)).toHaveLength(1);
  });

  it('US-044-AC3: üç dilde "vergi faturası değildir" ibaresi', async () => {
    expect((await textOf('tr', [line(1)])).text).toContain('Bu belge vergi faturası değildir.');
    expect((await textOf('az', [line(1)])).text).toContain('Bu sənəd vergi hesab-fakturası deyil.');
    expect((await textOf('ru', [line(1)])).text).toContain(
      'Данный документ не является налоговым счётом-фактурой.',
    );
  });

  it('NFR-16: 100 satır çok sayfaya yayılır, son satır ve sayfa numarası var', async ({
    annotate,
  }) => {
    const items = Array.from({ length: 100 }, (_, index) => line(index + 1));
    const started = performance.now();
    const pdf = await textOf('az', items);
    const elapsed = performance.now() - started;
    expect(pdf.pages).toBeGreaterThan(1);
    expect(pdf.text).toContain('Şokolad ğıəöüç 100');
    expect(pdf.text).toContain(`Səhifə ${String(pdf.pages)} / ${String(pdf.pages)}`);
    // CI'da yalnız raporlanır (kart): üretim + çıkarım süresi.
    await annotate(`NFR-16 100 satır: ${elapsed.toFixed(0)} ms`);
  });
});
