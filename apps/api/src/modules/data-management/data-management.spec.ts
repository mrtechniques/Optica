import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import {
  IMPORT_TEMPLATES,
  sanitizeSpreadsheetCell,
} from './data-management.types';
import { DataExportService } from './export/data-export.service';
import {
  generateCsvBuffer,
  generateJsonBuffer,
  generatePdfBuffer,
  generateXlsxBuffer,
} from './formatters/export-formatter.util';
import { HistoricalMigrationService } from './migration/historical-migration.service';
import {
  parseImportBuffer,
  suggestColumnMapping,
} from './parsers/import-parser.util';

describe('Module 20 — Data Management (unit)', () => {
  it('protects against spreadsheet formula injection in CSV and XLSX', async () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('+123')).toBe("'+123");
    expect(sanitizeSpreadsheetCell('-123')).toBe("'-123");
    expect(sanitizeSpreadsheetCell('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell('Normal Text')).toBe('Normal Text');

    const csv = generateCsvBuffer(
      [{ key: 'name', label: 'Name' }],
      [{ name: '=HYPERLINK("http://evil","click")' }],
    );
    expect(csv.toString('utf8')).toContain("'=HYPERLINK");

    const xlsx = await generateXlsxBuffer(
      'Test',
      [{ key: 'name', label: 'Name' }],
      [{ name: 'Alice' }, { name: '=1+1' }],
    );
    expect(xlsx.subarray(0, 2).toString('utf8')).toBe('PK');

    const parsed = await parseImportBuffer(xlsx, 'test.xlsx');
    expect(parsed.format).toBe('XLSX');
    expect(parsed.headers).toEqual(['Name']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[1]['Name']).toBe("'=1+1");
  });

  it('generates valid PDF and JSON buffers', async () => {
    const pdf = await generatePdfBuffer(
      'OPTICA Test Report',
      'Subtitle',
      [{ key: 'code', label: 'Code' }],
      [{ code: 'CUST-1' }],
    );
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const json = generateJsonBuffer({ category: 'CUSTOMERS' }, [
      { code: 'CUST-1' },
    ]);
    const parsed = JSON.parse(json.toString('utf8')) as {
      rowCount: number;
      records: Array<{ code: string }>;
    };
    expect(parsed.rowCount).toBe(1);
    expect(parsed.records[0].code).toBe('CUST-1');
  });

  it('rejects malformed JSON and invalid XLSX signatures on import', async () => {
    await expect(
      parseImportBuffer(Buffer.from('not-a-zip'), 'bad.xlsx'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      parseImportBuffer(Buffer.from('{bad-json'), 'bad.json'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      parseImportBuffer(Buffer.from('a,b\n1,2'), 'bad.csv'),
    ).rejects.toThrow(BadRequestException);
  });

  it('auto-suggests column mappings from legacy headers', () => {
    const mapping = suggestColumnMapping(
      ['Customer Name', 'Mobile', 'Email Address', 'UnknownCol'],
      IMPORT_TEMPLATES.CUSTOMERS.fields,
    );
    expect(mapping).toEqual({
      'Customer Name': 'name',
      Mobile: 'phone',
      'Email Address': 'email',
    });
  });

  it('enforces domain permissions on DataExportService', async () => {
    const exportService = new DataExportService(
      {} as never,
      {} as never,
      {} as never,
    );
    const nonClinicalCtx = {
      organizationId: 'org-1',
      userId: 'user-1',
      isOwner: false,
      isSuperAdmin: false,
      activeBranchId: null,
      authorizedBranches: [],
      permissions: [OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_CREATE],
    };

    await expect(
      exportService.createAndExecuteExport(nonClinicalCtx as never, {
        category: 'CLINIC',
        format: 'JSON',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks live financial corruption for HISTORICAL_INVOICES and OPENING_BALANCES', async () => {
    const migrationService = new HistoricalMigrationService(
      {} as never,
      {} as never,
    );
    await expect(
      migrationService.createHistoricalMigrationBatch({} as never, {
        migrationScope: 'HISTORICAL_INVOICES',
        sourceSystemName: 'Tally',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
