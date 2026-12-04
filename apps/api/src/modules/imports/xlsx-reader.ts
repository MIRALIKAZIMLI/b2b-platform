// .xlsx okuyucu (F3.5a, R32, kart K12). Dosya dışarıdan gelir; okuma güvenli ve sınırlıdır:
// - Zip merkezi dizinindeki açılmış boyut toplamı `imports.max_uncompressed_mb` sınırını aşamaz.
// - Yalnız ilk çalışma sayfası okunur; formül hesaplanmaz, dosyadaki önbellek sonucu alınır.
// - Veri satırı `imports.max_rows` sınırını aşınca okuma durur (`IMPORT_TOO_MANY_ROWS`).
// - Hücre metni `imports.cell_max_chars` karakterden uzunsa kesilir ve satır hatası olur (`too_long`).
// - F3.15: exceljs akış okuyucusu (unzipper 0.10) zip'in sonuna (merkezi dizin) varınca okunmamış
//   girişler kuyrukta olsa bile "bitti" der; ilk sayfa geçici dosyaya yazılırken (sharedStrings
//   sayfadan sonra gelir) `workbook.xml` kaybolabiliyordu (CI'da ara ara FILE_INVALID). Bu yüzden
//   okuyucuya özgün dosya değil, yalnız gereken girişlerden sabit sırayla kurulmuş, merkezi
//   dizinsiz bir akış verilir (`readerZip`): ilişki listesi → sharedStrings → ilk sayfa. Akış hiç
//   bitmez; ilk sayfa okunduktan sonra kapatılır.
import { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import {
  CUSTOMER_PRICE_IMPORT_COLUMNS,
  type ImportFailureCode,
  PRODUCT_IMPORT_COLUMNS,
  PRODUCT_IMPORT_REQUIRED_COLUMNS,
  type ImportColumn,
  STOCK_IMPORT_COLUMNS,
} from '@b2b/shared';
import ExcelJS from 'exceljs';

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_EOCD_MIN = 22;
const ZIP_COMMENT_MAX = 0xffff;
const ZIP_CENTRAL_HEADER = 46;
const ZIP64_MARK = 0xffffffff;
const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const ZIP_LOCAL_HEADER = 30;
const ZIP_FLAG_DATA_DESCRIPTOR = 0x08;
const ZIP_STORED = 0;
const ZIP_DEFLATED = 8;
const SHEET_ENTRY = /^xl\/worksheets\/sheet\d+\.xml$/;
const SHARED_STRINGS_ENTRY = 'xl/sharedStrings.xml';
const READER_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';
const READER_EMPTY_SHARED_STRINGS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>';

interface ZipEntry {
  readonly name: string;
  readonly flags: number;
  readonly method: number;
  readonly time: number;
  readonly date: number;
  readonly crc: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localOffset: number;
}

interface ZipDirectory {
  readonly total: number;
  readonly directoryOffset: number;
  readonly entries: readonly ZipEntry[];
}

export interface RawImportRow {
  /** Excel satır numarası (başlık 1). */
  readonly row: number;
  /** Kırpılmış metin; boş hücre yok sayılır. */
  readonly cells: Partial<Record<ImportColumn, string>>;
  /** `cellMax`'ı aşan sütunlar. */
  readonly tooLong: ImportColumn[];
}

export type ReadResult =
  | {
      readonly ok: true;
      readonly rows: RawImportRow[];
      /** F3.15: dosya başlığında bulunan sütunlar (hücreleri boş olsa da). */
      readonly columns: ImportColumn[];
    }
  | { readonly ok: false; readonly failure: ImportFailureCode; readonly reason: string };

/** Okunacak başlıklar: ürün şablonu (varsayılan) veya müşteri fiyatı şablonu (F3.7a). */
export interface ColumnSpec {
  readonly columns: readonly ImportColumn[];
  readonly required: readonly ImportColumn[];
  /** Bu başlıklardan biri varsa dosya başka türün şablonudur (`wrong_template`, FILE_INVALID). */
  readonly foreign?: readonly string[];
}

export const PRODUCT_COLUMN_SPEC: ColumnSpec = {
  columns: PRODUCT_IMPORT_COLUMNS,
  required: PRODUCT_IMPORT_REQUIRED_COLUMNS,
};

/** F3.7a: yalnız `sku` ve `price` okunur; şablondaki `name`, `current_price` yok sayılır. */
export const CUSTOMER_PRICE_COLUMN_SPEC: ColumnSpec = {
  columns: CUSTOMER_PRICE_IMPORT_COLUMNS,
  required: CUSTOMER_PRICE_IMPORT_COLUMNS,
  // Müfettiş 30 not 3: ürün şablonu da `sku` + `price` taşır; ürün sütunu varsa reddedilir.
  foreign: PRODUCT_IMPORT_COLUMNS.filter(
    (column) => !(CUSTOMER_PRICE_IMPORT_COLUMNS as readonly string[]).includes(column),
  ),
};

/**
 * F3.11c: stok sayımı şablonu; `sku`, `stock` zorunlu, `current_stock` isteğe bağlı (S2 = B).
 * Ürün ve müşteri fiyatı şablonunun sütunları varsa dosya başka türündür.
 */
export const STOCK_COLUMN_SPEC: ColumnSpec = {
  columns: STOCK_IMPORT_COLUMNS,
  required: ['sku', 'stock'],
  foreign: PRODUCT_IMPORT_COLUMNS.filter(
    (column) => !(STOCK_IMPORT_COLUMNS as readonly string[]).includes(column),
  ),
};

export interface ReadLimits {
  readonly maxRows: number;
  readonly maxUncompressedBytes: number;
  /** Hücre metninin üst sınırı (`imports.cell_max_chars`; en uzun alan ad 200). */
  readonly cellMax: number;
}

/**
 * Zip merkezi dizininden açılmış boyut toplamı. Bozuk, zip64 veya sınırı aşan dosya `null`
 * (çağıran `FILE_INVALID` der). Açma kitaplığından önce çalışır (zip bombası, R32).
 */
export function zipUncompressedTotal(body: Buffer, limit: number): number | null {
  return zipDirectory(body, limit)?.total ?? null;
}

function zipDirectory(body: Buffer, limit: number): ZipDirectory | null {
  if (body.length < ZIP_EOCD_MIN) return null;
  const searchFrom = Math.max(0, body.length - ZIP_EOCD_MIN - ZIP_COMMENT_MAX);
  let eocd = -1;
  for (let i = body.length - ZIP_EOCD_MIN; i >= searchFrom; i--) {
    if (body.readUInt32LE(i) === ZIP_EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = body.readUInt16LE(eocd + 10);
  const directorySize = body.readUInt32LE(eocd + 12);
  const directoryOffset = body.readUInt32LE(eocd + 16);
  if (count === 0xffff || directoryOffset === ZIP64_MARK) return null;
  if (directoryOffset + directorySize > eocd) return null;

  let offset = directoryOffset;
  let total = 0;
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (offset + ZIP_CENTRAL_HEADER > eocd) return null;
    if (body.readUInt32LE(offset) !== ZIP_CENTRAL_SIGNATURE) return null;
    const compressedSize = body.readUInt32LE(offset + 20);
    const uncompressedSize = body.readUInt32LE(offset + 24);
    if (compressedSize === ZIP64_MARK || uncompressedSize === ZIP64_MARK) return null;
    total += uncompressedSize;
    if (total > limit) return null;
    const nameLength = body.readUInt16LE(offset + 28);
    if (offset + ZIP_CENTRAL_HEADER + nameLength > eocd) return null;
    entries.push({
      name: body.toString(
        'utf8',
        offset + ZIP_CENTRAL_HEADER,
        offset + ZIP_CENTRAL_HEADER + nameLength,
      ),
      flags: body.readUInt16LE(offset + 8),
      method: body.readUInt16LE(offset + 10),
      time: body.readUInt16LE(offset + 12),
      date: body.readUInt16LE(offset + 14),
      crc: body.readUInt32LE(offset + 16),
      compressedSize,
      uncompressedSize,
      localOffset: body.readUInt32LE(offset + 42),
    });
    offset +=
      ZIP_CENTRAL_HEADER +
      nameLength +
      body.readUInt16LE(offset + 30) +
      body.readUInt16LE(offset + 32);
  }
  return { total, directoryOffset, entries };
}

/** Yerel başlık: boyutlar merkezi dizinden; veri tanımlayıcısı (bit 3) ve ek alan yok. */
function localHeader(entry: Omit<ZipEntry, 'localOffset'>): Buffer {
  const name = Buffer.from(entry.name, 'utf8');
  const header = Buffer.alloc(ZIP_LOCAL_HEADER);
  header.writeUInt32LE(ZIP_LOCAL_SIGNATURE, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(entry.flags & ~ZIP_FLAG_DATA_DESCRIPTOR, 6);
  header.writeUInt16LE(entry.method, 8);
  header.writeUInt16LE(entry.time, 10);
  header.writeUInt16LE(entry.date, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.compressedSize, 18);
  header.writeUInt32LE(entry.uncompressedSize, 22);
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, name]);
}

function storedEntry(name: string, text: string): Buffer {
  const data = Buffer.from(text, 'utf8');
  const header = localHeader({
    name,
    flags: 0,
    method: ZIP_STORED,
    time: 0,
    date: 0,
    crc: crc32(data),
    compressedSize: data.length,
    uncompressedSize: data.length,
  });
  return Buffer.concat([header, data]);
}

/** Dosyadaki girişi (sıkıştırılmış veri olduğu gibi) yeni başlıkla kopyalar; tutarsızsa null. */
function copiedEntry(body: Buffer, entry: ZipEntry, name: string, end: number): Buffer | null {
  if (entry.method !== ZIP_STORED && entry.method !== ZIP_DEFLATED) return null;
  const offset = entry.localOffset;
  if (offset + ZIP_LOCAL_HEADER > end) return null;
  if (body.readUInt32LE(offset) !== ZIP_LOCAL_SIGNATURE) return null;
  const dataStart =
    offset + ZIP_LOCAL_HEADER + body.readUInt16LE(offset + 26) + body.readUInt16LE(offset + 28);
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > end) return null;
  return Buffer.concat([localHeader({ ...entry, name }), body.subarray(dataStart, dataEnd)]);
}

