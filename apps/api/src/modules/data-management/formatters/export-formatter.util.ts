import ExcelJS from 'exceljs';
import { sanitizeSpreadsheetCell } from '../data-management.types';

export interface ExportColumn {
  key: string;
  label: string;
}

export async function generateXlsxBuffer(
  sheetName: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown>>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'OPTICA';
  workbook.created = new Date();
  const safeSheet = sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, '_');
  const sheet = workbook.addWorksheet(safeSheet || 'Export');

  sheet.columns = columns.map((c) => ({
    header: sanitizeSpreadsheetCell(c.label),
    key: c.key,
    width: Math.max(16, Math.min(40, c.label.length + 6)),
  }));

  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    const sanitized: Record<string, string> = {};
    for (const col of columns) {
      sanitized[col.key] = sanitizeSpreadsheetCell(row[col.key]);
    }
    sheet.addRow(sanitized);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function generateCsvBuffer(
  columns: ExportColumn[],
  rows: Array<Record<string, unknown>>,
): Buffer {
  const escapeCsv = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const lines: string[] = [];
  lines.push(
    columns.map((c) => escapeCsv(sanitizeSpreadsheetCell(c.label))).join(','),
  );
  for (const row of rows) {
    lines.push(
      columns
        .map((c) => escapeCsv(sanitizeSpreadsheetCell(row[c.key])))
        .join(','),
    );
  }
  return Buffer.from(lines.join('\r\n'), 'utf8');
}

export function generateJsonBuffer(
  metadata: Record<string, unknown>,
  rows: Array<Record<string, unknown>>,
): Buffer {
  return Buffer.from(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        ...metadata,
        rowCount: rows.length,
        records: rows,
      },
      null,
      2,
    ),
    'utf8',
  );
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function generatePdfBuffer(
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown>>,
): Promise<Buffer> {
  const displayCols = columns.slice(0, 8);
  const lines: string[] = [
    title,
    subtitle,
    '-'.repeat(100),
    displayCols.map((c) => c.label.slice(0, 18).padEnd(18, ' ')).join(' | '),
    '-'.repeat(100),
  ];

  const maxPdfRows = Math.min(rows.length, 500);
  for (let r = 0; r < maxPdfRows; r++) {
    const row = rows[r];
    lines.push(
      displayCols
        .map((c) =>
          sanitizeSpreadsheetCell(row[c.key]).slice(0, 18).padEnd(18, ' '),
        )
        .join(' | '),
    );
  }
  if (rows.length > maxPdfRows) {
    lines.push(
      `... Showing first ${maxPdfRows} of ${rows.length} rows. Use XLSX or JSON for full dataset.`,
    );
  }

  const linesPerPage = 42;
  const pageChunks: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pageChunks.push(lines.slice(i, i + linesPerPage));
  }
  if (pageChunks.length === 0) pageChunks.push([title]);

  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const fontObjId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
  );
  const pagesObjId = addObj('<< /Type /Pages /Kids [] /Count 0 >>');
  const pageIds: number[] = [];

  for (const chunk of pageChunks) {
    const streamOps = [
      'BT',
      '/F1 9 Tf',
      '36 560 Td',
      '12 TL',
      ...chunk.map((l, idx) =>
        idx === 0 ? `(${escapePdfText(l)}) Tj` : `T* (${escapePdfText(l)}) Tj`,
      ),
      'ET',
    ].join('\n');
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamOps, 'utf8')} >>\nstream\n${streamOps}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[pagesObjId - 1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageIds.length} >>`;

  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Promise.resolve(Buffer.from(pdf, 'utf8'));
}
