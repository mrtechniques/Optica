import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { DocumentStorageService } from '../storage/storage.service';
import { StorageQuotaService } from './storage-quota.service';

@Injectable()
export class UploadCleanupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: DocumentStorageService,
    private readonly quotaService: StorageQuotaService,
    private readonly auditService: AuditService,
  ) {}

  async cleanupExpiredSessions(params?: {
    organizationId?: string;
    dryRun?: boolean;
  }): Promise<{
    eligibleCount: number;
    cleanedCount: number;
    releasedBytes: number;
  }> {
    const now = new Date();
    const sessions = await this.prisma.documentUploadSession.findMany({
      where: {
        ...(params?.organizationId
          ? { organizationId: params.organizationId }
          : {}),
        documentId: null,
        status: { in: ['RESERVED', 'UPLOADING'] },
        expiresAt: { lte: now },
      },
      take: 200,
    });

    if (params?.dryRun) {
      const total = sessions.reduce(
        (acc, s) => acc + Number(s.reservedBytes),
        0,
      );
      return {
        eligibleCount: sessions.length,
        cleanedCount: 0,
        releasedBytes: total,
      };
    }

    let cleanedCount = 0;
    let releasedBytes = 0;

    for (const session of sessions) {
      const claimed = await this.prisma.documentUploadSession.updateMany({
        where: {
          id: session.id,
          status: { in: ['RESERVED', 'UPLOADING'] },
          documentId: null,
        },
        data: { status: 'EXPIRED' },
      });

      if (claimed.count === 0) continue;

      await this.storageService
        .deleteObject(session.storageKey)
        .catch(() => undefined);
      await this.quotaService.releaseReservation(
        session.organizationId,
        session.reservedBytes,
      );

      await this.auditService.log({
        organizationId: session.organizationId,
        branchId: session.branchId,
        actorUserId: session.createdById,
        action: 'DOCUMENT_UPLOAD_EXPIRED',
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        metadata: { releasedBytes: Number(session.reservedBytes) },
      });

      cleanedCount += 1;
      releasedBytes += Number(session.reservedBytes);
    }

    return {
      eligibleCount: sessions.length,
      cleanedCount,
      releasedBytes,
    };
  }
}