/**
 * Okuyucuya verilecek zip (F3.15): boş ilişki listesi, sharedStrings (yoksa boş) ve ilk sayfa;
 * merkezi dizin yok. Böylece exceljs sayfayı geçici dosyaya yazmadan doğrudan okur ve zip'in
 * bitişini beklemez. Sayfa adı/kimliği kullanılmadığından `workbook.xml` gerekmez.
 */
function readerZip(body: Buffer, directory: ZipDirectory): Buffer | string {
  const sheet = directory.entries.find((entry) => SHEET_ENTRY.test(entry.name));
  if (sheet === undefined) return 'no_sheet';
  const end = directory.directoryOffset;
  const parts: Buffer[] = [storedEntry('xl/_rels/workbook.xml.rels', READER_RELS)];
  const strings = directory.entries.find((entry) => entry.name === SHARED_STRINGS_ENTRY);
  if (strings === undefined) {
    parts.push(storedEntry(SHARED_STRINGS_ENTRY, READER_EMPTY_SHARED_STRINGS));
  } else {
    const copied = copiedEntry(body, strings, SHARED_STRINGS_ENTRY, end);
    if (copied === null) return 'zip';
    parts.push(copied);
  }
  const copiedSheet = copiedEntry(body, sheet, 'xl/worksheets/sheet1.xml', end);
  if (copiedSheet === null) return 'zip';
  parts.push(copiedSheet);
  return Buffer.concat(parts);
}

