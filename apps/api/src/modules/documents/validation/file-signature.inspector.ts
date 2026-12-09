import { Injectable } from '@nestjs/common';

export interface SignatureInspectionResult {
  valid: boolean;
  detectedMimeType?: string;
  reason?: string;
}

const OOXML_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OOXML_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class FileSignatureInspector {
  inspectBuffer(
    buffer: Buffer,
    declaredMimeType: string,
  ): SignatureInspectionResult {
    if (buffer.length === 0) {
      return { valid: false, reason: 'Empty file is not permitted' };
    }

    const mime = declaredMimeType.trim().toLowerCase();

    // Reject common executable / script / HTML / SVG signatures immediately
    if (this.looksLikeDangerousPayload(buffer)) {
      return {
        valid: false,
        reason: 'Executable, script, HTML, or SVG payload detected',
      };
    }

    if (mime === 'application/pdf') {
      const header = buffer.subarray(0, 5).toString('ascii');
      return header === '%PDF-'
        ? { valid: true, detectedMimeType: 'application/pdf' }
        : { valid: false, reason: 'File header does not match PDF signature' };
    }

    if (mime === 'image/jpeg') {
      const ok =
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff;
      return ok
        ? { valid: true, detectedMimeType: 'image/jpeg' }
        : { valid: false, reason: 'File header does not match JPEG signature' };
    }

    if (mime === 'image/png') {
      const pngSig = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      const ok = buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSig);
      return ok
        ? { valid: true, detectedMimeType: 'image/png' }
        : { valid: false, reason: 'File header does not match PNG signature' };
    }

    if (mime === 'image/webp') {
      const ok =
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      return ok
        ? { valid: true, detectedMimeType: 'image/webp' }
        : { valid: false, reason: 'File header does not match WebP signature' };
    }

    if (mime === OOXML_DOCX || mime === OOXML_XLSX) {
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04;
      if (!isZip) {
        return {
          valid: false,
          reason: 'OOXML document does not have a valid ZIP container header',
        };
      }

      const asciiWindow = buffer.toString('latin1');
      const hasContentTypes = asciiWindow.includes('[Content_Types].xml');
      const requiredFolder = mime === OOXML_DOCX ? 'word/' : 'xl/';
      const hasOfficeDir = asciiWindow.includes(requiredFolder);

      if (!hasContentTypes || !hasOfficeDir) {
        return {
          valid: false,
          reason: `ZIP container is missing required OOXML entries (${requiredFolder} and [Content_Types].xml)`,
        };
      }
      return { valid: true, detectedMimeType: mime };
    }

    if (mime === 'text/csv' || mime === 'text/plain') {
      if (buffer.includes(0x00)) {
        return {
          valid: false,
          reason: 'Binary NUL bytes are not permitted in text/CSV files',
        };
      }
      // Reject high ratio of non-printable control bytes
      let controlCount = 0;
      const sampleLen = Math.min(buffer.length, 4096);
      for (let i = 0; i < sampleLen; i += 1) {
        const b = buffer[i];
        if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
          controlCount += 1;
        }
      }
      if (controlCount > 0) {
        return {
          valid: false,
          reason: 'Unexpected binary control characters in text/CSV payload',
        };
      }
      return { valid: true, detectedMimeType: mime };
    }

    return { valid: false, reason: `Unsupported MIME type: ${mime}` };
  }

  private looksLikeDangerousPayload(buffer: Buffer): boolean {
    if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
      return true; // PE / EXE (MZ)
    }
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x7f &&
      buffer[1] === 0x45 &&
      buffer[2] === 0x4c &&
      buffer[3] === 0x46
    ) {
      return true; // ELF binary
    }
    if (buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21) {
      return true; // Shebang (#!)
    }

    const headText = buffer
      .subarray(0, Math.min(buffer.length, 512))
      .toString('utf8')
      .trimStart()
      .toLowerCase();

    if (
      headText.startsWith('<!doctype html') ||
      headText.startsWith('<html') ||
      headText.startsWith('<script') ||
      headText.startsWith('<svg') ||
      headText.startsWith('<?php')
    ) {
      return true;
    }

    return false;
  }
}
