// Sipariş belgesi PDF'i (F4.7, US-044; tech-stack: pdfkit + Noto Sans). Yalnız yerleşim: her metin
// `OrderDocumentModel`'den gelir, hesap yapılmaz. Noto Sans Azerbaycan (ə, ğ, ı, ş, ç), Türkçe ve
// Kiril harflerini taşır; yazı tipi alt kümesi PDF'e gömülür. A4, satır çok olursa yeni sayfa
// (tablo başlığı her sayfada), sayfa numarası en sonda. Üst veride (Title) yalnız sipariş numarası.
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { OrderDocumentModel } from './order-document.model';
import { DOCUMENT_FONT_DIR, DocumentRenderError } from './pdf-common';
import type { StatementModel } from './statement.model';
import { renderStatement } from './statement.renderer';

export { DOCUMENT_FONT_DIR, DocumentRenderError } from './pdf-common';

const FONT_REGULAR = join(DOCUMENT_FONT_DIR, 'NotoSans-Regular.ttf');
const FONT_BOLD = join(DOCUMENT_FONT_DIR, 'NotoSans-Bold.ttf');

const MARGIN = 40;
const FONT_SIZE = 9;
const SMALL = 8;
const CELL_PAD = 3;
const INK = '#0f172a';
const MUTED = '#475569';
const RULE = '#cbd5e1';
const HEADER_FILL = '#f1f5f9';
const CANCEL_FILL = '#fee2e2';
const CANCEL_INK = '#b91c1c';

interface Column {
  readonly key: 'no' | 'name' | 'unit' | 'qty' | 'unitPrice' | 'discount' | 'amount';
  readonly label: string;
  readonly width: number;
  readonly align: 'left' | 'right';
}

export async function renderOrderDocument(model: OrderDocumentModel): Promise<Buffer> {
  try {
    return await render(model);
  } catch (error) {
    if (error instanceof DocumentRenderError) throw error;
    throw new DocumentRenderError('render_failed');
  }
}

/** Nest sağlayıcısı (testler hata üretmek için yerine koyar). F5.8: ekstre de buradan. */
@Injectable()
export class RenderPdf {
  render(model: OrderDocumentModel): Promise<Buffer> {
    return renderOrderDocument(model);
  }

  renderStatement(model: StatementModel): Promise<Buffer> {
    return renderStatement(model);
  }
}

