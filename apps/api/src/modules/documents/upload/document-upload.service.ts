import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { StorageChecksumMismatchError } from '../storage/storage-errors';
import { DocumentStorageService } from '../storage/storage.service';
import {
  classifyStorageIoOutcome,
  DEFINITIVE_STORAGE_IO_OUTCOMES,
  type StorageIoOutcome,
} from '../storage/storage-io-outcome.util';
import { normalizeSafeFileName } from '../validation/file-type-policy';
import { FileValidationService } from '../validation/file-validation.service';
import { OoxmlValidationSemaphore } from '../validation/ooxml-validation-semaphore';
import { validateZipOoxmlStream } from '../validation/zip-ooxml.validator';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import { RetentionPolicyService } from '../retention/retention-policy.service';
import { MalwareScanService } from '../scanning/malware-scan.service';
import { StorageQuotaService } from './storage-quota.service';

const INSPECTION_BUFFER_BYTES = 64 * 1024;
const UPLOAD_LEASE_TTL_MS = 2 * 60 * 1000;
const LEASE_RENEWAL_INTERVAL_MS = 30 * 1000;

const OOXML_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OOXML_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class DocumentUploadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileValidation: FileValidationService,
    private readonly quotaService: StorageQuotaService,
    private readonly storageService: DocumentStorageService,
    private readonly storageConfig: StorageConfigService,
    private readonly ooxmlSemaphore: OoxmlValidationSemaphore,
    private readonly auditService: AuditService,
    @Optional() private readonly malwareScanService?: MalwareScanService,
    @Optional() private readonly retentionService?: RetentionPolicyService,
    @Optional() private readonly legalHoldService?: LegalHoldService,
  ) {}

  async renewUploadLease(
    organizationId: string,
    sessionId: string,
    leaseOwnerToken: string,
  ): Promise<boolean> {
    const res = await this.prisma.documentUploadSession.updateMany({
      where: {
        id: sessionId,
        organizationId,
        status: 'UPLOADING',
        leaseOwnerToken,
      },
      data: {
        leaseExpiresAt: new Date(Date.now() + UPLOAD_LEASE_TTL_MS),
      },
    });
    return res.count > 0;
  }

  async uploadToSession(params: {
    organizationId: string;
    branchId: string | null;
    actorUserId: string;
    sessionId: string;
    stream: Readable;
    contentLength?: number;
    requestId?: string;
    ipAddress?: string;
    leaseRenewalIntervalMs?: number;
  }) {
    let earlyStreamError: unknown = null;
    const onEarlyStreamError = (err: unknown) => {
      earlyStreamError = err;
    };
    params.stream.pause();
    params.stream.on('error', onEarlyStreamError);

    const session = await this.prisma.documentUploadSession.findFirst({
      where: {
        id: params.sessionId,
        organizationId: params.organizationId,
      },
    });
    if (!session) {
      throw new NotFoundException('Upload session not found');
    }
    if (session.createdById && session.createdById !== params.actorUserId) {
      throw new ForbiddenException(
        'Only the initiating user may upload to this session',
      );
    }
    if (
      session.branchId &&
      params.branchId &&
      session.branchId !== params.branchId
    ) {
      throw new ForbiddenException(
        'Active branch context does not match upload session branch',
      );
    }

    const now = new Date();
    if (session.status === 'RESERVED' && session.expiresAt <= now) {
      const expiredCount = await this.quotaService.withOrganizationQuotaLock(
        params.organizationId,
        async (tx) => {
          const expiredClaim = await tx.documentUploadSession.updateMany({
            where: {
              id: session.id,
              organizationId: params.organizationId,
              status: 'RESERVED',
            },
            data: { status: 'EXPIRED' },
          });
          if (expiredClaim.count > 0) {
            await this.quotaService.releaseReservationForSession(
              params.organizationId,
              session.id,
              tx,
            );
          }
          return expiredClaim.count;
        },
      );
      if (expiredCount > 0) {
        await this.auditService.log({
          organizationId: params.organizationId,
          branchId: session.branchId,
          actorUserId: params.actorUserId,
          action: 'DOCUMENT_UPLOAD_EXPIRED',
          entityType: 'DocumentUploadSession',
          entityId: session.id,
          requestId: params.requestId,
          ipAddress: params.ipAddress,
        });
      }
      throw new BadRequestException('Upload session has expired');
    }

    const { extension } = normalizeSafeFileName(
      session.originalFileName ?? 'document.bin',
    );
    const attemptStorageKey = this.storageService.generateKey({
      organizationId: params.organizationId,
      versionNumber: 1,
      extension,
    });
    const categoryCode = session.categoryCode ?? 'GENERAL_DOCUMENT';
    const policy = await this.fileValidation.resolveCategoryPolicy(
      params.organizationId,
      categoryCode,
    );
    const maxAllowedBytes = Math.min(
      policy.maxBytes,
      Number(session.reservedBytes),
    );

    if (params.contentLength !== undefined) {
      if (
        typeof params.contentLength !== 'number' ||
        !Number.isSafeInteger(params.contentLength) ||
        params.contentLength < 0
      ) {
        throw new BadRequestException('Invalid upload Content-Length');
      }
      if (params.contentLength > maxAllowedBytes) {
        throw new PayloadTooLargeException(
          `Declared Content-Length (${params.contentLength} bytes) exceeds reserved/allowed limit (${maxAllowedBytes} bytes)`,
        );
      }
    }

    const declaredContentLength = params.contentLength;

    const leaseOwnerToken = randomUUID();
    const initialLeaseExpiry = new Date(Date.now() + UPLOAD_LEASE_TTL_MS);

    // L-03: Lease-claim runs outside `withOrganizationQuotaLock` intentionally:
    // it only transitions RESERVED/expired-lease UPLOADING -> UPLOADING with a fresh
    // `leaseOwnerToken` and isolated `attemptStorageKey` without mutating quota counters.
    // Finalization and compensation both acquire `withOrganizationQuotaLock` and verify
    // `leaseOwnerToken` conditionally, preventing stale commits, double releases, and lock-order inversion.
    const claimed = await this.prisma.$transaction(async (tx) => {
      const claimRes = await tx.documentUploadSession.updateMany({
        where: {
          id: session.id,
          organizationId: params.organizationId,
          OR: [
            { status: 'RESERVED', expiresAt: { gt: now } },
            { status: 'UPLOADING', leaseExpiresAt: { lte: now } },
          ],
        },
        data: {
          status: 'UPLOADING',
          leaseOwnerToken,
          leaseExpiresAt: initialLeaseExpiry,
          storageKey: attemptStorageKey,
        },
      });

      if (claimRes.count === 0) {
        return false;
      }

      // Mark any prior expired/abandoned attempt as ABORTED before recording the new attempt
      await tx.documentUploadAttempt.updateMany({
        where: {
          uploadSessionId: session.id,
          status: 'ACTIVE',
        },
        data: {
          status: 'ABORTED',
          cleanupPending: true,
          cleanupState: 'UNCERTAIN_LATE_WRITE',
          lastCleanupResult: 'LEASE_EXPIRED_ABORTED',
          completedAt: new Date(),
        },
      });

      await tx.documentUploadAttempt.create({
        data: {
          organizationId: params.organizationId,
          uploadSessionId: session.id,
          leaseOwnerToken,
          storageProvider: this.storageService.getProviderName(),
          storageKey: attemptStorageKey,
          status: 'ACTIVE',
          ioStartedAt: new Date(),
          ioOutcome: 'IN_FLIGHT',
        },
      });

      return true;
    });

    if (!claimed) {
      throw new ConflictException(
        `Upload session cannot accept upload in status ${session.status}`,
      );
    }

    await this.auditService.log({
      organizationId: params.organizationId,
      branchId: session.branchId,
      actorUserId: params.actorUserId,
      action: 'DOCUMENT_UPLOAD_STARTED',
      entityType: 'DocumentUploadSession',
      entityId: session.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
    });

    const inspectionChunks: Buffer[] = [];
    let inspectionCaptured = 0;
    let streamedBytes = 0;
    let lastLeaseRenewalMs = Date.now();
    const renewalInterval =
      params.leaseRenewalIntervalMs ?? LEASE_RENEWAL_INTERVAL_MS;

    const renewFn = () =>
      this.renewUploadLease(params.organizationId, session.id, leaseOwnerToken);

    const abortController = new AbortController();
    params.stream.once('close', () => {
      if (!params.stream.readableEnded) {
        abortController.abort();
      }
    });

    const guardTransform = new Transform({
      transform(chunk: Buffer | string, _encoding, callback) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        streamedBytes += buf.length;
        if (
          declaredContentLength !== undefined &&
          streamedBytes > declaredContentLength
        ) {
          callback(
            new PayloadTooLargeException(
              `Streamed upload exceeds declared Content-Length (${declaredContentLength} bytes)`,
            ),
          );
          return;
        }
        if (streamedBytes > maxAllowedBytes) {
          callback(
            new PayloadTooLargeException(
              `Streamed upload exceeds reserved/allowed limit (${maxAllowedBytes} bytes)`,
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

        const currentMs = Date.now();
        if (currentMs - lastLeaseRenewalMs >= renewalInterval) {
          lastLeaseRenewalMs = currentMs;
          renewFn()
            .then((ok) => {
              if (!ok) {
                abortController.abort();
                callback(
                  new ConflictException(
                    'Upload lease ownership lost during streaming',
                  ),
                );
              } else {
                callback(null, buf);
              }
            })
            .catch(() => {
              abortController.abort();
              callback(
                new ConflictException(
                  'Upload lease renewal failed during streaming',
                ),
              );
            });
          return;
        }

        callback(null, buf);
      },
    });

    let guardStreamError: unknown = null;
    guardTransform.on('error', (err) => {
      guardStreamError = err;
    });

    params.stream.off('error', onEarlyStreamError);
    params.stream.on('error', (err) => {
      abortController.abort();
      guardTransform.destroy(err);
    });
    const inspectedStream = params.stream.pipe(guardTransform);

    let putResult: {
      provider: string;
      key: string;
      sizeBytes: number;
      checksumSha256: string;
      integrityStatus: 'VERIFIED' | 'UNVERIFIED';
    };

    let storagePutSucceeded = false;
    try {
      if (earlyStreamError) {
        throw new BadRequestException(
          earlyStreamError instanceof Error
            ? earlyStreamError.message
            : 'Upload stream failed before storage write',
        );
      }
      putResult = await this.storageService.putObject({
        key: attemptStorageKey,
        body: inspectedStream,
        contentType: session.expectedMimeType,
        contentLength: declaredContentLength,
        expectedSha256: session.expectedSha256 ?? undefined,
        overwrite: false,
      });
      if (guardStreamError) {
        throw guardStreamError instanceof Error
          ? guardStreamError
          : new Error('Upload stream failed during storage write');
      }
      storagePutSucceeded = true;

      if (
        declaredContentLength !== undefined &&
        putResult.sizeBytes !== declaredContentLength
      ) {
        throw new BadRequestException(
          `Streamed upload size (${putResult.sizeBytes} bytes) does not match declared Content-Length (${declaredContentLength} bytes)`,
        );
      }

      await this.prisma.documentUploadAttempt
        .updateMany({
          where: { leaseOwnerToken },
          data: {
            ioCompletedAt: new Date(),
            ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
          },
        })
        .catch(() => undefined);

      const inspectionBuffer = Buffer.concat(inspectionChunks);
      this.fileValidation.validateSignatureAndSize({
        inspectionBuffer,
        actualSizeBytes: putResult.sizeBytes,
        expectedMimeType: session.expectedMimeType,
        policy,
      });

      if (
        session.expectedMimeType === OOXML_DOCX ||
        session.expectedMimeType === OOXML_XLSX
      ) {
        const ooxmlKind =
          session.expectedMimeType === OOXML_DOCX ? 'docx' : 'xlsx';
        const releasePermit = await this.ooxmlSemaphore.acquire(
          abortController.signal,
        );
        try {
          const stored = await this.storageService.getObject(attemptStorageKey);
          const zipResult = await validateZipOoxmlStream(
            stored.stream,
            ooxmlKind,
            maxAllowedBytes,
          );
          if (!zipResult.valid) {
            throw new BadRequestException(
              zipResult.reason ?? 'Invalid OOXML archive structure',
            );
          }
        } finally {
          releasePermit();
        }
      }
    } catch (err) {
      const ioOutcome: StorageIoOutcome = storagePutSucceeded
        ? 'PROVIDER_CONFIRMED_SUCCESS'
        : classifyStorageIoOutcome(err);
      await this.compensateFailedAttempt({
        organizationId: params.organizationId,
        sessionId: session.id,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        leaseOwnerToken,
        attemptStorageKey,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        isChecksumMismatch: err instanceof StorageChecksumMismatchError,
        ioOutcome,
        reason: err instanceof Error ? err.message : 'Upload failed',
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

    const meta = (session.metadata as Record<string, unknown> | null) ?? {};
    const docNumber = `DOC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 8).toUpperCase()}`;

    try {
      const { created: document, createdVersion } =
        await this.quotaService.withOrganizationQuotaLock(
          params.organizationId,
          async (tx) => {
            const ownedSession = await tx.documentUploadSession.findFirst({
              where: {
                id: session.id,
                organizationId: params.organizationId,
                status: 'UPLOADING',
                leaseOwnerToken,
              },
            });
            if (!ownedSession) {
              throw new ConflictException(
                'Upload lease expired or was reclaimed before finalization',
              );
            }

            const created = await tx.document.create({
              data: {
                organizationId: params.organizationId,
                branchId: session.branchId,
                documentNumber: docNumber,
                title:
                  session.title ??
                  session.originalFileName ??
                  'Untitled Document',
                description:
                  typeof meta.description === 'string'
                    ? meta.description
                    : null,
                categoryCode,
                documentType:
                  typeof meta.documentType === 'string'
                    ? meta.documentType
                    : 'GENERAL',
                mimeType: session.expectedMimeType,
                originalFileName: session.originalFileName ?? 'document',
                storedFileName: path.basename(attemptStorageKey),
                storageProvider: putResult.provider,
                storageKey: attemptStorageKey,
                fileSizeBytes: BigInt(putResult.sizeBytes),
                checksumSha256: putResult.checksumSha256,
                scanStatus,
                scanResultMessage:
                  scannerProvider === 'disabled'
                    ? 'Malware scanner is not configured; file has not been scanned'
                    : 'Queued for malware scanning',
                integrityStatus: 'VERIFIED',
                integrityVerifiedAt: new Date(),
                uploadCompletedAt: new Date(),
                status: docStatus,
                visibility:
                  (meta.visibility as
                    | 'PRIVATE'
                    | 'BRANCH'
                    | 'ORGANIZATION'
                    | 'CLINICAL_RESTRICTED'
                    | 'PORTAL_SHARED') ?? 'ORGANIZATION',
                currentVersionNumber: 1,
                uploadedById: params.actorUserId,
                customerId: (meta.customerId as string) ?? null,
                patientId: (meta.patientId as string) ?? null,
                prescriptionId: (meta.prescriptionId as string) ?? null,
                encounterId: (meta.encounterId as string) ?? null,
                appointmentId: (meta.appointmentId as string) ?? null,
                spectacleOrderId: (meta.spectacleOrderId as string) ?? null,
                salesInvoiceId: (meta.salesInvoiceId as string) ?? null,
                supplierId: (meta.supplierId as string) ?? null,
                purchaseOrderId: (meta.purchaseOrderId as string) ?? null,
                grnId: (meta.grnId as string) ?? null,
                opticalCalculationId:
                  (meta.opticalCalculationId as string) ?? null,
                supportTicketId: (meta.supportTicketId as string) ?? null,
              },
            });

            const createdVersion = await tx.documentVersion.create({
              data: {
                documentId: created.id,
                versionNumber: 1,
                storageProvider: putResult.provider,
                storageKey: attemptStorageKey,
                originalFileName: created.originalFileName,
                mimeType: created.mimeType,
                fileSizeBytes: created.fileSizeBytes,
                checksumSha256: created.checksumSha256,
                scanStatus,
                scannerProvider: scannerProvider === 'clamav' ? 'clamav' : null,
                scanResultMessage:
                  scannerProvider === 'disabled'
                    ? 'Malware scanner is not configured; file has not been scanned'
                    : 'Queued for malware scanning',
                uploadedById: params.actorUserId,
                changeReason: 'Initial upload',
              },
            });

            const finalized = await tx.documentUploadSession.updateMany({
              where: {
                id: session.id,
                organizationId: params.organizationId,
                status: 'UPLOADING',
                leaseOwnerToken,
              },
              data: {
                status: 'COMPLETED',
                documentId: created.id,
                completedAt: new Date(),
                leaseOwnerToken: null,
                leaseExpiresAt: null,
                cleanupPending: false,
              },
            });

            if (finalized.count === 0) {
              throw new ConflictException(
                'Upload lease expired or session was modified concurrently',
              );
            }

            await tx.documentUploadAttempt.updateMany({
              where: { leaseOwnerToken },
              data: {
                status: 'SUCCEEDED',
                cleanupPending: false,
                cleanupState: 'CLEANED',
                ioCompletedAt: new Date(),
                ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
                completedAt: new Date(),
              },
            });

            await this.quotaService.commitStorageForSession(
              params.organizationId,
              session.id,
              BigInt(putResult.sizeBytes),
              tx,
            );

            const docWithRetention = this.retentionService
              ? await this.retentionService.assignRetentionInTx(
                  tx,
                  params.organizationId,
                  created.id,
                  {
                    operation: 'INITIAL_UPLOAD',
                    actorType: 'STAFF',
                    actorId: params.actorUserId,
                  },
                )
              : created;

            if (this.legalHoldService) {
              await this.legalHoldService.acquireDocumentScopeLocksInTx(
                tx,
                docWithRetention,
              );
              await this.legalHoldService.syncDocumentLegacyCacheForDocInTx(
                tx,
                docWithRetention,
                params.actorUserId,
              );
            }

            return { created: docWithRetention, createdVersion };
          },
        );

      if (scannerProvider === 'clamav' && this.malwareScanService) {
        await this.malwareScanService.enqueueVersionScan({
          organizationId: params.organizationId,
          documentId: document.id,
          versionId: createdVersion.id,
          versionNumber: 1,
          expectedChecksumSha256: createdVersion.checksumSha256,
          triggeredByUserId: params.actorUserId,
        });
      }

      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_INTEGRITY_VERIFIED',
        entityType: 'Document',
        entityId: document.id,
        metadata: { sha256: putResult.checksumSha256 },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_UPLOAD_COMPLETED',
        entityType: 'Document',
        entityId: document.id,
        metadata: {
          uploadSessionId: session.id,
          sizeBytes: putResult.sizeBytes,
          status: document.status,
          scanStatus: document.scanStatus,
        },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });

      return {
        documentId: document.id,
        documentNumber: document.documentNumber,
        uploadSessionId: session.id,
        status: document.status,
        scanStatus: document.scanStatus,
        integrityStatus: document.integrityStatus,
        fileSizeBytes: Number(document.fileSizeBytes),
        checksumSha256: document.checksumSha256,
        mimeType: document.mimeType,
        originalFileName: document.originalFileName,
      };
    } catch (err) {
      await this.compensateFailedAttempt({
        organizationId: params.organizationId,
        sessionId: session.id,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        leaseOwnerToken,
        attemptStorageKey,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        isChecksumMismatch: false,
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        reason: err instanceof Error ? err.message : 'Finalization failed',
      });
      throw err;
    }
  }

  private async compensateFailedAttempt(params: {
    organizationId: string;
    sessionId: string;
    branchId: string | null;
    actorUserId: string;
    leaseOwnerToken: string;
    attemptStorageKey: string;
    requestId?: string;
    ipAddress?: string;
    isChecksumMismatch: boolean;
    ioOutcome: StorageIoOutcome;
    reason: string;
  }): Promise<void> {
    const isDefinitiveIo = DEFINITIVE_STORAGE_IO_OUTCOMES.has(params.ioOutcome);

    // Only delete THIS attempt's isolated storageKey, never any newer attempt's key!
    let deleteFailed = false;
    try {
      await this.storageService.deleteObject(params.attemptStorageKey);
    } catch {
      deleteFailed = true;
    }

    const now = new Date();
    const attemptCleanupPending = !isDefinitiveIo || deleteFailed;
    const attemptCleanupState = !isDefinitiveIo
      ? 'UNCERTAIN_LATE_WRITE'
      : deleteFailed
        ? 'FAILED_RETRYABLE'
        : 'CLEANED';

    await this.prisma.documentUploadAttempt
      .updateMany({
        where: { leaseOwnerToken: params.leaseOwnerToken },
        data: {
          status: 'FAILED',
          ioOutcome: params.ioOutcome,
          ioCompletedAt: isDefinitiveIo ? now : null,
          cleanupPending: attemptCleanupPending,
          cleanupState: attemptCleanupState,
          cleanupCompletedAt: isDefinitiveIo && !deleteFailed ? now : null,
          cleanupRetryEligibleAt: attemptCleanupPending
            ? new Date(now.getTime() + 30_000)
            : null,
          lastCleanupResult: !isDefinitiveIo
            ? `AMBIGUOUS_IO_${params.ioOutcome}`
            : deleteFailed
              ? 'COMPENSATION_DELETE_FAILED'
              : 'COMPENSATED_CLEANED',
          completedAt: now,
        },
      })
      .catch(() => undefined);

    await this.quotaService
      .withOrganizationQuotaLock(params.organizationId, async (tx) => {
        const failClaim = await tx.documentUploadSession.updateMany({
          where: {
            id: params.sessionId,
            organizationId: params.organizationId,
            status: 'UPLOADING',
            leaseOwnerToken: params.leaseOwnerToken,
          },
          data: {
            status: 'FAILED',
            leaseOwnerToken: null,
            leaseExpiresAt: null,
            cleanupPending: attemptCleanupPending,
          },
        });

        // Do NOT release quota while the provider I/O outcome remains uncertain
        if (failClaim.count > 0 && isDefinitiveIo && !deleteFailed) {
          await this.quotaService.releaseReservationForSession(
            params.organizationId,
            params.sessionId,
            tx,
          );
        }
      })
      .catch(() => undefined);

    if (params.isChecksumMismatch) {
      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: params.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_INTEGRITY_FAILED',
        entityType: 'DocumentUploadSession',
        entityId: params.sessionId,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
    }

    await this.auditService.log({
      organizationId: params.organizationId,
      branchId: params.branchId,
      actorUserId: params.actorUserId,
      action: 'DOCUMENT_UPLOAD_FAILED',
      entityType: 'DocumentUploadSession',
      entityId: params.sessionId,
      metadata: {
        reason: params.isChecksumMismatch ? 'CHECKSUM_MISMATCH' : params.reason,
      },
      requestId: params.requestId,
      ipAddress: params.ipAddress,
    });
  }
}
