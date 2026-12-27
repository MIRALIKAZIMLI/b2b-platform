// Ekstre PDF'i (F5.8, US-052 AC1; tech-stack: pdfkit + Noto Sans). Yalnız yerleşim: her metin
// `StatementModel`'den gelir, hesap yapılmaz. Sipariş belgesiyle aynı yazı tipi ve renkler. A4; her
// para birimi ayrı bölüm (başlık, devir satırı, hareket tablosu, dönem toplamı, dönem sonu bakiye);
// satır çok olursa yeni sayfa (tablo başlığı her sayfada), sayfa numarası en sonda. Üst veride
// (Title) yalnız başlık ve dönem (ünvan, VÖEN yok).
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { DOCUMENT_FONT_DIR, DocumentRenderError } from './pdf-common';
import type { StatementLine, StatementModel, StatementSection } from './statement.model';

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

type ColumnKey = 'date' | 'description' | 'debit' | 'credit' | 'balance';

interface Column {
  readonly key: ColumnKey;
  readonly label: string;
  readonly width: number;
  readonly align: 'left' | 'right';
}

export async function renderStatement(model: StatementModel): Promise<Buffer> {
  try {
    return await render(model);
  } catch (error) {
    if (error instanceof DocumentRenderError) throw error;
    throw new DocumentRenderError('render_failed');
  }
}

function render(model: StatementModel): Promise<Buffer> {
  const label = (key: keyof StatementModel['labels']): string => model.labels[key];
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: {
      Title: `${label('documents.statement.title')} ${model.periodFrom}–${model.periodTo}`,
    },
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
  const bottom = doc.page.height - MARGIN - 24;

  // Başlık ve dönem.
  doc
    .font('bold')
    .fontSize(16)
    .fillColor(INK)
    .text(label('documents.statement.title'), left, MARGIN);
  doc
    .font('regular')
    .fontSize(FONT_SIZE)
    .fillColor(MUTED)
    .text(`${label('documents.statement.period')}: ${model.periodFrom} – ${model.periodTo}`);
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
      .text(`${label('documents.statement.voen')}: ${voen ?? '—'}`, x, doc.y, { width: half });
    return doc.y;
  };
  const sellerBottom = party(
    label('documents.statement.seller'),
    model.seller.legalName,
    model.seller.voen,
    left,
  );
  const buyerBottom = party(
    label('documents.statement.buyer'),
    model.buyer.legalName,
    model.buyer.voen,
    left + half + 20,
  );
  doc.y = Math.max(sellerBottom, buyerBottom) + 14;

  const fixed = 62 + 76 + 76 + 84;
  const columns: readonly Column[] = [
    { key: 'date', label: label('documents.statement.col.date'), width: 62, align: 'left' },
    {
      key: 'description',
      label: label('documents.statement.col.description'),
      width: width - fixed,
      align: 'left',
    },
    { key: 'debit', label: label('documents.statement.col.debit'), width: 76, align: 'right' },
    { key: 'credit', label: label('documents.statement.col.credit'), width: 76, align: 'right' },
    { key: 'balance', label: label('documents.statement.col.balance'), width: 84, align: 'right' },
  ];

  const ensure = (height: number): boolean => {
    if (doc.y + height <= bottom) return false;
    doc.addPage();
    doc.y = MARGIN;
    return true;
  };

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

  const drawRow = (cells: Readonly<Record<ColumnKey, string>>, strong: boolean): void => {
    const font = strong ? 'bold' : 'regular';
    const descWidth = (columns[1]?.width ?? 100) - CELL_PAD * 2;
    doc.font(font).fontSize(FONT_SIZE);
    const height = doc.heightOfString(cells.description, { width: descWidth }) + CELL_PAD * 2;
    if (ensure(height)) drawHeader();
    const top = doc.y;
    let x = left;
    for (const column of columns) {
      doc
        .font(font)
        .fontSize(FONT_SIZE)
        .fillColor(INK)
        .text(cells[column.key], x + CELL_PAD, top + CELL_PAD, {
          width: column.width - CELL_PAD * 2,
          align: column.align,
        });
      x += column.width;
    }
    doc
      .moveTo(left, top + height)
      .lineTo(left + width, top + height)
      .lineWidth(0.5)
      .strokeColor(RULE)
      .stroke();
    doc.y = top + height;
  };

  const lineCells = (line: StatementLine): Record<ColumnKey, string> => ({
    date: line.date,
    description: line.description,
    debit: line.debit,
    credit: line.credit,
    balance: line.balance,
  });

  const drawSection = (section: StatementSection): void => {
    ensure(80);
    doc
      .font('bold')
      .fontSize(FONT_SIZE + 2)
      .fillColor(INK)
      .text(`${label('documents.statement.currency')}: ${section.currency}`, left, doc.y, {
        width,
      });
    doc.moveDown(0.3);
    drawHeader();
    drawRow(
      {
        date: model.periodFrom,
        description: label('documents.statement.opening'),
        debit: '',
        credit: '',
        balance: section.opening,
      },
      true,
    );
    if (section.lines.length === 0) {
      drawRow(
        {
          date: '',
          description: label('documents.statement.no_entries'),
          debit: '',
          credit: '',
          balance: '',
        },
        false,
      );
    }
    for (const line of section.lines) drawRow(lineCells(line), false);
    drawRow(
      {
        date: '',
        description: label('documents.statement.turnover'),
        debit: section.totalDebit,
        credit: section.totalCredit,
        balance: '',
      },
      true,
    );
    drawRow(
      {
        date: model.periodTo,
        description: label('documents.statement.closing'),
        debit: '',
        credit: '',
        balance: section.closing,
      },
      true,
    );
    doc.moveDown(1);
  };

  if (model.sections.length === 0) {
    doc
      .font('regular')
      .fontSize(FONT_SIZE)
      .fillColor(INK)
      .text(label('documents.statement.no_entries'), left, doc.y, { width });
    doc.moveDown(1);
  }
  for (const section of model.sections) drawSection(section);

  ensure(50);
  doc
    .font('regular')
    .fontSize(SMALL)
    .fillColor(MUTED)
    .text(label('documents.statement.balance_note'), left, doc.y, { width });
  doc.moveDown(1);
  doc
    .font('bold')
    .fontSize(FONT_SIZE)
    .fillColor(INK)
    .text(label('documents.statement.info_only'), left, doc.y, { width, align: 'center' });

  // Sayfa numaraları.
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    doc.page.margins.bottom = 0;
    doc
      .font('regular')
      .fontSize(SMALL)
      .fillColor(MUTED)
      .text(
        `${label('documents.statement.page')} ${String(index + 1)} / ${String(range.count)}`,
        left,
        doc.page.height - MARGIN - 10,
        { width, align: 'right', lineBreak: false },
      );
  }
  doc.end();
  return done;
}
