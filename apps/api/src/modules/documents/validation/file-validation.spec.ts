import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { FileSignatureInspector } from './file-signature.inspector';
import { FileValidationService } from './file-validation.service';

describe('FileValidationService & FileSignatureInspector (Module 19 Phase 4)', () => {
  const inspector = new FileSignatureInspector();
  const mockPrisma = {
    documentCategoryConfig: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  } as unknown as PrismaService;
  const validationService = new FileValidationService(mockPrisma, inspector);

  it('accepts valid PDF, JPEG, PNG, WebP, DOCX, XLSX, CSV, and TXT signatures', () => {
    expect(
      inspector.inspectBuffer(Buffer.from('%PDF-1.7\n...'), 'application/pdf')
        .valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        'image/jpeg',
      ).valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        'image/png',
      ).valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(
        Buffer.from('RIFF1234WEBP....', 'ascii'),
        'image/webp',
      ).valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(
        Buffer.concat([
          Buffer.from([0x50, 0x4b, 0x03, 0x04]),
          Buffer.from('[Content_Types].xml word/document.xml'),
        ]),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ).valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(
        Buffer.concat([
          Buffer.from([0x50, 0x4b, 0x03, 0x04]),
          Buffer.from('[Content_Types].xml xl/workbook.xml'),
        ]),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ).valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(Buffer.from('col1,col2\n1,2\n'), 'text/csv')
        .valid,
    ).toBe(true);

    expect(
      inspector.inspectBuffer(Buffer.from('plain optical note'), 'text/plain')
        .valid,
    ).toBe(true);
  });

  it('rejects arbitrary ZIP renamed to DOCX/XLSX and spoofed signatures', () => {
    const plainZip = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('random.txt'),
    ]);
    expect(
      inspector.inspectBuffer(
        plainZip,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ).valid,
    ).toBe(false);

    expect(
      inspector.inspectBuffer(Buffer.from('NOT-A-PDF'), 'application/pdf')
        .valid,
    ).toBe(false);
  });

  it('rejects executables, shell scripts, HTML, SVG, and PHP payloads', () => {
    expect(
      inspector.inspectBuffer(Buffer.from('MZ\x90\x00'), 'text/plain').valid,
    ).toBe(false);
    expect(
      inspector.inspectBuffer(Buffer.from('#!/bin/sh\nrm -rf /'), 'text/plain')
        .valid,
    ).toBe(false);
    expect(
      inspector.inspectBuffer(
        Buffer.from('<!DOCTYPE html><script>'),
        'text/plain',
      ).valid,
    ).toBe(false);
    expect(
      inspector.inspectBuffer(
        Buffer.from('<svg onload=alert(1)>'),
        'text/plain',
      ).valid,
    ).toBe(false);
    expect(
      inspector.inspectBuffer(Buffer.from('<?php echo 1; ?>'), 'text/plain')
        .valid,
    ).toBe(false);
  });

  it('rejects blocked extensions, mismatched MIME/extension, empty files, oversized files, and invalid categories', async () => {
    await expect(
      validationService.precheckUploadMetadata({
        organizationId: 'org-1',
        categoryCode: 'GENERAL_DOCUMENT',
        originalFileName: 'payload.svg',
        declaredMimeType: 'image/svg+xml',
        declaredSizeBytes: 100,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationService.precheckUploadMetadata({
        organizationId: 'org-1',
        categoryCode: 'GENERAL_DOCUMENT',
        originalFileName: 'fake.png',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 100,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationService.precheckUploadMetadata({
        organizationId: 'org-1',
        categoryCode: 'GENERAL_DOCUMENT',
        originalFileName: 'empty.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 0,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationService.precheckUploadMetadata({
        organizationId: 'org-1',
        categoryCode: 'SALES_INVOICE',
        originalFileName: 'huge.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 50 * 1024 * 1024,
      }),
    ).rejects.toThrow(PayloadTooLargeException);

    await expect(
      validationService.precheckUploadMetadata({
        organizationId: 'org-1',
        categoryCode: 'NON_EXISTENT_CATEGORY',
        originalFileName: 'doc.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 100,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
