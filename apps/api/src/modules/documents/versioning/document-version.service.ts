import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import * as path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { PrismaService } from '../../../database/prisma.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { StorageChecksumMismatchError } from '../storage/storage-errors';
import { DocumentStorageService } from '../storage/storage.service';
import { StorageQuotaService } from '../upload/storage-quota.service';
import { FileValidationService } from '../validation/file-validation.service';
import { OoxmlValidationSemaphore } from '../validation/ooxml-validation-semaphore';
import { validateZipOoxmlStream } from '../validation/zip-ooxml.validator';

const INSPECTION_BUFFER_BYTES = 64 * 1024;
const OOXML_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OOXML_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class DocumentVersionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: DocumentAccessService,
    private readonly fileValidation: FileValidationService,
    private readonly quotaService: StorageQuotaService,
    private readonly storageService: DocumentStorageService,
    private readonly storageConfig: StorageConfigService,
    private readonly ooxmlSemaphore: OoxmlValidationSemaphore,
    private readonly documentAudit: DocumentAuditService,
  ) {}

  async listVersions(ctx: StaffAccessContext, documentId: string) {
    const doc = await this.accessService.getAuthorizedDocument(ctx, documentId);
    const versions = await this.prisma.documentVersion.findMany({
      where: { documentId: doc.id },
      orderBy: { versionNumber: 'desc' },
    });

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'VERSION_HISTORY_VIEW',
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return versions.map((v) => ({
      id: v.id,
      documentId: v.documentId,
      versionNumber: v.versionNumber,
      originalFileName: v.originalFileName,
      mimeType: v.mimeType,
      fileSizeBytes: Number(v.fileSizeBytes),
      checksumSha256: v.checksumSha256,
      uploadedById: v.uploadedById,
      changeReason: v.changeReason,
      createdAt: v.createdAt,
      isCurrent: v.versionNumber === doc.currentVersionNumber,
    }));
  }

  async uploadNewVersion(
    ctx: StaffAccessContext,
    documentId: string,
    params: {
      originalFileName: string;
      declaredMimeType: string;
      declaredSizeBytes: number;
      expectedSha256?: string;
      changeReason?: string;
      stream: Readable;
    },
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: false,
      },
    );

    const precheck = await this.fileValidation.precheckUploadMetadata({
      organizationId: ctx.organizationId,
      categoryCode: doc.categoryCode,
      originalFileName: params.originalFileName,
      declaredMimeType: params.declaredMimeType,
      declaredSizeBytes: params.declaredSizeBytes,
    });

    await this.quotaService.reserveStorage(
      ctx.organizationId,
      params.declaredSizeBytes,
    );

    const newStorageKey = this.storageService.generateKey({
      organizationId: ctx.organizationId,
      versionNumber: doc.currentVersionNumber + 1,
      extension: precheck.extension,
    });

    const maxAllowedBytes = Math.min(
      precheck.policy.maxBytes,
      params.declaredSizeBytes,
    );
    const inspectionChunks: Buffer[] = [];
    let inspectionCaptured = 0;
    let streamedBytes = 0;

    const guardTransform = new Transform({
      transform(chunk: Buffer | string, _encoding, callback) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        streamedBytes += buf.length;
        if (streamedBytes > maxAllowedBytes) {
          callback(
            new PayloadTooLargeException(
              `Streamed version exceeds declared/allowed limit (${maxAllowedBytes} bytes)`,
            ),
          );
          return;
        }
        if (inspectionCaptured < INSPECTION_BUFFER_BYTES) {
          const remaining = INSPECTION_BUFFER_BYTES - inspectionCaptured;
          const slice = buf.subarray(0, remaining);
          inspectionChunks.push(slice);
          inspectionCaptured += slice.length;
        }
        callback(null, buf);
      },
    });

    const abortController = new AbortController();
    params.stream.once('close', () => {
      if (!params.stream.readableEnded) abortController.abort();
    });
    params.stream.on('error', (err) => {
      abortController.abort();
      guardTransform.destroy(err);
    });

    let putResult: {
      provider: string;
      key: string;
      sizeBytes: number;
      checksumSha256: string;
    };

    try {
      putResult = await this.storageService.putObject({
        key: newStorageKey,
        body: params.stream.pipe(guardTransform),
        contentType: precheck.normalizedMimeType,
        expectedSha256: params.expectedSha256?.trim().toLowerCase(),
        overwrite: false,
      });

      this.fileValidation.validateSignatureAndSize({
        inspectionBuffer: Buffer.concat(inspectionChunks),
        actualSizeBytes: putResult.sizeBytes,
        expectedMimeType: precheck.normalizedMimeType,
        policy: precheck.policy,
      });

      if (
        precheck.normalizedMimeType === OOXML_DOCX ||
        precheck.normalizedMimeType === OOXML_XLSX
      ) {
        const kind =
          precheck.normalizedMimeType === OOXML_DOCX ? 'docx' : 'xlsx';
        const releasePermit = await this.ooxmlSemaphore.acquire(
          abortController.signal,
        );
        try {
          const stored = await this.storageService.getObject(newStorageKey);
          const zipRes = await validateZipOoxmlStream(
            stored.stream,
            kind,
            maxAllowedBytes,
          );
          if (!zipRes.valid) {
            throw new BadRequestException(
              zipRes.reason ?? 'Invalid OOXML archive structure',
            );
          }
        } finally {
          releasePermit();
        }
      }
    } catch (err) {
      await this.storageService
        .deleteObject(newStorageKey)
        .catch(() => undefined);
      await this.quotaService
        .releaseReservation(
          ctx.organizationId,
          BigInt(params.declaredSizeBytes),
        )
        .catch(() => undefined);

      if (err instanceof StorageChecksumMismatchError) {
        throw new BadRequestException({
          code: 'CHECKSUM_MISMATCH',
          message:
            'Uploaded file SHA-256 checksum does not match expectedSha256',
        });
      }
      throw err;
    }

    const scannerProvider = this.storageConfig.getScannerProvider();
    const scanStatus =
      scannerProvider === 'clamav' ? 'PENDING' : 'SCAN_NOT_CONFIGURED';
    const docStatus =
      scannerProvider === 'clamav' ? 'PENDING_SCAN' : 'SCAN_NOT_CONFIGURED';

    try {
      const updated = await this.quotaService.withOrganizationQuotaLock(
        ctx.organizationId,
        async (tx) => {
          const locked = await tx.$queryRaw<
            Array<{ current_version_number: number }>
          >`
            SELECT "current_version_number"
            FROM "documents"
            WHERE "id" = ${doc.id}::uuid AND "organization_id" = ${ctx.organizationId}::uuid
            FOR UPDATE
          `;
          const nextVersion =
            Number(locked[0]?.current_version_number ?? 1) + 1;

          await tx.documentVersion.create({
            data: {
              documentId: doc.id,
              versionNumber: nextVersion,
              storageProvider: putResult.provider,
              storageKey: newStorageKey,
              originalFileName: precheck.safeFileName,
              mimeType: precheck.normalizedMimeType,
              fileSizeBytes: BigInt(putResult.sizeBytes),
              checksumSha256: putResult.checksumSha256,
              uploadedById: ctx.userId,
              changeReason:
                params.changeReason?.trim() || 'Version replacement',
            },
          });

          const nextDoc = await tx.document.update({
            where: { id: doc.id },
            data: {
              currentVersionNumber: nextVersion,
              storageProvider: putResult.provider,
              storageKey: newStorageKey,
              storedFileName: path.basename(newStorageKey),
              originalFileName: precheck.safeFileName,
              mimeType: precheck.normalizedMimeType,
              fileSizeBytes: BigInt(putResult.sizeBytes),
              checksumSha256: putResult.checksumSha256,
              scanStatus,
              status: docStatus,
              integrityStatus: 'VERIFIED',
              integrityVerifiedAt: new Date(),
            },
          });

          await this.quotaService.commitStorage(
            ctx.organizationId,
            {
              reservedBytes: BigInt(params.declaredSizeBytes),
              actualBytes: BigInt(putResult.sizeBytes),
              incrementFileCount: false,
            },
            tx,
          );

          return nextDoc;
        },
      );

      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        versionNumber: updated.currentVersionNumber,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'VERSION_CREATED',
        reason: params.changeReason?.trim() ?? null,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return this.accessService.sanitizeDocumentMetadata(updated);
    } catch (err) {
      await this.storageService
        .deleteObject(newStorageKey)
        .catch(() => undefined);
      await this.quotaService
        .releaseReservation(
          ctx.organizationId,
          BigInt(params.declaredSizeBytes),
        )
        .catch(() => undefined);
      throw err;
    }
  }

  async restoreVersion(
    ctx: StaffAccessContext,
    documentId: string,
    targetVersionNumber: number,
    reason?: string,
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: false,
      },
    );

    if (targetVersionNumber === doc.currentVersionNumber) {
      return this.accessService.sanitizeDocumentMetadata(doc);
    }

    const targetVersion = await this.prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: doc.id,
          versionNumber: targetVersionNumber,
        },
      },
    });
    if (!targetVersion) {
      throw new NotFoundException(
        `Version ${targetVersionNumber} not found for this document`,
      );
    }

    const sizeBytes = Number(targetVersion.fileSizeBytes);
    await this.quotaService.reserveStorage(ctx.organizationId, sizeBytes);

    const extMatch = /\.([a-zA-Z0-9]{1,10})$/.exec(
      targetVersion.originalFileName,
    );
    const copiedKey = this.storageService.generateKey({
      organizationId: ctx.organizationId,
      versionNumber: doc.currentVersionNumber + 1,
      extension: extMatch ? extMatch[1] : undefined,
    });

    try {
      await this.storageService.copyObject({
        organizationId: ctx.organizationId,
        sourceKey: targetVersion.storageKey,
        destinationKey: copiedKey,
      });

      const updated = await this.quotaService.withOrganizationQuotaLock(
        ctx.organizationId,
        async (tx) => {
          const locked = await tx.$queryRaw<
            Array<{ current_version_number: number }>
          >`
            SELECT "current_version_number"
            FROM "documents"
            WHERE "id" = ${doc.id}::uuid AND "organization_id" = ${ctx.organizationId}::uuid
            FOR UPDATE
          `;
          const nextVersion =
            Number(locked[0]?.current_version_number ?? 1) + 1;

          await tx.documentVersion.create({
            data: {
              documentId: doc.id,
              versionNumber: nextVersion,
              storageProvider: targetVersion.storageProvider,
              storageKey: copiedKey,
              originalFileName: targetVersion.originalFileName,
              mimeType: targetVersion.mimeType,
              fileSizeBytes: targetVersion.fileSizeBytes,
              checksumSha256: targetVersion.checksumSha256,
              uploadedById: ctx.userId,
              changeReason:
                reason?.trim() ||
                `Restored from version ${targetVersionNumber}`,
            },
          });

          const nextDoc = await tx.document.update({
            where: { id: doc.id },
            data: {
              currentVersionNumber: nextVersion,
              storageProvider: targetVersion.storageProvider,
              storageKey: copiedKey,
              storedFileName: path.basename(copiedKey),
              originalFileName: targetVersion.originalFileName,
              mimeType: targetVersion.mimeType,
              fileSizeBytes: targetVersion.fileSizeBytes,
              checksumSha256: targetVersion.checksumSha256,
            },
          });

          await this.quotaService.commitStorage(
            ctx.organizationId,
            {
              reservedBytes: BigInt(sizeBytes),
              actualBytes: targetVersion.fileSizeBytes,
              incrementFileCount: false,
            },
            tx,
          );

          return nextDoc;
        },
      );

      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        versionNumber: updated.currentVersionNumber,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'VERSION_RESTORED',
        reason:
          reason?.trim() || `Restored from version ${targetVersionNumber}`,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return this.accessService.sanitizeDocumentMetadata(updated);
    } catch (err) {
      await this.storageService.deleteObject(copiedKey).catch(() => undefined);
      await this.quotaService
        .releaseReservation(ctx.organizationId, BigInt(sizeBytes))
        .catch(() => undefined);
      throw err;
    }
  }
}
