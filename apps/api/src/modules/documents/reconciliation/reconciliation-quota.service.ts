import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type {
  QuotaCountersSnapshot,
  QuotaDriftSummary,
} from './reconciliation.types';

@Injectable()
export class ReconciliationQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async compareOrganizationQuota(
    organizationId: string,
  ): Promise<QuotaDriftSummary> {
    const [
      usage,
      activeDocsCount,
      versionAgg,
      archivedVersionAgg,
      activeSessions,
    ] = await Promise.all([
      this.prisma.documentStorageUsage.findUnique({
        where: { organizationId },
      }),
      this.prisma.document.count({
        where: {
          organizationId,
          status: { notIn: ['DELETED', 'FAILED'] },
        },
      }),
      this.prisma.documentVersion.aggregate({
        where: {
          document: {
            organizationId,
            status: { notIn: ['DELETED', 'FAILED'] },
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
          status: { in: ['RESERVED', 'UPLOADING'] },
          quotaCommitted: false,
          quotaReleased: false,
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
      reservedBytes: Number(activeSessions._sum.reservedBytes ?? BigInt(0)),
      archivedBytes: Number(archivedVersionAgg._sum.fileSizeBytes ?? BigInt(0)),
      fileCount: activeDocsCount,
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
