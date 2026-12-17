import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { PrismaService } from '../../../database/prisma.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';
import {
  StorageChecksumMismatchError,
  StorageError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from '../storage/storage-errors';
import { DocumentStorageService } from '../storage/storage.service';
import {
  DEFINITIVE_VERSION_IO_OUTCOMES,
  StorageQuotaService,
  type VersionIoOutcome,
} from '../upload/storage-quota.service';
import { FileValidationService } from '../validation/file-validation.service';
import { OoxmlValidationSemaphore } from '../validation/ooxml-validation-semaphore';
import { validateZipOoxmlStream } from '../validation/zip-ooxml.validator';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import { RetentionPolicyService } from '../retention/retention-policy.service';
import { MalwareScanService } from '../scanning/malware-scan.service';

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
    @Optional() private readonly malwareScanService?: MalwareScanService,
    @Optional() private readonly retentionService?: RetentionPolicyService,
    @Optional() private readonly legalHoldService?: LegalHoldService,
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
      contentLength?: number;
      expectedSha256?: string;
      changeReason?: string;
      stream: Readable;
    },
  ) {
    if (
      params.contentLength !== undefined &&
      (!Number.isSafeInteger(params.contentLength) ||
        params.contentLength < 0 ||
        params.contentLength !== params.declaredSizeBytes)
    ) {
      throw new BadRequestException(
        'Upload Content-Length conflicts with declared version size',
      );
    }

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

    const newStorageKey = this.storageService.generateKey({
      organizationId: ctx.organizationId,
      versionNumber: doc.currentVersionNumber + 1,
      extension: precheck.extension,
    });
    const leaseOwnerToken = randomUUID();

    const reservation = await this.quotaService.createVersionReservation({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      operationType: 'NEW_VERSION',
      requestedBytesNum: params.declaredSizeBytes,
      attemptStorageKey: newStorageKey,
      storageProvider: this.storageService.getProviderName(),
      leaseOwnerToken,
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

    let storageWriteCompleted = false;
    try {
      putResult = await this.storageService.putObject({
        key: newStorageKey,
        body: params.stream.pipe(guardTransform),
        contentType: precheck.normalizedMimeType,
        contentLength: params.declaredSizeBytes,
        expectedSha256: params.expectedSha256?.trim().toLowerCase(),
        overwrite: false,
      });
      storageWriteCompleted = true;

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

      await this.quotaService.markVersionIoCompleted({
        organizationId: ctx.organizationId,
        reservationId: reservation.id,
        outcome: 'PROVIDER_CONFIRMED_SUCCESS',
      });
    } catch (err) {
      await this.quotaService
        .markVersionIoCompleted({
          organizationId: ctx.organizationId,
          reservationId: reservation.id,
          outcome: storageWriteCompleted
            ? 'PROVIDER_CONFIRMED_SUCCESS'
            : this.classifyStorageIoOutcome(err),
        })
        .catch(() => undefined);
      await this.compensateFailedVersionReservation({
        organizationId: ctx.organizationId,
        reservationId: reservation.id,
        leaseOwnerToken,
        storageKey: newStorageKey,
        failureReason:
          err instanceof Error ? err.message : 'VERSION_STREAM_FAILED',
      });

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
          await this.quotaService.assertAndLockReservationForCommit(
            {
              organizationId: ctx.organizationId,
              reservationId: reservation.id,
              leaseOwnerToken,
            },
            tx,
          );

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

          const createdVersion = await tx.documentVersion.create({
            data: {
              documentId: doc.id,
              versionNumber: nextVersion,
              storageProvider: putResult.provider,
              storageKey: newStorageKey,
              originalFileName: precheck.safeFileName,
              mimeType: precheck.normalizedMimeType,
              fileSizeBytes: BigInt(putResult.sizeBytes),
              checksumSha256: putResult.checksumSha256,
              scanStatus,
              scannerProvider: scannerProvider === 'clamav' ? 'clamav' : null,
              scanResultMessage:
                scannerProvider === 'disabled'
                  ? 'Malware scanner is not configured; file has not been scanned'
                  : 'Queued for malware scanning',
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
              scannedAt: null,
              scanResultMessage:
                scannerProvider === 'disabled'
                  ? 'Malware scanner is not configured; file has not been scanned'
                  : 'Queued for malware scanning',
              status: docStatus,
              integrityStatus: 'VERIFIED',
              integrityVerifiedAt: new Date(),
            },
          });

          await this.quotaService.commitVersionReservation(
            {
              organizationId: ctx.organizationId,
              reservationId: reservation.id,
              leaseOwnerToken,
              actualBytes: BigInt(putResult.sizeBytes),
              resultingVersionId: createdVersion.id,
            },
            tx,
          );

          const docWithRetention = this.retentionService
            ? await this.retentionService.assignRetentionInTx(
                tx,
                ctx.organizationId,
                doc.id,
                {
                  operation: 'NEW_VERSION',
                  actorType: 'STAFF',
                  actorId: ctx.userId,
                  ipAddress: ctx.ipAddress,
                  userAgent: ctx.userAgent,
                },
              )
            : nextDoc;

          if (this.legalHoldService) {
            await this.legalHoldService.syncDocumentLegacyCacheForDocInTx(
              tx,
              docWithRetention,
              ctx.userId,
            );
          }

          return { nextDoc: docWithRetention, createdVersion };
        },
      );

      if (scannerProvider === 'clamav' && this.malwareScanService) {
        await this.malwareScanService.enqueueVersionScan({
          organizationId: ctx.organizationId,
          documentId: doc.id,
          versionId: updated.createdVersion.id,
          versionNumber: updated.nextDoc.currentVersionNumber,
          expectedChecksumSha256: updated.createdVersion.checksumSha256,
          triggeredByUserId: ctx.userId,
        });
      }

      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        versionNumber: updated.nextDoc.currentVersionNumber,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'VERSION_CREATED',
        reason: params.changeReason?.trim() ?? null,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return this.accessService.sanitizeDocumentMetadata(updated.nextDoc);
    } catch (err) {
      await this.compensateFailedVersionReservation({
        organizationId: ctx.organizationId,
        reservationId: reservation.id,
        leaseOwnerToken,
        storageKey: newStorageKey,
        failureReason:
          err instanceof Error ? err.message : 'VERSION_FINALIZATION_FAILED',
      });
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
    const extMatch = /\.([a-zA-Z0-9]{1,10})$/.exec(
      targetVersion.originalFileName,
    );
    const copiedKey = this.storageService.generateKey({
      organizationId: ctx.organizationId,
      versionNumber: doc.currentVersionNumber + 1,
      extension: extMatch ? extMatch[1] : undefined,
    });
    const leaseOwnerToken = randomUUID();

    const reservation = await this.quotaService.createVersionReservation({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      operationType: 'RESTORE_VERSION',
      requestedBytesNum: sizeBytes,
      attemptStorageKey: copiedKey,
      storageProvider: targetVersion.storageProvider,
      leaseOwnerToken,
    });

    let storageWriteCompleted = false;
    try {
      await this.storageService.copyObject({
        organizationId: ctx.organizationId,
        sourceKey: targetVersion.storageKey,
        destinationKey: copiedKey,
      });
      storageWriteCompleted = true;

      await this.quotaService.markVersionIoCompleted({
        organizationId: ctx.organizationId,
        reservationId: reservation.id,
        outcome: 'PROVIDER_CONFIRMED_SUCCESS',
      });

      const updated = await this.quotaService.withOrganizationQuotaLock(
        ctx.organizationId,
        async (tx) => {
          await this.quotaService.assertAndLockReservationForCommit(
            {
              organizationId: ctx.organizationId,
              reservationId: reservation.id,
              leaseOwnerToken,
            },
            tx,
          );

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

          const scannerProvider = this.storageConfig.getScannerProvider();
          const hasVerifiedCleanEvidence =
            targetVersion.scanStatus === 'CLEAN' &&
            Boolean(targetVersion.scannedChecksumSha256) &&
            targetVersion.scannedChecksumSha256?.toLowerCase() ===
              targetVersion.checksumSha256.toLowerCase();

          const restoredScanStatus = hasVerifiedCleanEvidence
            ? 'CLEAN'
            : scannerProvider === 'clamav'
              ? 'PENDING'
              : 'SCAN_NOT_CONFIGURED';
          const restoredDocStatus = hasVerifiedCleanEvidence
            ? 'AVAILABLE'
            : scannerProvider === 'clamav'
              ? 'PENDING_SCAN'
              : 'SCAN_NOT_CONFIGURED';

          const createdVersion = await tx.documentVersion.create({
            data: {
              documentId: doc.id,
              versionNumber: nextVersion,
              storageProvider: targetVersion.storageProvider,
              storageKey: copiedKey,
              originalFileName: targetVersion.originalFileName,
              mimeType: targetVersion.mimeType,
              fileSizeBytes: targetVersion.fileSizeBytes,
              checksumSha256: targetVersion.checksumSha256,
              scanStatus: restoredScanStatus,
              scannerProvider: hasVerifiedCleanEvidence
                ? targetVersion.scannerProvider
                : scannerProvider === 'clamav'
                  ? 'clamav'
                  : null,
              scannerEngineVersion: hasVerifiedCleanEvidence
                ? targetVersion.scannerEngineVersion
                : null,
              scannedAt: hasVerifiedCleanEvidence
                ? targetVersion.scannedAt
                : null,
              scannedChecksumSha256: hasVerifiedCleanEvidence
                ? targetVersion.scannedChecksumSha256
                : null,
              scanResultMessage: hasVerifiedCleanEvidence
                ? targetVersion.scanResultMessage
                : scannerProvider === 'disabled'
                  ? 'Malware scanner is not configured; restored version has not been scanned'
                  : 'Queued for malware scanning',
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
              scanStatus: restoredScanStatus,
              scannedAt: hasVerifiedCleanEvidence
                ? targetVersion.scannedAt
                : null,
              scanResultMessage: hasVerifiedCleanEvidence
                ? targetVersion.scanResultMessage
                : scannerProvider === 'disabled'
                  ? 'Malware scanner is not configured; restored version has not been scanned'
                  : 'Queued for malware scanning',
              status: restoredDocStatus,
            },
          });

          await this.quotaService.commitVersionReservation(
            {
              organizationId: ctx.organizationId,
              reservationId: reservation.id,
              leaseOwnerToken,
              actualBytes: targetVersion.fileSizeBytes,
              resultingVersionId: createdVersion.id,
            },
            tx,
          );

          const docWithRetention = this.retentionService
            ? await this.retentionService.assignRetentionInTx(
                tx,
                ctx.organizationId,
                doc.id,
                {
                  operation: 'VERSION_RESTORE',
                  actorType: 'STAFF',
                  actorId: ctx.userId,
                  reason: reason ?? null,
                  ipAddress: ctx.ipAddress,
                  userAgent: ctx.userAgent,
                },
              )
            : nextDoc;

          if (this.legalHoldService) {
            await this.legalHoldService.syncDocumentLegacyCacheForDocInTx(
              tx,
              docWithRetention,
              ctx.userId,
            );
          }

          return {
            nextDoc: docWithRetention,
            createdVersion,
            needsScan: !hasVerifiedCleanEvidence,
          };
        },
      );

      if (
        updated.needsScan &&
        this.storageConfig.getScannerProvider() === 'clamav' &&
        this.malwareScanService
      ) {
        await this.malwareScanService.enqueueVersionScan({
          organizationId: ctx.organizationId,
          documentId: doc.id,
          versionId: updated.createdVersion.id,
          versionNumber: updated.nextDoc.currentVersionNumber,
          expectedChecksumSha256: updated.createdVersion.checksumSha256,
          triggeredByUserId: ctx.userId,
        });
      }

      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        versionNumber: updated.nextDoc.currentVersionNumber,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'VERSION_RESTORED',
        reason:
          reason?.trim() || `Restored from version ${targetVersionNumber}`,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return this.accessService.sanitizeDocumentMetadata(updated.nextDoc);
    } catch (err) {
      await this.quotaService
        .markVersionIoCompleted({
          organizationId: ctx.organizationId,
          reservationId: reservation.id,
          outcome: storageWriteCompleted
            ? 'PROVIDER_CONFIRMED_SUCCESS'
            : this.classifyStorageIoOutcome(err),
        })
        .catch(() => undefined);
      await this.compensateFailedVersionReservation({
        organizationId: ctx.organizationId,
        reservationId: reservation.id,
        leaseOwnerToken,
        storageKey: copiedKey,
        failureReason:
          err instanceof Error ? err.message : 'VERSION_RESTORE_FAILED',
      });
      throw err;
    }
  }

  private async compensateFailedVersionReservation(params: {
    organizationId: string;
    reservationId: string;
    leaseOwnerToken: string;
    storageKey: string;
    failureReason: string;
  }): Promise<void> {
    let cleanupSucceeded = false;
    try {
      await this.storageService.deleteObject(params.storageKey);
      const stillExists = await this.storageService.objectExists(
        params.storageKey,
      );
      cleanupSucceeded = !stillExists;
    } catch {
      cleanupSucceeded = false;
    }

    if (cleanupSucceeded) {
      const released = await this.quotaService
        .releaseVersionReservation({
          organizationId: params.organizationId,
          reservationId: params.reservationId,
          leaseOwnerToken: params.leaseOwnerToken,
          failureReason: params.failureReason,
        })
        .catch(() => false);
      if (!released) {
        await this.prisma.documentStorageReservation
          .updateMany({
            where: {
              id: params.reservationId,
              organizationId: params.organizationId,
              quotaReleased: true,
              cleanupPending: true,
            },
            data: { cleanupPending: false, ioOutcome: 'LATE_WRITE_CLEANED' },
          })
          .catch(() => undefined);
      }
    } else {
      await this.quotaService
        .markVersionReservationFailedCleanupPending({
          organizationId: params.organizationId,
          reservationId: params.reservationId,
          leaseOwnerToken: params.leaseOwnerToken,
          failureReason: params.failureReason,
        })
        .catch(() => undefined);
      await this.quotaService
        .markVersionLateWriteCleanupPending({
          organizationId: params.organizationId,
          reservationId: params.reservationId,
          failureReason: params.failureReason,
        })
        .catch(() => undefined);
    }
  }

  async recoverAbandonedVersionReservations(
    organizationId?: string,
    limit = 50,
    claimTtlMs = 120_000,
    ioGracePeriodMs = 60_000,
  ): Promise<{
    scanned: number;
    released: number;
    lateCleaned: number;
    recheckedPending: number;
    deferredInFlight: number;
    skipped: number;
    failed: number;
  }> {
    const now = new Date();
    const candidates = await this.prisma.documentStorageReservation.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        quotaCommitted: false,
        OR: [
          { quotaReleased: false },
          { cleanupPending: true },
          {
            cleanupState: {
              in: [
                'PENDING_CLEANUP',
                'UNCERTAIN_LATE_WRITE',
                'FAILED_RETRYABLE',
              ],
            },
          },
        ],
        AND: [
          {
            OR: [
              { cleanupRetryEligibleAt: null },
              { cleanupRetryEligibleAt: { lte: now } },
            ],
          },
          {
            OR: [
              { leaseOwnerToken: null },
              { leaseExpiresAt: null },
              { leaseExpiresAt: { lte: now } },
            ],
          },
          {
            OR: [
              { recoveryClaimToken: null },
              { recoveryClaimExpiresAt: null },
              { recoveryClaimExpiresAt: { lte: now } },
            ],
          },
          {
            OR: [
              { leaseExpiresAt: { lte: now } },
              { recoveryClaimExpiresAt: { lte: now } },
              { cleanupPending: true },
              {
                cleanupState: {
                  in: [
                    'PENDING_CLEANUP',
                    'UNCERTAIN_LATE_WRITE',
                    'FAILED_RETRYABLE',
                  ],
                },
              },
              { status: { in: ['FAILED', 'EXPIRED'] } },
            ],
          },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    let released = 0;
    let lateCleaned = 0;
    let recheckedPending = 0;
    let deferredInFlight = 0;
    let skipped = 0;
    let failed = 0;

    for (const res of candidates) {
      if (
        res.ioOutcome === 'IN_FLIGHT' &&
        !res.ioCompletedAt &&
        res.leaseExpiresAt &&
        res.leaseExpiresAt.getTime() + ioGracePeriodMs > now.getTime()
      ) {
        deferredInFlight += 1;
        continue;
      }

      const claimToken = randomUUID();
      const claimed =
        await this.quotaService.claimVersionReservationForRecovery({
          organizationId: res.organizationId,
          reservationId: res.id,
          claimToken,
          claimTtlMs,
          ioGracePeriodMs,
        });
      if (!claimed) {
        skipped += 1;
        continue;
      }

      try {
        if (res.attemptStorageKey) {
          const versionRef = await this.prisma.documentVersion.findFirst({
            where: {
              storageKey: res.attemptStorageKey,
              document: { organizationId: res.organizationId },
            },
            select: { id: true },
          });
          if (versionRef) {
            await this.quotaService.markVersionCleanupProtectedByVersion({
              organizationId: res.organizationId,
              reservationId: res.id,
              recoveryClaimToken: claimToken,
            });
            skipped += 1;
            continue;
          }

          const claimStillValid =
            await this.quotaService.isVersionRecoveryClaimValid(
              res.id,
              claimToken,
            );
          if (!claimStillValid) {
            skipped += 1;
            continue;
          }

          let objectExisted = false;
          const exists = await this.storageService.objectExists(
            res.attemptStorageKey,
          );
          if (exists) {
            objectExisted = true;
            const validBeforeDelete =
              await this.quotaService.isVersionRecoveryClaimValid(
                res.id,
                claimToken,
              );
            if (!validBeforeDelete) {
              skipped += 1;
              continue;
            }
            await this.storageService.deleteObject(res.attemptStorageKey);
            const stillExists = await this.storageService.objectExists(
              res.attemptStorageKey,
            );
            if (stillExists) {
              throw new Error('OBJECT_STILL_EXISTS_AFTER_DELETE');
            }
          }

          if (res.quotaReleased) {
            if (objectExisted) {
              const cleared =
                await this.quotaService.clearVersionLateWriteCleanupPending({
                  organizationId: res.organizationId,
                  reservationId: res.id,
                  recoveryClaimToken: claimToken,
                });
              if (cleared) {
                lateCleaned += 1;
                await this.documentAudit
                  .recordAccess({
                    organizationId: res.organizationId,
                    documentId: res.documentId,
                    actorType: 'SYSTEM',
                    action: 'VERSION_LATE_OBJECT_CLEANED',
                    reason: `Deleted late-written object for ${res.operationType} reservation ${res.id}`,
                  })
                  .catch(() => undefined);
              } else {
                skipped += 1;
              }
            } else {
              // Only definitive provider-confirmed completion/failure authorizes absence-based finalization
              const finalize =
                Boolean(res.ioCompletedAt) &&
                Boolean(res.ioOutcome) &&
                DEFINITIVE_VERSION_IO_OUTCOMES.has(res.ioOutcome as string);
              const updated =
                await this.quotaService.recordUncertainTombstoneAbsentRecheck({
                  organizationId: res.organizationId,
                  reservationId: res.id,
                  recoveryClaimToken: claimToken,
                  finalize,
                });
              if (updated) {
                recheckedPending += 1;
              } else {
                skipped += 1;
              }
            }
          } else {
            const hasDefinitiveIo =
              Boolean(res.ioCompletedAt) &&
              Boolean(res.ioOutcome) &&
              DEFINITIVE_VERSION_IO_OUTCOMES.has(res.ioOutcome as string);
            const uncertainIo = !hasDefinitiveIo && !objectExisted;
            const wasReleased =
              await this.quotaService.releaseVersionReservation({
                organizationId: res.organizationId,
                reservationId: res.id,
                recoveryClaimToken: claimToken,
                markExpired: true,
                preserveUncertainTombstone: uncertainIo,
                cleanupResult: objectExisted
                  ? 'OBJECT_DELETED_AND_QUOTA_RELEASED'
                  : uncertainIo
                    ? 'QUOTA_RELEASED_IO_UNCERTAIN'
                    : 'CLEANED',
              });
            if (wasReleased) {
              released += 1;
              await this.documentAudit
                .recordAccess({
                  organizationId: res.organizationId,
                  documentId: res.documentId,
                  actorType: 'SYSTEM',
                  action: 'VERSION_RESERVATION_RECOVERED',
                  reason: `Released abandoned ${res.operationType} reservation ${res.id}`,
                })
                .catch(() => undefined);
            } else {
              skipped += 1;
            }
          }
        } else {
          if (!res.quotaReleased) {
            const wasReleased =
              await this.quotaService.releaseVersionReservation({
                organizationId: res.organizationId,
                reservationId: res.id,
                recoveryClaimToken: claimToken,
                markExpired: true,
              });
            if (wasReleased) {
              released += 1;
            } else {
              skipped += 1;
            }
          } else {
            await this.quotaService.clearVersionLateWriteCleanupPending({
              organizationId: res.organizationId,
              reservationId: res.id,
              recoveryClaimToken: claimToken,
            });
          }
        }
      } catch (err) {
        failed += 1;
        await this.quotaService
          .markVersionReservationFailedCleanupPending({
            organizationId: res.organizationId,
            reservationId: res.id,
            recoveryClaimToken: claimToken,
            failureReason:
              err instanceof Error ? err.message : 'RECOVERY_CLEANUP_FAILED',
          })
          .catch(() => undefined);
        await this.quotaService
          .markVersionLateWriteCleanupPending({
            organizationId: res.organizationId,
            reservationId: res.id,
            failureReason:
              err instanceof Error ? err.message : 'RECOVERY_CLEANUP_FAILED',
          })
          .catch(() => undefined);
      }
    }

    return {
      scanned: candidates.length,
      released,
      lateCleaned,
      recheckedPending,
      deferredInFlight,
      skipped,
      failed,
    };
  }

  private classifyStorageIoOutcome(err: unknown): VersionIoOutcome {
    // Walk the cause chain first so wrapped timeouts, aborts, or connection losses never become definitive failures
    const chain: unknown[] = [];
    const seen = new Set<unknown>();
    let current: unknown = err;
    while (current && !seen.has(current) && chain.length < 8) {
      seen.add(current);
      chain.push(current);
      current =
        typeof current === 'object' && current !== null && 'cause' in current
          ? (current as { cause?: unknown }).cause
          : undefined;
    }

    for (const item of chain) {
      if (item instanceof StorageTimeoutError) {
        return 'CLIENT_TIMEOUT';
      }
      if (item instanceof StorageProviderUnavailableError) {
        return 'CONNECTION_LOST';
      }
      const errObj = item as {
        name?: string;
        code?: string;
        Code?: string;
      } | null;
      const errName = errObj?.name ?? '';
      const errCode = errObj?.code ?? errObj?.Code ?? '';

      if (
        errName === 'TimeoutError' ||
        errCode === 'TimeoutError' ||
        errCode === 'ETIMEDOUT' ||
        errCode === 'RequestTimeout'
      ) {
        return 'CLIENT_TIMEOUT';
      }
      if (errName === 'AbortError' || errCode === 'ABORT_ERR') {
        return 'CLIENT_ABORT';
      }
      if (
        errCode === 'ECONNRESET' ||
        errCode === 'ECONNREFUSED' ||
        errCode === 'EPIPE' ||
        errCode === 'ENOTFOUND' ||
        errCode === 'UND_ERR_SOCKET'
      ) {
        return 'CONNECTION_LOST';
      }
    }

    for (const item of chain) {
      if (item instanceof StorageError) {
        return item.retryable
          ? 'UNKNOWN_OUTCOME'
          : 'PROVIDER_CONFIRMED_FAILURE';
      }
    }

    if (
      err instanceof BadRequestException ||
      err instanceof PayloadTooLargeException
    ) {
      return 'PROVIDER_CONFIRMED_FAILURE';
    }

    return 'UNKNOWN_OUTCOME';
  }
}
