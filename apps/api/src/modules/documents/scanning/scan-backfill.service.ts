import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentScanStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { PlatformRequestUser } from '../../platform/decorators/platform-security.decorators';
import { PlatformAuditService } from '../../platform/platform-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { MalwareScanService } from './malware-scan.service';

export interface ScanBackfillPreviewResult {
  organizationId: string;
  scannerProvider: 'disabled' | 'clamav';
  eligibleCount: number;
  failedCount: number;
  batchSize: number;
  nextCursor: string | null;
  hasMore: boolean;
  dryRun: true;
}

export interface ScanBackfillExecuteResult {
  organizationId: string;
  batchesProcessed: number;
  scannedCandidates: number;
  enqueuedCount: number;
  recoveredPendingCount: number;
  skippedCount: number;
  invalidCount: number;
  enqueueFailedCount: number;
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ScanBackfillStatusResult {
  organizationId: string;
  scannerProvider: 'disabled' | 'clamav';
  counts: {
    scanNotConfigured: number;
    pending: number;
    clean: number;
    infected: number;
    failed: number;
  };
  recentFailures: Array<{
    versionId: string;
    documentId: string;
    versionNumber: number;
    scanAttemptCount: number;
    lastScanError: string | null;
    scanJobId: string | null;
  }>;
}

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;

@Injectable()
export class ScanBackfillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageConfig: StorageConfigService,
    private readonly malwareScanService: MalwareScanService,
    private readonly platformAudit: PlatformAuditService,
  ) {}

  private async assertOrganizationExists(
    organizationId: string,
  ): Promise<void> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }
  }

  private buildEligibleStatuses(includeFailed?: boolean): DocumentScanStatus[] {
    return includeFailed
      ? ['SCAN_NOT_CONFIGURED', 'FAILED']
      : ['SCAN_NOT_CONFIGURED'];
  }

  async previewBackfill(params: {
    organizationId: string;
    includeFailed?: boolean;
    batchSize?: number;
    cursor?: string;
    actor: PlatformRequestUser;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ScanBackfillPreviewResult> {
    await this.assertOrganizationExists(params.organizationId);
    const batchSize = Math.min(500, Math.max(1, params.batchSize ?? 100));
    const statuses = this.buildEligibleStatuses(params.includeFailed);

    const [eligibleCount, failedCount, pageRows] = await Promise.all([
      this.prisma.documentVersion.count({
        where: {
          scanStatus: { in: statuses },
          document: {
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
      }),
      this.prisma.documentVersion.count({
        where: {
          scanStatus: 'FAILED',
          document: {
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
      }),
      this.prisma.documentVersion.findMany({
        where: {
          scanStatus: { in: statuses },
          document: {
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: batchSize + 1,
        ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      }),
    ]);

    const hasMore = pageRows.length > batchSize;
    const slice = hasMore ? pageRows.slice(0, batchSize) : pageRows;
    const nextCursor = hasMore ? slice[slice.length - 1].id : null;

    await this.platformAudit.record({
      actorAdminId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: 'DOCUMENT_SCAN_BACKFILL_PREVIEW',
      resourceType: 'Organization',
      resourceId: params.organizationId,
      organizationId: params.organizationId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      metadata: {
        eligibleCount,
        failedCount,
        batchSize,
        includeFailed: Boolean(params.includeFailed),
      },
    });

    return {
      organizationId: params.organizationId,
      scannerProvider: this.storageConfig.getScannerProvider(),
      eligibleCount,
      failedCount,
      batchSize,
      nextCursor,
      hasMore,
      dryRun: true,
    };
  }

  async executeBackfill(params: {
    organizationId: string;
    confirmBackfill: boolean;
    reason: string;
    batchSize?: number;
    maxBatches?: number;
    cursor?: string;
    includeFailed?: boolean;
    actor: PlatformRequestUser;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ScanBackfillExecuteResult> {
    await this.assertOrganizationExists(params.organizationId);

    if (params.confirmBackfill !== true) {
      throw new BadRequestException(
        'confirmBackfill must be true to execute historical malware scan backfill',
      );
    }

    const reason = params.reason?.trim() ?? '';
    if (reason.length < 3) {
      throw new BadRequestException(
        'A descriptive reason (at least 3 characters) is required for scan backfill',
      );
    }

    if (this.storageConfig.getScannerProvider() !== 'clamav') {
      throw new BadRequestException(
        'Malware scanner provider must be set to clamav before running scan backfill',
      );
    }

    const batchSize = Math.min(500, Math.max(1, params.batchSize ?? 100));
    const maxBatches = Math.min(50, Math.max(1, params.maxBatches ?? 1));
    const statuses = this.buildEligibleStatuses(params.includeFailed);

    let currentCursor = params.cursor;
    let batchesProcessed = 0;
    let scannedCandidates = 0;
    let enqueuedCount = 0;
    let recoveredPendingCount = 0;
    let skippedCount = 0;
    let invalidCount = 0;
    let enqueueFailedCount = 0;
    let hasMore = false;

    // Pass 0: Recover orphaned PENDING versions (e.g., process crashed between DB claim and Redis enqueue)
    let pendingCursor: string | undefined;
    for (let pass = 0; pass < maxBatches; pass += 1) {
      const pendingRows = await this.prisma.documentVersion.findMany({
        where: {
          scanStatus: 'PENDING',
          document: {
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
        select: {
          id: true,
          documentId: true,
          versionNumber: true,
          storageKey: true,
          checksumSha256: true,
          document: {
            select: {
              id: true,
              status: true,
              currentVersionNumber: true,
            },
          },
        },
        orderBy: { id: 'asc' },
        take: batchSize + 1,
        ...(pendingCursor ? { cursor: { id: pendingCursor }, skip: 1 } : {}),
      });

      if (pendingRows.length === 0) {
        break;
      }

      const pendingHasMore = pendingRows.length > batchSize;
      const pendingBatch = pendingHasMore
        ? pendingRows.slice(0, batchSize)
        : pendingRows;

      let queueUnavailable = false;
      for (const row of pendingBatch) {
        if (
          !row.storageKey?.trim() ||
          !SHA256_HEX_REGEX.test(row.checksumSha256)
        ) {
          invalidCount += 1;
          await this.prisma.documentVersion.updateMany({
            where: { id: row.id, scanStatus: 'PENDING' },
            data: {
              scanStatus: 'FAILED',
              lastScanError: 'Invalid version storageKey or SHA-256 metadata',
            },
          });
          continue;
        }

        const jobState = await this.malwareScanService.getScanJobState({
          organizationId: params.organizationId,
          versionId: row.id,
          expectedChecksumSha256: row.checksumSha256,
        });

        if (jobState === 'QUEUE_UNAVAILABLE') {
          queueUnavailable = true;
          break;
        }

        const isActiveOrQueued =
          jobState === 'active' ||
          jobState === 'waiting' ||
          jobState === 'delayed' ||
          jobState === 'prioritized' ||
          jobState === 'waiting-children';
        if (isActiveOrQueued) {
          continue;
        }

        if (jobState === 'failed' && !params.includeFailed) {
          continue;
        }

        const jobId = this.malwareScanService.buildDeterministicJobId({
          organizationId: params.organizationId,
          versionId: row.id,
          expectedChecksumSha256: row.checksumSha256,
        });
        await this.prisma.documentVersion.updateMany({
          where: { id: row.id, scanStatus: 'PENDING' },
          data: {
            scanJobId: jobId,
            scannerProvider: 'clamav',
            scanResultMessage: 'Recovered orphaned PENDING scan for enqueue',
          },
        });

        const enqueued = await this.malwareScanService.enqueueVersionScan(
          {
            organizationId: params.organizationId,
            documentId: row.documentId,
            versionId: row.id,
            versionNumber: row.versionNumber,
            expectedChecksumSha256: row.checksumSha256,
            triggeredByUserId: params.actor.id,
          },
          {
            allowRetryFailed: Boolean(params.includeFailed),
            forceRequeueCompleted: true,
          },
        );

        if (enqueued) {
          enqueuedCount += 1;
          recoveredPendingCount += 1;
          if (row.document.currentVersionNumber === row.versionNumber) {
            await this.prisma.document.updateMany({
              where: {
                id: row.documentId,
                organizationId: params.organizationId,
                currentVersionNumber: row.versionNumber,
                status: 'SCAN_NOT_CONFIGURED',
              },
              data: {
                status: 'PENDING_SCAN',
                scanStatus: 'PENDING',
                scanResultMessage:
                  'Recovered orphaned PENDING scan for enqueue',
              },
            });
          }
        } else {
          enqueueFailedCount += 1;
          await this.prisma.documentVersion.updateMany({
            where: { id: row.id, scanStatus: 'PENDING' },
            data: {
              scanStatus: 'FAILED',
              lastScanError:
                'Queue unavailable during orphaned PENDING recovery',
            },
          });
          if (row.document.currentVersionNumber === row.versionNumber) {
            await this.prisma.document.updateMany({
              where: {
                id: row.documentId,
                organizationId: params.organizationId,
                currentVersionNumber: row.versionNumber,
                status: 'PENDING_SCAN',
              },
              data: {
                scanStatus: 'FAILED',
                scanResultMessage:
                  'Queue unavailable during orphaned PENDING recovery',
              },
            });
          }
        }
      }

      if (queueUnavailable || !pendingHasMore) {
        break;
      }
      pendingCursor = pendingBatch[pendingBatch.length - 1].id;
    }

    while (batchesProcessed < maxBatches) {
      const rows = await this.prisma.documentVersion.findMany({
        where: {
          scanStatus: { in: statuses },
          document: {
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
        select: {
          id: true,
          documentId: true,
          versionNumber: true,
          storageKey: true,
          checksumSha256: true,
          scanStatus: true,
          document: {
            select: {
              id: true,
              status: true,
              currentVersionNumber: true,
            },
          },
        },
        orderBy: { id: 'asc' },
        take: batchSize + 1,
        ...(currentCursor ? { cursor: { id: currentCursor }, skip: 1 } : {}),
      });

      if (rows.length === 0) {
        hasMore = false;
        currentCursor = undefined;
        break;
      }

      hasMore = rows.length > batchSize;
      const batch = hasMore ? rows.slice(0, batchSize) : rows;
      batchesProcessed += 1;

      let queueBecameUnavailable = false;
      for (let i = 0; i < batch.length; i += 1) {
        const row = batch[i];
        scannedCandidates += 1;

        if (
          !row.storageKey?.trim() ||
          !SHA256_HEX_REGEX.test(row.checksumSha256)
        ) {
          invalidCount += 1;
          await this.prisma.documentVersion.updateMany({
            where: { id: row.id, scanStatus: { in: statuses } },
            data: {
              scanStatus: 'FAILED',
              lastScanError: 'Invalid version storageKey or SHA-256 metadata',
            },
          });
          continue;
        }

        if (
          row.document.status === 'DELETED' ||
          row.document.status === 'DELETION_PENDING'
        ) {
          skippedCount += 1;
          continue;
        }

        const jobId = this.malwareScanService.buildDeterministicJobId({
          organizationId: params.organizationId,
          versionId: row.id,
          expectedChecksumSha256: row.checksumSha256,
        });

        const claimed = await this.prisma.documentVersion.updateMany({
          where: {
            id: row.id,
            scanStatus: { in: statuses },
          },
          data: {
            scanStatus: 'PENDING',
            scannerProvider: 'clamav',
            scanResultMessage: 'Queued for historical malware scan backfill',
            scanJobId: jobId,
          },
        });

        if (claimed.count === 0) {
          skippedCount += 1;
          continue;
        }

        if (row.document.currentVersionNumber === row.versionNumber) {
          await this.prisma.document.updateMany({
            where: {
              id: row.documentId,
              organizationId: params.organizationId,
              currentVersionNumber: row.versionNumber,
              status: 'SCAN_NOT_CONFIGURED',
            },
            data: {
              status: 'PENDING_SCAN',
              scanStatus: 'PENDING',
              scanResultMessage: 'Queued for historical malware scan backfill',
            },
          });
        }

        const enqueued = await this.malwareScanService.enqueueVersionScan(
          {
            organizationId: params.organizationId,
            documentId: row.documentId,
            versionId: row.id,
            versionNumber: row.versionNumber,
            expectedChecksumSha256: row.checksumSha256,
            triggeredByUserId: params.actor.id,
          },
          {
            allowRetryFailed: Boolean(params.includeFailed),
            forceRequeueCompleted: true,
          },
        );

        if (enqueued) {
          enqueuedCount += 1;
        } else {
          enqueueFailedCount += 1;
          await this.prisma.documentVersion.updateMany({
            where: { id: row.id, scanStatus: 'PENDING' },
            data: {
              scanStatus: 'FAILED',
              lastScanError: 'Queue unavailable during scan backfill enqueue',
            },
          });
          if (row.document.currentVersionNumber === row.versionNumber) {
            await this.prisma.document.updateMany({
              where: {
                id: row.documentId,
                organizationId: params.organizationId,
                currentVersionNumber: row.versionNumber,
                status: 'PENDING_SCAN',
              },
              data: {
                scanStatus: 'FAILED',
                scanResultMessage:
                  'Queue unavailable during scan backfill enqueue',
              },
            });
          }

          const stateAfterFail = await this.malwareScanService.getScanJobState({
            organizationId: params.organizationId,
            versionId: row.id,
            expectedChecksumSha256: row.checksumSha256,
          });
          if (stateAfterFail === 'QUEUE_UNAVAILABLE') {
            queueBecameUnavailable = true;
            currentCursor = row.id;
            if (i < batch.length - 1) {
              hasMore = true;
            }
            break;
          }
        }
      }

      if (queueBecameUnavailable) {
        break;
      }

      currentCursor = batch[batch.length - 1].id;
      if (!hasMore) {
        currentCursor = undefined;
        break;
      }
    }

    await this.platformAudit.record({
      actorAdminId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: 'DOCUMENT_SCAN_BACKFILL_EXECUTED',
      resourceType: 'Organization',
      resourceId: params.organizationId,
      organizationId: params.organizationId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      metadata: {
        reason,
        batchesProcessed,
        scannedCandidates,
        enqueuedCount,
        recoveredPendingCount,
        skippedCount,
        invalidCount,
        enqueueFailedCount,
        nextCursor: currentCursor ?? null,
        hasMore,
      },
    });

    return {
      organizationId: params.organizationId,
      batchesProcessed,
      scannedCandidates,
      enqueuedCount,
      recoveredPendingCount,
      skippedCount,
      invalidCount,
      enqueueFailedCount,
      nextCursor: currentCursor ?? null,
      hasMore,
    };
  }

  async getBackfillStatus(
    organizationId: string,
  ): Promise<ScanBackfillStatusResult> {
    await this.assertOrganizationExists(organizationId);

    const [grouped, recentFailures] = await Promise.all([
      this.prisma.documentVersion.groupBy({
        by: ['scanStatus'],
        where: {
          document: {
            organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
        _count: { _all: true },
      }),
      this.prisma.documentVersion.findMany({
        where: {
          scanStatus: 'FAILED',
          document: {
            organizationId,
            status: { notIn: ['DELETED', 'DELETION_PENDING'] },
          },
        },
        select: {
          id: true,
          documentId: true,
          versionNumber: true,
          scanAttemptCount: true,
          lastScanError: true,
          scanJobId: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const countMap = new Map<DocumentScanStatus, number>();
    for (const row of grouped) {
      countMap.set(row.scanStatus, row._count._all);
    }

    return {
      organizationId,
      scannerProvider: this.storageConfig.getScannerProvider(),
      counts: {
        scanNotConfigured: countMap.get('SCAN_NOT_CONFIGURED') ?? 0,
        pending: countMap.get('PENDING') ?? 0,
        clean: countMap.get('CLEAN') ?? 0,
        infected: countMap.get('INFECTED') ?? 0,
        failed: countMap.get('FAILED') ?? 0,
      },
      recentFailures: recentFailures.map((f) => ({
        versionId: f.id,
        documentId: f.documentId,
        versionNumber: f.versionNumber,
        scanAttemptCount: f.scanAttemptCount,
        lastScanError: f.lastScanError,
        scanJobId: f.scanJobId,
      })),
    };
  }
}
