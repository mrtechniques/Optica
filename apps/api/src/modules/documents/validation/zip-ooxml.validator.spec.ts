import { validateZipOoxmlBuffer } from './zip-ooxml.validator';

export interface SyntheticZipEntry {
  name: string;
  content?: Buffer;
  gpFlag?: number;
  overrideUncompressedSize?: number;
  overrideCompressedSize?: number;
}

export function buildSyntheticZip(entries: SyntheticZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const data = entry.content ?? Buffer.from('x');
    const compressedSize = entry.overrideCompressedSize ?? data.length;
    const uncompressedSize = entry.overrideUncompressedSize ?? data.length;
    const gpFlag = entry.gpFlag ?? 0;

    const local = Buffer.alloc(30 + nameBuf.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(gpFlag, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(compressedSize, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);
    data.copy(local, 30 + nameBuf.length);
    localParts.push(local);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(gpFlag, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt32LE(compressedSize, 20);
    cd.writeUInt32LE(uncompressedSize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe('ZIP OOXML Structural Validator (Module 19 Phase 4.1)', () => {
  it('accepts valid small DOCX and XLSX archives', () => {
    const docx = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
    ]);
    expect(validateZipOoxmlBuffer(docx, 'docx').valid).toBe(true);

    const xlsx = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'xl/workbook.xml' },
    ]);
    expect(validateZipOoxmlBuffer(xlsx, 'xlsx').valid).toBe(true);
  });

  it('accepts large DOCX where required entries appear after 64 KB', () => {
    const largeMedia = Buffer.alloc(75 * 1024, 0x41);
    const largeDocx = buildSyntheticZip([
      { name: 'word/media/image1.png', content: largeMedia },
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
    ]);
    expect(validateZipOoxmlBuffer(largeDocx, 'docx').valid).toBe(true);
  });

  it('rejects arbitrary ZIP renamed to DOCX/XLSX and missing required entries', () => {
    const plainZip = buildSyntheticZip([{ name: 'notes.txt' }]);
    expect(validateZipOoxmlBuffer(plainZip, 'docx').valid).toBe(false);
    expect(validateZipOoxmlBuffer(plainZip, 'xlsx').valid).toBe(false);

    const missingWordDoc = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/styles.xml' },
    ]);
    expect(validateZipOoxmlBuffer(missingWordDoc, 'docx').valid).toBe(false);
  });

  it('rejects malformed EOCD and invalid central directory offsets', () => {
    expect(
      validateZipOoxmlBuffer(Buffer.from('PK\x03\x04not-a-zip'), 'docx').valid,
    ).toBe(false);

    const badOffset = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
    ]);
    // Corrupt CD offset in EOCD
    badOffset.writeUInt32LE(badOffset.length + 500, badOffset.length - 6);
    expect(validateZipOoxmlBuffer(badOffset, 'docx').valid).toBe(false);
  });

  it('rejects duplicate critical entries, path traversal names, and encrypted archives', () => {
    const dup = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
    ]);
    expect(validateZipOoxmlBuffer(dup, 'docx').valid).toBe(false);

    const traversal = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
      { name: '../../etc/passwd' },
    ]);
    expect(validateZipOoxmlBuffer(traversal, 'docx').valid).toBe(false);

    const encrypted = buildSyntheticZip([
      { name: '[Content_Types].xml', gpFlag: 0x0001 },
      { name: 'word/document.xml' },
    ]);
    expect(validateZipOoxmlBuffer(encrypted, 'docx').valid).toBe(false);
  });

  it('enforces entry count, compression ratio, and uncompressed size limits', () => {
    const manyEntries = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
      { name: 'word/extra1.xml' },
      { name: 'word/extra2.xml' },
    ]);
    expect(
      validateZipOoxmlBuffer(manyEntries, 'docx', {
        maxEntries: 3,
        maxEntryUncompressedBytes: 1024 * 1024,
        maxTotalUncompressedBytes: 10 * 1024 * 1024,
        maxCompressionRatio: 100,
      }).valid,
    ).toBe(false);

    const zipBombRatio = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      {
        name: 'word/document.xml',
        overrideCompressedSize: 10,
        overrideUncompressedSize: 100_000,
      },
    ]);
    expect(validateZipOoxmlBuffer(zipBombRatio, 'docx').valid).toBe(false);

    const oversizedEntry = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      {
        name: 'word/document.xml',
        overrideCompressedSize: 100 * 1024 * 1024,
        overrideUncompressedSize: 150 * 1024 * 1024,
      },
    ]);
    expect(validateZipOoxmlBuffer(oversizedEntry, 'docx').valid).toBe(false);
  });
});
