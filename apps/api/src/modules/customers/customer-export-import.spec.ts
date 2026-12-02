import { sanitizeCsvCell } from './customer-export.service';
import { parseCsvMatrix } from './customer-import.service';

describe('Customer CSV Import & Export Helpers', () => {
  it('neutralizes spreadsheet formula injection prefixes cleanly', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+1+2')).toBe(`"'+1+2"`);
    expect(sanitizeCsvCell('-2*5')).toBe(`"'-2*5"`);
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe(`"'@SUM(A1:A2)"`);
    expect(sanitizeCsvCell('Mohammed Sheikh')).toBe(`"Mohammed Sheikh"`);
    expect(sanitizeCsvCell(null)).toBe(`""`);
  });

  it('parses RFC-4180 CSV with BOM, quoted commas, and escaped quotes', () => {
    const csv =
      '\uFEFFfirstName,lastName,primaryPhone,addressLine1\r\n' +
      'Aarav,"Rao, Jr.",9845011223,"12 ""MG"" Road, Mangalore"\r\n';

    const matrix = parseCsvMatrix(csv);
    expect(matrix).toHaveLength(2);
    expect(matrix[0]).toEqual([
      'firstName',
      'lastName',
      'primaryPhone',
      'addressLine1',
    ]);
    expect(matrix[1]).toEqual([
      'Aarav',
      'Rao, Jr.',
      '9845011223',
      '12 "MG" Road, Mangalore',
    ]);
  });
});
