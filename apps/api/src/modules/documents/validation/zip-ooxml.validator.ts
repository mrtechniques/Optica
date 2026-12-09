import { Readable } from 'node:stream';

export interface ZipValidationLimits {
  maxEntries: number;
  maxEntryUncompressedBytes: number;
  maxTotalUncompressedBytes: number;
  maxCompressionRatio: number;
}

export const DEFAULT_ZIP_LIMITS: ZipValidationLimits = {
  maxEntries: 10_000,
  maxEntryUncompressedBytes: 100 * 1024 * 1024, // 100 MiB
  maxTotalUncompressedBytes: 250 * 1024 * 1024, // 250 MiB
  maxCompressionRatio: 100,
};

export interface ZipOoxmlValidationResult {
  valid: boolean;
  entryCount?: number;
  reason?: string;
}

const EOCD_SIG = 0x06054b50;
const CD_HEADER_SIG = 0x02014b50;
const MAX_EOCD_SEARCH = 22 + 65535;

export function validateZipOoxmlBuffer(
  buffer: Buffer,
  kind: 'docx' | 'xlsx',
  limits: ZipValidationLimits = DEFAULT_ZIP_LIMITS,
): ZipOoxmlValidationResult {
  if (buffer.length < 22) {
    return {
      valid: false,
      reason: 'Archive is smaller than minimum ZIP EOCD size',
    };
  }

  // Locate EOCD within permitted comment range at the end of the archive
  const searchStart = Math.max(0, buffer.length - MAX_EOCD_SEARCH);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      const commentLength = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLength === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    return {
      valid: false,
      reason: 'Malformed ZIP archive: missing or invalid EOCD',
    };
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const cdStartDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== totalEntries) {
    return {
      valid: false,
      reason: 'Multi-disk ZIP archives are not supported',
    };
  }

  if (totalEntries === 0) {
    return { valid: false, reason: 'ZIP archive contains no entries' };
  }

  if (totalEntries > limits.maxEntries) {
    return {
      valid: false,
      reason: `ZIP archive entry count (${totalEntries}) exceeds limit (${limits.maxEntries})`,
    };
  }

  if (cdOffset + cdSize > eocdOffset || cdSize === 0) {
    return {
      valid: false,
      reason: 'Invalid ZIP central directory offset or size',
    };
  }

  const criticalCounts = new Map<string, number>();
  const requiredEntries =
    kind === 'docx'
      ? ['[Content_Types].xml', 'word/document.xml']
      : ['[Content_Types].xml', 'xl/workbook.xml'];

  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (cursor + 46 > cdOffset + cdSize || cursor + 46 > eocdOffset) {
      return {
        valid: false,
        reason: 'Truncated ZIP central directory entry',
      };
    }

    if (buffer.readUInt32LE(cursor) !== CD_HEADER_SIG) {
      return {
        valid: false,
        reason: 'Malformed ZIP central directory header signature',
      };
    }

    const gpFlag = buffer.readUInt16LE(cursor + 8);
    if ((gpFlag & 0x0001) !== 0) {
      return {
        valid: false,
        reason: 'Encrypted ZIP archives are not permitted',
      };
    }

    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    if (localHeaderOffset >= cdOffset) {
      return {
        valid: false,
        reason: 'Invalid ZIP local file header offset',
      };
    }

    if (uncompressedSize > limits.maxEntryUncompressedBytes) {
      return {
        valid: false,
        reason: 'ZIP entry uncompressed size exceeds maximum permitted limit',
      };
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > limits.maxTotalUncompressedBytes) {
      return {
        valid: false,
        reason: 'ZIP total uncompressed size exceeds maximum permitted limit',
      };
    }

    if (
      (compressedSize === 0 && uncompressedSize > 0) ||
      (compressedSize > 0 &&
        uncompressedSize / compressedSize > limits.maxCompressionRatio)
    ) {
      return {
        valid: false,
        reason: 'Suspicious ZIP compression ratio detected',
      };
    }

    const nameStart = cursor + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd + extraLen + commentLen > cdOffset + cdSize) {
      return {
        valid: false,
        reason: 'Truncated ZIP entry metadata',
      };
    }

    const entryName = buffer.subarray(nameStart, nameEnd).toString('utf8');
    if (
      !entryName ||
      entryName.includes('\0') ||
      entryName.includes('\\') ||
      entryName.startsWith('/') ||
      entryName.split('/').includes('..')
    ) {
      return {
        valid: false,
        reason: 'ZIP entry contains unsafe path traversal characters',
      };
    }

    if (requiredEntries.includes(entryName)) {
      const nextCount = (criticalCounts.get(entryName) ?? 0) + 1;
      if (nextCount > 1) {
        return {
          valid: false,
          reason: `Duplicate critical OOXML entry detected: ${entryName}`,
        };
      }
      criticalCounts.set(entryName, nextCount);
    }

    cursor = nameEnd + extraLen + commentLen;
  }

  for (const req of requiredEntries) {
    if ((criticalCounts.get(req) ?? 0) !== 1) {
      return {
        valid: false,
        reason: `Missing required OOXML entry in central directory: ${req}`,
      };
    }
  }

  return { valid: true, entryCount: totalEntries };
}

export async function validateZipOoxmlStream(
  stream: Readable,
  kind: 'docx' | 'xlsx',
  maxFileBytes: number,
  limits: ZipValidationLimits = DEFAULT_ZIP_LIMITS,
): Promise<ZipOoxmlValidationResult> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk as Uint8Array);
    total += buf.length;
    if (total > maxFileBytes) {
      return {
        valid: false,
        reason: `Archive exceeds maximum bounded validation size (${maxFileBytes} bytes)`,
      };
    }
    chunks.push(buf);
  }

  return validateZipOoxmlBuffer(Buffer.concat(chunks), kind, limits);
}
