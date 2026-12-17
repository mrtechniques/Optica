import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  cellToString,
  MAX_IMPORT_ROWS,
  MAX_IMPORT_UPLOAD_BYTES,
  TemplateFieldDefinition,
} from '../data-management.types';

export interface ParsedImportData {
  format: 'XLSX' | 'JSON';
  headers: string[];
  rows: Array<Record<string, unknown>>;
}

export async function parseImportBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<ParsedImportData> {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestException('Uploaded file is empty');
  }
  if (buffer.length > MAX_IMPORT_UPLOAD_BYTES) {
    throw new BadRequestException(
      `Uploaded file exceeds maximum allowed size (${MAX_IMPORT_UPLOAD_BYTES / (1024 * 1024)} MB)`,
    );
  }

  const lower = fileName.toLowerCase();
  const isZipSig =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05);

  if (lower.endsWith('.xlsx') || isZipSig) {
    if (!isZipSig) {
      throw new BadRequestException(
        'Invalid XLSX file signature; expected valid OOXML workbook',
      );
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('XLSX workbook contains no worksheets');
    }

    const headerRow = sheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const h = String(cell.text ?? cell.value ?? '').trim();
      if (h) headers[colNumber - 1] = h;
    });

    const cleanHeaders = headers.filter((h) => Boolean(h));
    if (cleanHeaders.length === 0) {
      throw new BadRequestException(
        'XLSX first row must contain column headers',
      );
    }

    const rows: Array<Record<string, unknown>> = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      if (rows.length >= MAX_IMPORT_ROWS) {
        throw new BadRequestException(
          `Import exceeds maximum row limit (${MAX_IMPORT_ROWS} rows)`,
        );
      }
      const record: Record<string, unknown> = {};
      let hasAnyValue = false;
      headers.forEach((h, idx) => {
        if (!h) return;
        const cellVal = row.getCell(idx + 1).value;
        let normalized: unknown = cellVal;
        if (cellVal && typeof cellVal === 'object' && 'text' in cellVal) {
          normalized = (cellVal as { text?: string }).text ?? '';
        } else if (
          cellVal &&
          typeof cellVal === 'object' &&
          'result' in cellVal
        ) {
          normalized = (cellVal as { result?: unknown }).result ?? '';
        }
        if (
          normalized !== null &&
          normalized !== undefined &&
          cellToString(normalized).trim() !== ''
        ) {
          hasAnyValue = true;
        }
        record[h] = normalized ?? '';
      });
      if (hasAnyValue) {
        rows.push(record);
      }
    });

    return { format: 'XLSX', headers: cleanHeaders, rows };
  }

  if (lower.endsWith('.json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('Malformed JSON import file');
    }

    const rawRecords = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { records?: unknown[] }).records)
        ? (parsed as { records: unknown[] }).records
        : null;

    if (!rawRecords) {
      throw new BadRequestException(
        'JSON import must be an array of objects or { "records": [...] }',
      );
    }
    if (rawRecords.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `Import exceeds maximum row limit (${MAX_IMPORT_ROWS} rows)`,
      );
    }

    const headerSet = new Set<string>();
    const rows: Array<Record<string, unknown>> = [];
    for (const item of rawRecords) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new BadRequestException('Every JSON record must be an object');
      }
      const rec = item as Record<string, unknown>;
      Object.keys(rec).forEach((k) => headerSet.add(k));
      rows.push(rec);
    }

    return {
      format: 'JSON',
      headers: Array.from(headerSet),
      rows,
    };
  }

  throw new BadRequestException(
    'Unsupported import file format. Only .xlsx and .json are allowed.',
  );
}

export function suggestColumnMapping(
  headers: string[],
  fields: TemplateFieldDefinition[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const header of headers) {
    const norm = header
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const exact = fields.find((f) => f.key === norm);
    if (exact) {
      mapping[header] = exact.key;
      continue;
    }
    const aliasMatch = fields.find((f) =>
      f.aliases.some((a) => a.toLowerCase().replace(/[\s-]+/g, '_') === norm),
    );
    if (aliasMatch) {
      mapping[header] = aliasMatch.key;
    }
  }
  return mapping;
}