/** exceljs hücre değeri → metin. Formülde yalnız önbellek sonucu (hesaplama yok, K12). */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? numberText(value) : '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result);
    if ('formula' in value || 'sharedFormula' in value) return '';
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part: unknown) =>
          typeof part === 'object' && part !== null && 'text' in part ? String(part.text) : '',
        )
        .join('');
    }
    if ('text' in value) return cellText(value.text);
    // `{error: '#DIV/0!'}` ve bilinmeyen türler boş sayılır.
  }
  return '';
}

/**
 * Sayı → metin: tam sayılar üstel gösterim olmadan (barkod), ondalıklar JS'nin en kısa gösterimiyle.
 * Ondalık hassasiyeti `decimal.js` ile doğrulayıcıda denetlenir.
 */
function numberText(value: number): string {
  if (Number.isInteger(value)) return BigInt(value).toString();
  return String(value);
}

function headerMap(
  values: readonly unknown[],
  spec: ColumnSpec,
): Map<number, ImportColumn> | string {
  const known = new Set<string>(spec.columns);
  const map = new Map<number, ImportColumn>();
  const seen = new Set<ImportColumn>();
  const foreign = new Set<string>(spec.foreign ?? []);
  const keys = values.map((value) => cellText(value).trim().toLowerCase());
  if (keys.some((key) => foreign.has(key))) return 'wrong_template';
  keys.forEach((key, index) => {
    if (!known.has(key)) return;
    const column = key as ImportColumn;
    if (seen.has(column)) return;
    seen.add(column);
    map.set(index, column);
  });
  const missing = spec.required.filter((column) => !seen.has(column));
  return missing.length > 0 ? `missing_columns:${missing.join(',')}` : map;
}

