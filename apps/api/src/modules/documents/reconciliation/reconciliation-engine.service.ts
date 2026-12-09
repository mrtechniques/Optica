import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, StorageReconciliationStatus } from '@prisma/client';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { StorageKeyService } from '../storage/storage-key.service';
import { DocumentStorageService } from '../storage/storage.service';
import { ReconciliationQuotaService } from './reconciliation-quota.service';
import {
  IssueCreateInput,
  ReconciliationReportService,
} from './reconciliation-report.service';
import {
  hashStorageKeyForIssue,
  ReconciliationRunOptions,
} from './reconciliation.types';

const DEFAULT_ORPHAN_GRACE_HOURS = 24;

@Injectable()
export class ReconciliationEngineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storageService: DocumentStorageService,
    private readonly keyService: StorageKeyService,
    private readonly quotaService: ReconciliationQuotaService,
    private readonly reportService: ReconciliationReportService,
    private readonly auditService: AuditService,
  ) {}

  isEnabled(): boolean {
    return (
      this.configService.get<boolean>(
        'DOCUMENT_STORAGE_RECONCILIATION_ENABLED',
      ) === true
    );
  }

  isSchedulerEnabled(): boolean {
    return (
      this.configService.get<boolean>(
        'DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED',
      ) === true
    );
  }

  getDefaultBatchSize(): number {
    return (
      this.configService.get<number>(
        'DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE',
      ) ?? 200
    );
  }

  getDefaultGraceHours(): number {
    return (
      this.configService.get<number>('DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS') ??
      DEFAULT_ORPHAN_GRACE_HOURS
    );
  }

  getIntervalMinutes(): number {
    return (
      this.configService.get<number>(
        'DOCUMENT_STORAGE_RECONCILIATION_INTERVAL_MINUTES',
      ) ?? 1440
    );
  }

  private async isKeyProtectedAtPointInTime(
    organizationId: string,
    storageKey: string,
    graceCutoff: Date,
  ): Promise<boolean> {
    const now = new Date();
    const [docCount, versionCount, sessionCount, attemptCount] =
      await Promise.all([
        this.prisma.document.count({ where: { organizationId, storageKey } }),
        this.prisma.documentVersion.count({
          where: { storageKey, document: { organizationId } },
        }),
        this.prisma.documentUploadSession.count({
          where: {
            organizationId,
            storageKey,
            OR: [
              { status: { in: ['RESERVED', 'UPLOADING', 'COMPLETED'] } },
              { cleanupPending: true },
              { cleanupClaimExpiresAt: { gt: now } },
              { createdAt: { gt: graceCutoff } },
            ],
          },
        }),
        this.prisma.documentUploadAttempt.count({
          where: {
            organizationId,
            storageKey,
            OR: [
              { status: { in: ['ACTIVE', 'SUCCEEDED'] } },
              { cleanupPending: true },
              { cleanupClaimExpiresAt: { gt: now } },
              { startedAt: { gt: graceCutoff } },
            ],
          },
        }),
      ]);
    return docCount + versionCount + sessionCount + attemptCount > 0;
  }

  async runOrganizationReconciliation(options: ReconciliationRunOptions) {
    const startedAt = new Date();
    const provider = this.storageService.getProviderName();
    // Phase 6.3 strictly enforces non-destructive dry-run
    const dryRun = true;
    const batchSize = Math.min(
      1000,
      Math.max(10, options.batchSize ?? this.getDefaultBatchSize()),
    );
    const graceHours = Math.max(
      1,
      options.orphanGraceHours ?? this.getDefaultGraceHours(),
    );
    const graceCutoff = new Date(
      startedAt.getTime() - graceHours * 3600 * 1000,
    );

    const report = await this.reportService.createReport({
      organizationId: options.organizationId,
      provider,
      dryRun,
      initiatedBy: options.initiatedBy,
    });

    await this.auditService.log({
      organizationId: options.organizationId,
      actorUserId: options.initiatedBy ?? null,
      action: 'DOCUMENT_RECONCILIATION_STARTED',
      entityType: 'StorageReconciliationReport',
      entityId: report.id,
      metadata: {
        provider,
        dryRun,
        orphanGraceHours: graceHours,
        jobId: options.jobId ?? null,
      },
    });

    let scannedObjectCount = 0;
    let scannedDocumentCount = 0;
    let scannedVersionCount = 0;
    let orphanedObjectCount = 0;
    let missingObjectCount = 0;
    let checksumMismatchCount = 0;
    let duplicateReferenceCount = 0;
    let metadataMismatchCount = 0;
    let unverifiedCount = 0;
    let errorCount = 0;
    let status: StorageReconciliationStatus = 'COMPLETED';
    let errorClassification: string | null = null;

    const issuesBuffer: IssueCreateInput[] = [];
    const flushIssues = async () => {
      if (issuesBuffer.length >= 100) {
        const batch = issuesBuffer.splice(0, issuesBuffer.length);
        await this.reportService.addIssuesBatch(batch);
      }
    };

    const pushIssue = async (issue: Omit<IssueCreateInput, 'reportId'>) => {
      issuesBuffer.push({ ...issue, reportId: report.id });
      await flushIssues();
    };

    const seenDbKeys = new Set<string>();
    const docKeyCounts = new Map<string, number>();
    const versionKeyCounts = new Map<string, number>();

    try {
      // 1. Cursor-paginated Document pass
      let docCursor: string | undefined;
      while (true) {
        if (
          options.signal?.aborted ||
          (await this.reportService.isReportCancelled(report.id))
        ) {
          status = 'CANCELLED';
          break;
        }

        const docs = await this.prisma.document.findMany({
          where: {
            organizationId: options.organizationId,
            status: { notIn: ['DELETED', 'FAILED', 'UPLOADING'] },
          },
          orderBy: { id: 'asc' },
          take: batchSize,
          ...(docCursor ? { cursor: { id: docCursor }, skip: 1 } : {}),
          select: {
            id: true,
            storageKey: true,
            fileSizeBytes: true,
            checksumSha256: true,
            status: true,
          },
        });

        if (docs.length === 0) break;
        docCursor = docs[docs.length - 1].id;
        scannedDocumentCount += docs.length;

        for (const doc of docs) {
          seenDbKeys.add(doc.storageKey);
          docKeyCounts.set(
            doc.storageKey,
            (docKeyCounts.get(doc.storageKey) ?? 0) + 1,
          );
          if ((docKeyCounts.get(doc.storageKey) ?? 0) > 1) {
            duplicateReferenceCount += 1;
            await pushIssue({
              organizationId: options.organizationId,
              category: 'DUPLICATE_REFERENCE',
              severity: 'HIGH',
              documentId: doc.id,
              objectKeyHash: hashStorageKeyForIssue(doc.storageKey),
              details: { reason: 'MULTIPLE_DOCUMENTS_SHARE_STORAGE_KEY' },
            });
          }

          if (!doc.storageKey.startsWith(`${options.organizationId}/`)) {
            metadataMismatchCount += 1;
            await pushIssue({
              organizationId: options.organizationId,
              category: 'METADATA_MISMATCH',
              severity: 'CRITICAL',
              documentId: doc.id,
              objectKeyHash: hashStorageKeyForIssue(doc.storageKey),
              details: { reason: 'INVALID_STORAGE_KEY_OWNERSHIP' },
            });
          }
        }
      }

      // 2. Cursor-paginated DocumentVersion pass
      if (status === 'COMPLETED') {
        let verCursor: string | undefined;
        while (true) {
          if (
            options.signal?.aborted ||
            (await this.reportService.isReportCancelled(report.id))
          ) {
            status = 'CANCELLED';
            break;
          }

          const versions = await this.prisma.documentVersion.findMany({
            where: {
              document: {
                organizationId: options.organizationId,
                status: { notIn: ['DELETED', 'FAILED', 'UPLOADING'] },
              },
            },
            orderBy: { id: 'asc' },
            take: batchSize,
            ...(verCursor ? { cursor: { id: verCursor }, skip: 1 } : {}),
            select: {
              id: true,
              documentId: true,
              versionNumber: true,
              storageKey: true,
              fileSizeBytes: true,
              checksumSha256: true,
            },
          });

          if (versions.length === 0) break;
          verCursor = versions[versions.length - 1].id;
          scannedVersionCount += versions.length;

          for (const ver of versions) {
            seenDbKeys.add(ver.storageKey);
            versionKeyCounts.set(
              ver.storageKey,
              (versionKeyCounts.get(ver.storageKey) ?? 0) + 1,
            );

            if ((versionKeyCounts.get(ver.storageKey) ?? 0) > 1) {
              duplicateReferenceCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'DUPLICATE_REFERENCE',
                severity: 'HIGH',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                details: { reason: 'MULTIPLE_VERSIONS_SHARE_STORAGE_KEY' },
              });
            }

            // Check cross-org duplicate key reference & attempt key conflict
            const [otherOrgCount, nonSucceededAttemptCount] = await Promise.all(
              [
                this.prisma.document.count({
                  where: {
                    storageKey: ver.storageKey,
                    organizationId: { not: options.organizationId },
                  },
                }),
                this.prisma.documentUploadAttempt.count({
                  where: {
                    organizationId: options.organizationId,
                    storageKey: ver.storageKey,
                    status: { not: 'SUCCEEDED' },
                  },
                }),
              ],
            );

            if (otherOrgCount > 0) {
              duplicateReferenceCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'DUPLICATE_REFERENCE',
                severity: 'CRITICAL',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                details: { reason: 'CROSS_ORGANIZATION_KEY_CONFLICT' },
              });
            }

            if (nonSucceededAttemptCount > 0) {
              duplicateReferenceCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'DUPLICATE_REFERENCE',
                severity: 'HIGH',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                details: {
                  reason: 'ATTEMPT_KEY_SHARED_WITH_COMMITTED_VERSION',
                },
              });
            }

            // Physical existence & size check
            let head;
            try {
              this.keyService.assertKeyBelongsToOrganization(
                options.organizationId,
                ver.storageKey,
              );
              head = await this.storageService.headObject(ver.storageKey);
            } catch {
              metadataMismatchCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'METADATA_MISMATCH',
                severity: 'CRITICAL',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                details: { reason: 'INVALID_KEY_OR_HEAD_FAILED' },
              });
              continue;
            }

            if (!head.exists) {
              missingObjectCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'MISSING_OBJECT',
                severity: 'CRITICAL',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                expectedSizeBytes: ver.fileSizeBytes,
                expectedChecksum: ver.checksumSha256,
                remediationEligible: false,
                details: { provider },
              });
              continue;
            }

            if (
              head.sizeBytes !== undefined &&
              head.sizeBytes !== Number(ver.fileSizeBytes)
            ) {
              metadataMismatchCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'METADATA_MISMATCH',
                severity: 'HIGH',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                expectedSizeBytes: ver.fileSizeBytes,
                actualSizeBytes: BigInt(head.sizeBytes),
                details: { reason: 'OBJECT_SIZE_MISMATCH' },
              });
            }

            if (
              !ver.checksumSha256 ||
              ver.checksumSha256.trim().length !== 64
            ) {
              metadataMismatchCount += 1;
              await pushIssue({
                organizationId: options.organizationId,
                category: 'METADATA_MISMATCH',
                severity: 'WARNING',
                documentId: ver.documentId,
                versionNumber: ver.versionNumber,
                objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                details: { reason: 'MISSING_EXPECTED_SHA256' },
              });
            } else {
              const sampleRate = options.checksumSampleRate ?? 0;
              const shouldVerify =
                options.fullChecksumVerification === true ||
                (sampleRate > 0 && Math.random() < sampleRate);
              if (shouldVerify) {
                try {
                  const verify = await this.storageService.verifyChecksum(
                    ver.storageKey,
                    ver.checksumSha256,
                  );
                  if (verify.status === 'MISMATCH') {
                    checksumMismatchCount += 1;
                    await pushIssue({
                      organizationId: options.organizationId,
                      category: 'CHECKSUM_MISMATCH',
                      severity: 'CRITICAL',
                      documentId: ver.documentId,
                      versionNumber: ver.versionNumber,
                      objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                      expectedChecksum: ver.checksumSha256,
                      actualChecksum: verify.actualSha256 ?? null,
                    });
                  } else if (verify.status === 'UNVERIFIED') {
                    unverifiedCount += 1;
                    await pushIssue({
                      organizationId: options.organizationId,
                      category: 'UNVERIFIED_OBJECT',
                      severity: 'INFO',
                      documentId: ver.documentId,
                      versionNumber: ver.versionNumber,
                      objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                    });
                  }
                } catch {
                  unverifiedCount += 1;
                  await pushIssue({
                    organizationId: options.organizationId,
                    category: 'UNVERIFIED_OBJECT',
                    severity: 'WARNING',
                    documentId: ver.documentId,
                    versionNumber: ver.versionNumber,
                    objectKeyHash: hashStorageKeyForIssue(ver.storageKey),
                    details: { reason: 'PROVIDER_CHECKSUM_UNAVAILABLE' },
                  });
                }
              }
            }
          }
        }
      }

      // 3. Paginated Physical Storage Listing Pass
      if (status === 'COMPLETED') {
        let storageCursor: string | undefined;
        let listingIncomplete = false;

        try {
          do {
            if (
              options.signal?.aborted ||
              (await this.reportService.isReportCancelled(report.id))
            ) {
              status = 'CANCELLED';
              break;
            }

            const page = await this.storageService.listObjectsPage(
              `${options.organizationId}/`,
              { cursor: storageCursor, limit: batchSize },
            );
            scannedObjectCount += page.items.length;

            for (const obj of page.items) {
              try {
                this.keyService.assertKeyBelongsToOrganization(
                  options.organizationId,
                  obj.key,
                );
              } catch {
                metadataMismatchCount += 1;
                await pushIssue({
                  organizationId: options.organizationId,
                  category: 'METADATA_MISMATCH',
                  severity: 'CRITICAL',
                  objectKeyHash: hashStorageKeyForIssue(obj.key),
                  details: { reason: 'LISTED_KEY_OWNERSHIP_INVALID' },
                });
                continue;
              }

              if (seenDbKeys.has(obj.key)) {
                continue;
              }

              if (obj.lastModified && obj.lastModified > graceCutoff) {
                continue;
              }

              const isProtected = await this.prisma.$transaction(
                async () =>
                  this.isKeyProtectedAtPointInTime(
                    options.organizationId,
                    obj.key,
                    graceCutoff,
                  ),
                {
                  isolationLevel:
                    Prisma.TransactionIsolationLevel.RepeatableRead,
                },
              );

              if (!isProtected) {
                orphanedObjectCount += 1;
                await pushIssue({
                  organizationId: options.organizationId,
                  category: 'ORPHANED_OBJECT',
                  severity: 'WARNING',
                  objectKeyHash: hashStorageKeyForIssue(obj.key),
                  actualSizeBytes:
                    obj.sizeBytes !== undefined ? BigInt(obj.sizeBytes) : null,
                  remediationEligible: true,
                  details: {
                    graceHours,
                    advisoryOnly: true,
                  },
                });
              }
            }

            storageCursor = page.isTruncated ? page.nextCursor : undefined;
          } while (storageCursor);
        } catch (err) {
          listingIncomplete = true;
          errorCount += 1;
          errorClassification =
            err instanceof Error ? err.message.slice(0, 120) : 'LISTING_FAILED';
          status = scannedObjectCount > 0 ? 'PARTIAL' : 'FAILED';
        }

        if (listingIncomplete && status === 'COMPLETED') {
          status = 'PARTIAL';
        }
      }
    } catch (err) {
      errorCount += 1;
      errorClassification =
        err instanceof Error
          ? err.message.slice(0, 120)
          : 'RECONCILIATION_ERROR';
      status =
        scannedDocumentCount > 0 || scannedObjectCount > 0
          ? 'PARTIAL'
          : 'FAILED';
    }

    if (issuesBuffer.length > 0) {
      await this.reportService.addIssuesBatch(issuesBuffer.splice(0));
    }

    const quotaSummary = await this.quotaService
      .compareOrganizationQuota(options.organizationId)
      .catch(() => null);

    const finalized = await this.reportService.finalizeReport({
      reportId: report.id,
      status,
      startedAt,
      scannedObjectCount,
      scannedDocumentCount,
      scannedVersionCount,
      orphanedObjectCount,
      missingObjectCount,
      checksumMismatchCount,
      duplicateReferenceCount,
      metadataMismatchCount,
      unverifiedCount,
      errorCount,
      summary: {
        dryRun: true,
        orphanGraceHours: graceHours,
        incompleteInventory: status !== 'COMPLETED',
        errorClassification,
        quotaSummary,
      },
    });

    await this.auditService.log({
      organizationId: options.organizationId,
      actorUserId: options.initiatedBy ?? null,
      action:
        status === 'FAILED'
          ? 'DOCUMENT_RECONCILIATION_FAILED'
          : status === 'CANCELLED'
            ? 'DOCUMENT_RECONCILIATION_CANCELLED'
            : 'DOCUMENT_RECONCILIATION_COMPLETED',
      entityType: 'StorageReconciliationReport',
      entityId: report.id,
      metadata: {
        status,
        scannedObjectCount,
        orphanedObjectCount,
        missingObjectCount,
        checksumMismatchCount,
        duplicateReferenceCount,
        metadataMismatchCount,
        unverifiedCount,
        errorCount,
      },
    });

    return finalized;
  }
}