function render(model: OrderDocumentModel): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: `${model.labels['documents.order.title']} ${model.number}` },
    lang: model.language,
  });
  doc.registerFont('regular', FONT_REGULAR);
  doc.registerFont('bold', FONT_BOLD);
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', reject);
  });

  const left = MARGIN;
  const width = doc.page.width - MARGIN * 2;
  const label = (key: keyof OrderDocumentModel['labels']): string => model.labels[key];

  // Başlık.
  doc.font('bold').fontSize(16).fillColor(INK).text(label('documents.order.title'), left, MARGIN);
  doc
    .font('regular')
    .fontSize(FONT_SIZE)
    .fillColor(MUTED)
    .text(
      `${label('documents.order.number')} ${model.number}    ${label('documents.order.date')}: ${model.date}`,
    );
  if (model.cancelled) {
    // F5.8 (#119): iptal edilen siparişin belgesi açıkça işaretlenir.
    doc.moveDown(0.5);
    const bandTop = doc.y;
    doc.rect(left, bandTop, width, 22).fill(CANCEL_FILL);
    doc
      .font('bold')
      .fontSize(FONT_SIZE + 3)
      .fillColor(CANCEL_INK)
      .text(label('documents.order.cancelled'), left, bandTop + 5, { width, align: 'center' });
    doc.y = bandTop + 22;
  }
  doc.moveDown(1);

  // Taraflar (iki sütun).
  const partyTop = doc.y;
  const half = (width - 20) / 2;
  const party = (title: string, name: string, voen: string | null, x: number): number => {
    doc.font('bold').fontSize(SMALL).fillColor(MUTED).text(title.toUpperCase(), x, partyTop, {
      width: half,
    });
    doc
      .font('bold')
      .fontSize(FONT_SIZE + 1)
      .fillColor(INK)
      .text(name, x, doc.y, { width: half });
    doc
      .font('regular')
      .fontSize(FONT_SIZE)
      .fillColor(INK)
      .text(`${label('documents.order.voen')}: ${voen ?? '—'}`, x, doc.y, { width: half });
    return doc.y;
  };
  const sellerBottom = party(
    label('documents.order.seller'),
    model.seller.legalName,
    model.seller.voen,
    left,
  );
  const buyerBottom = party(
    label('documents.order.buyer'),
    model.buyer.legalName,
    model.buyer.voen,
    left + half + 20,
  );
  doc.y = Math.max(sellerBottom, buyerBottom) + 10;

  // Teslim adresi.
  doc
    .font('bold')
    .fontSize(SMALL)
    .fillColor(MUTED)
    .text(label('documents.order.delivery_address').toUpperCase(), left, doc.y, { width });
  doc
    .font('regular')
    .fontSize(FONT_SIZE)
    .fillColor(INK)
    .text(`${label('documents.order.branch')}: ${model.branchName}`, left, doc.y, { width })
    .text(model.deliveryAddress, left, doc.y, { width });
  doc.moveDown(1);

  // Satırlar.
  const fixed = 22 + 40 + 52 + 66 + 56 + 70;
  const columns: readonly Column[] = [
    { key: 'no', label: label('documents.order.col.no'), width: 22, align: 'right' },
    { key: 'name', label: label('documents.order.col.name'), width: width - fixed, align: 'left' },
    { key: 'unit', label: label('documents.order.col.unit'), width: 40, align: 'left' },
    { key: 'qty', label: label('documents.order.col.qty'), width: 52, align: 'right' },
    {
      key: 'unitPrice',
      label: label('documents.order.col.unit_price'),
      width: 66,
      align: 'right',
    },
    { key: 'discount', label: label('documents.order.col.discount'), width: 56, align: 'right' },
    {
      key: 'amount',
      label: `${label('documents.order.col.amount')} (${model.currencyCode})`,
      width: 70,
      align: 'right',
    },
  ];
  const bottom = doc.page.height - MARGIN - 24;

  const drawHeader = (): void => {
    doc.font('bold').fontSize(SMALL);
    const height =
      Math.max(
        ...columns.map((column) =>
          doc.heightOfString(column.label, { width: column.width - CELL_PAD * 2 }),
        ),
      ) +
      CELL_PAD * 2;
    const top = doc.y;
    doc.rect(left, top, width, height).fill(HEADER_FILL);
    let x = left;
    for (const column of columns) {
      doc.fillColor(MUTED).text(column.label, x + CELL_PAD, top + CELL_PAD, {
        width: column.width - CELL_PAD * 2,
        align: column.align,
      });
      x += column.width;
    }
    doc.y = top + height;
  };

  drawHeader();
  for (const line of model.lines) {
    const detail = [
      line.lotNo === null ? null : `${label('documents.order.lot')}: ${line.lotNo}`,
      line.expiryDate === null ? null : `${label('documents.order.expiry')}: ${line.expiryDate}`,
    ]
      .filter((part): part is string => part !== null)
      .join('   ');
    const nameWidth = (columns[1]?.width ?? 100) - CELL_PAD * 2;
    doc.font('regular').fontSize(FONT_SIZE);
    const nameHeight = doc.heightOfString(line.name, { width: nameWidth });
    doc.fontSize(SMALL);
    const detailHeight = detail === '' ? 0 : doc.heightOfString(detail, { width: nameWidth });
    const height = nameHeight + detailHeight + CELL_PAD * 2;
    if (doc.y + height > bottom) {
      doc.addPage();
      doc.y = MARGIN;
      drawHeader();
    }
    const top = doc.y;
    let x = left;
    for (const column of columns) {
      const text = column.key === 'no' ? String(line.no) : line[column.key];
      doc
        .font('regular')
        .fontSize(FONT_SIZE)
        .fillColor(INK)
        .text(text, x + CELL_PAD, top + CELL_PAD, {
          width: column.width - CELL_PAD * 2,
          align: column.align,
        });
      if (column.key === 'name' && detail !== '') {
        doc
          .fontSize(SMALL)
          .fillColor(MUTED)
          .text(detail, x + CELL_PAD, top + CELL_PAD + nameHeight, { width: nameWidth });
      }
      x += column.width;
    }
    doc
      .moveTo(left, top + height)
      .lineTo(left + width, top + height)
      .lineWidth(0.5)
      .strokeColor(RULE)
      .stroke();
    doc.y = top + height;
  }

  // Toplamlar.
  const totals: readonly [string, string, boolean][] = [
    [label('documents.order.subtotal'), model.totals.subtotal, false],
    [label('documents.order.discount_total'), model.totals.discountTotal, false],
    [label('documents.order.vat_total'), model.totals.vatTotal, false],
    [`${label('documents.order.total')} (${model.currencyCode})`, model.totals.total, true],
  ];
  if (doc.y + totals.length * 16 + 60 > bottom) {
    doc.addPage();
    doc.y = MARGIN;
  }
  doc.y += 8;
  const labelWidth = 160;
  const valueWidth = 90;
  const labelX = left + width - labelWidth - valueWidth;
  for (const [text, value, strong] of totals) {
    const rowTop = doc.y;
    doc
      .font(strong ? 'bold' : 'regular')
      .fontSize(strong ? FONT_SIZE + 2 : FONT_SIZE)
      .fillColor(INK)
      .text(text, labelX, rowTop, { width: labelWidth, align: 'right' })
      .text(value, labelX + labelWidth, rowTop, { width: valueWidth, align: 'right' });
    doc.y = Math.max(doc.y, rowTop + 14);
  }
  doc.moveDown(0.5);
  doc
    .font('regular')
    .fontSize(SMALL)
    .fillColor(MUTED)
    .text(
      label(model.vatIncluded ? 'documents.order.vat_included' : 'documents.order.vat_excluded'),
      left,
      doc.y,
      { width },
    );
  doc.moveDown(1.5);
  // US-044 AC3.
  doc
    .font('bold')
    .fontSize(FONT_SIZE)
    .fillColor(INK)
    .text(label('documents.order.not_tax_invoice'), left, doc.y, { width, align: 'center' });

  // Sayfa numaraları.
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    // Alt kenar boşluğuna yazılan satır pdfkit'e yeni sayfa açtırmasın.
    doc.page.margins.bottom = 0;
    doc
      .font('regular')
      .fontSize(SMALL)
      .fillColor(MUTED)
      .text(
        `${label('documents.order.page')} ${String(index + 1)} / ${String(range.count)}`,
        left,
        doc.page.height - MARGIN - 10,
        { width, align: 'right', lineBreak: false },
      );
  }
  doc.end();
  return done;
}