/** Dosyayı okur; satırlar veya `failed` nedeni. Beklenmeyen okuma hatası `FILE_INVALID`. */
export async function readProductRows(
  body: Buffer,
  limits: ReadLimits,
  spec: ColumnSpec = PRODUCT_COLUMN_SPEC,
): Promise<ReadResult> {
  const directory = zipDirectory(body, limits.maxUncompressedBytes);
  if (directory === null) return { ok: false, failure: 'FILE_INVALID', reason: 'zip' };
  const zip = readerZip(body, directory);
  if (typeof zip === 'string') return { ok: false, failure: 'FILE_INVALID', reason: zip };
  // Akış bitmez (bkz. dosya başı): son giriş okunduktan sonra zip "bitti" demeden beklenir.
  const source = new Readable({
    read() {
      // Veri baştan tek parça verildi; ek okuma isteğinde yapılacak bir şey yok.
    },
  });
  source.push(zip);
  try {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader(source, {
      sharedStrings: 'cache',
      hyperlinks: 'ignore',
      styles: 'ignore',
      worksheets: 'emit',
      entries: 'emit',
    });
    for await (const sheet of reader) {
      let columns: Map<number, ImportColumn> | undefined;
      const rows: RawImportRow[] = [];
      for await (const row of sheet) {
        const values = Array.isArray(row.values) ? (row.values as unknown[]) : [];
        if (columns === undefined) {
          const header = headerMap(values, spec);
          if (typeof header === 'string')
            return { ok: false, failure: 'FILE_INVALID', reason: header };
          columns = header;
          continue;
        }
        const parsed = toRow(row.number, values, columns, limits.cellMax);
        if (parsed === null) continue;
        if (rows.length >= limits.maxRows) {
          return { ok: false, failure: 'IMPORT_TOO_MANY_ROWS', reason: 'rows' };
        }
        rows.push(parsed);
      }
      if (columns === undefined) return { ok: false, failure: 'FILE_INVALID', reason: 'empty' };
      return { ok: true, rows, columns: [...columns.values()] };
    }
    return { ok: false, failure: 'FILE_INVALID', reason: 'no_sheet' };
  } catch {
    // Bozuk içerik: ayrıntı dosyadan geldiği için loglanmaz (kişisel veri olabilir).
    return { ok: false, failure: 'FILE_INVALID', reason: 'unreadable' };
  } finally {
    source.destroy();
  }
}

function toRow(
  number: number,
  values: readonly unknown[],
  columns: ReadonlyMap<number, ImportColumn>,
  cellMax: number,
): RawImportRow | null {
  const cells: Partial<Record<ImportColumn, string>> = {};
  const tooLong: ImportColumn[] = [];
  for (const [index, column] of columns) {
    let text = cellText(values[index]).trim();
    if (text === '') continue;
    if (text.length > cellMax) {
      text = text.slice(0, cellMax);
      tooLong.push(column);
    }
    cells[column] = text;
  }
  return Object.keys(cells).length === 0 ? null : { row: number, cells, tooLong };
}
