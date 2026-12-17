import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type {
  QuotaCountersSnapshot,
  QuotaDriftSummary,
} from './reconciliation.types';

export interface QuotaCountersBigInt {
  usedBytes: bigint;
  reservedBytes: bigint;
  archivedBytes: bigint;
  fileCount: number;
}

export interface QuotaDriftBigIntResult {
  recorded: QuotaCountersBigInt;
  expected: QuotaCountersBigInt;
  drift: QuotaCountersBigInt;
  hasDrift: boolean;
  calculatedAt: string;
}

/**
 * Quota Reconciliation Invariants (Phase 6.3.1 / 6.4.1):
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
 * 9. Calculation uses BigInt precision and never mutates quota counters.
 */
@Injectable()
export class ReconciliationQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async compareOrganizationQuotaBigInt(
    organizationId: string,
    externalTx?: Prisma.TransactionClient,
  ): Promise<QuotaDriftBigIntResult> {
    const client = externalTx ?? this.prisma;
    const [
      usage,
      logicalDocsCount,
      versionAgg,
      archivedVersionAgg,
      outstandingSessions,
      outstandingVersionReservations,
    ] = await Promise.all([
      client.documentStorageUsage.findUnique({
        where: { organizationId },
      }),
      client.document.count({
        where: {
          organizationId,
          OR: [
            { status: { notIn: ['UPLOADING', 'FAILED', 'DELETED', 'PURGED'] } },
            {
              status: 'DELETED',
              versions: { some: { purgedAt: null } },
            },
            {
              status: 'FAILED',
              versions: { some: { purgedAt: null } },
            },
          ],
        },
      }),
      client.documentVersion.aggregate({
        where: {
          purgedAt: null,
          document: {
            organizationId,
            status: { notIn: ['UPLOADING', 'PURGED'] },
          },
        },
        _sum: { fileSizeBytes: true },
      }),
      client.documentVersion.aggregate({
        where: {
          document: {
            organizationId,
            status: 'ARCHIVED',
          },
        },
        _sum: { fileSizeBytes: true },
      }),
      client.documentUploadSession.aggregate({
        where: {
          organizationId,
          quotaCommitted: false,
          quotaReleased: false,
          reservedBytes: { gt: BigInt(0) },
        },
        _sum: { reservedBytes: true },
      }),
      client.documentStorageReservation.aggregate({
        where: {
          organizationId,
          quotaCommitted: false,
          quotaReleased: false,
          reservedBytes: { gt: BigInt(0) },
        },
        _sum: { reservedBytes: true },
      }),
    ]);

    const recorded: QuotaCountersBigInt = {
      usedBytes: BigInt(usage?.usedBytes ?? 0),
      reservedBytes: BigInt(usage?.reservedBytes ?? 0),
      archivedBytes: BigInt(usage?.archivedBytes ?? 0),
      fileCount: usage?.fileCount ?? 0,
    };

    const expected: QuotaCountersBigInt = {
      usedBytes: BigInt(versionAgg._sum.fileSizeBytes ?? 0),
      reservedBytes:
        BigInt(outstandingSessions._sum.reservedBytes ?? 0) +
        BigInt(outstandingVersionReservations._sum.reservedBytes ?? 0),
      archivedBytes: BigInt(archivedVersionAgg._sum.fileSizeBytes ?? 0),
      fileCount: logicalDocsCount,
    };

    const drift: QuotaCountersBigInt = {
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
        drift.usedBytes !== BigInt(0) ||
        drift.reservedBytes !== BigInt(0) ||
        drift.archivedBytes !== BigInt(0) ||
        drift.fileCount !== 0,
      calculatedAt: new Date().toISOString(),
    };
  }

  async compareOrganizationQuota(
    organizationId: string,
    externalTx?: Prisma.TransactionClient,
  ): Promise<QuotaDriftSummary> {
    const res = await this.compareOrganizationQuotaBigInt(
      organizationId,
      externalTx,
    );

    const toSnapshot = (b: QuotaCountersBigInt): QuotaCountersSnapshot => ({
      usedBytes: Number(b.usedBytes),
      reservedBytes: Number(b.reservedBytes),
      archivedBytes: Number(b.archivedBytes),
      fileCount: b.fileCount,
    });

    return {
      recorded: toSnapshot(res.recorded),
      expected: toSnapshot(res.expected),
      drift: toSnapshot(res.drift),
      hasDrift: res.hasDrift,
    };
  }
}
