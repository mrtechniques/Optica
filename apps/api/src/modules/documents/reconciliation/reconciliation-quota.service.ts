import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type {
  QuotaCountersSnapshot,
  QuotaDriftSummary,
} from './reconciliation.types';

/**
 * Quota Reconciliation Invariants (Phase 6.3.1):
 * 1. `usedBytes` represents committed, retained physical document/version storage
 *    (includes AVAILABLE, SCAN_NOT_CONFIGURED, PENDING_SCAN, QUARANTINED, ARCHIVED,
 *    DELETION_PENDING, and soft-DELETED/FAILED docs that still retain DocumentVersion rows).
 * 2. `archivedBytes` is strictly a subset of `usedBytes` (sum of retained versions for ARCHIVED docs).
 * 3. `reservedBytes` represents ALL outstanding, uncommitted, and unreleased upload reservations
 *    across RESERVED, UPLOADING, FAILED, CANCELLED, and EXPIRED sessions (`quotaCommitted=false`,
 *    `quotaReleased=false`, `reservedBytes > 0`).
 * 4. Every reservation is counted at most once.
 * 5. Committed uploads (`quotaCommitted=true`) are excluded from `reservedBytes`.
 * 6. Released reservations (`quotaReleased=true`) are excluded from `reservedBytes`.
 * 7. Historical retained versions remain included in `usedBytes` without double-counting Document rows.
 * 8. `fileCount` counts logical documents (not physical versions).
 * 9. Reconciliation detects drift only and never mutates quota counters in Phase 6.3.1.
 */
@Injectable()
export class ReconciliationQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async compareOrganizationQuota(
    organizationId: string,
  ): Promise<QuotaDriftSummary> {
    const [
      usage,
      logicalDocsCount,
      versionAgg,
      archivedVersionAgg,
      outstandingSessions,
    ] = await Promise.all([
      this.prisma.documentStorageUsage.findUnique({
        where: { organizationId },
      }),
      this.prisma.document.count({
        where: {
          organizationId,
          OR: [
            { status: { notIn: ['UPLOADING', 'FAILED', 'DELETED'] } },
            { status: 'DELETED', versions: { some: {} } },
            { status: 'FAILED', versions: { some: {} } },
          ],
        },
      }),
      this.prisma.documentVersion.aggregate({
        where: {
          document: {
            organizationId,
            status: { not: 'UPLOADING' },
          },
        },
        _sum: { fileSizeBytes: true },
      }),
      this.prisma.documentVersion.aggregate({
        where: {
          document: {
            organizationId,
            status: 'ARCHIVED',
          },
        },
        _sum: { fileSizeBytes: true },
      }),
      this.prisma.documentUploadSession.aggregate({
        where: {
          organizationId,
          quotaCommitted: false,
          quotaReleased: false,
          reservedBytes: { gt: BigInt(0) },
        },
        _sum: { reservedBytes: true },
      }),
    ]);

    const recorded: QuotaCountersSnapshot = {
      usedBytes: Number(usage?.usedBytes ?? BigInt(0)),
      reservedBytes: Number(usage?.reservedBytes ?? BigInt(0)),
      archivedBytes: Number(usage?.archivedBytes ?? BigInt(0)),
      fileCount: usage?.fileCount ?? 0,
    };

    const expected: QuotaCountersSnapshot = {
      usedBytes: Number(versionAgg._sum.fileSizeBytes ?? BigInt(0)),
      reservedBytes: Number(
        outstandingSessions._sum.reservedBytes ?? BigInt(0),
      ),
      archivedBytes: Number(archivedVersionAgg._sum.fileSizeBytes ?? BigInt(0)),
      fileCount: logicalDocsCount,
    };

    const drift: QuotaCountersSnapshot = {
      usedBytes: expected.usedBytes - recorded.usedBytes,
      reservedBytes: expected.reservedBytes - recorded.reservedBytes,
      archivedBytes: expected.archivedBytes - recorded.archivedBytes,
      fileCount: expected.fileCount - recorded.fileCount,
    };

    return {
      recorded,
      expected,
      drift,
      hasDrift:
        drift.usedBytes !== 0 ||
        drift.reservedBytes !== 0 ||
        drift.archivedBytes !== 0 ||
        drift.fileCount !== 0,
    };
  }
}
