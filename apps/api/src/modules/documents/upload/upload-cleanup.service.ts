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

  private async isStorageKeyReferenced(storageKey: string): Promise<boolean> {
    const [docCount, versionCount] = await Promise.all([
      this.prisma.document.count({ where: { storageKey } }),
      this.prisma.documentVersion.count({ where: { storageKey } }),
    ]);
    return docCount > 0 || versionCount > 0;
  }

  async cleanupExpiredSessions(params?: {
    organizationId?: string;
    dryRun?: boolean;
  }): Promise<{
    eligibleCount: number;
    cleanedCount: number;
    pendingRetryCount: number;
    releasedBytes: number;
  }> {
    const now = new Date();
    const orgFilter = params?.organizationId
      ? { organizationId: params.organizationId }
      : {};

    // 1. Expired RESERVED sessions
    // 2. Stale UPLOADING sessions whose active lease has expired (never touch active leases!)
    // 3. FAILED/CANCELLED/EXPIRED sessions with cleanupPending = true and documentId = null
    const sessions = await this.prisma.documentUploadSession.findMany({
      where: {
        ...orgFilter,
        documentId: null,
        OR: [
          { status: 'RESERVED', expiresAt: { lte: now } },
          { status: 'UPLOADING', leaseExpiresAt: { lte: now } },
          {
            status: { in: ['FAILED', 'CANCELLED', 'EXPIRED'] },
            cleanupPending: true,
          },
        ],
      },
      take: 200,
    });

    if (params?.dryRun) {
      const total = sessions
        .filter((s) => s.status === 'RESERVED' || s.status === 'UPLOADING')
        .reduce((acc, s) => acc + Number(s.reservedBytes), 0);
      return {
        eligibleCount: sessions.length,
        cleanedCount: 0,
        pendingRetryCount: 0,
        releasedBytes: total,
      };
    }

    let cleanedCount = 0;
    let pendingRetryCount = 0;
    let releasedBytes = 0;

    for (const session of sessions) {
      const isPendingRetryOnly =
        session.status === 'FAILED' ||
        session.status === 'CANCELLED' ||
        session.status === 'EXPIRED';

      if (isPendingRetryOnly) {
        const referenced = await this.isStorageKeyReferenced(
          session.storageKey,
        );
        if (referenced) {
          await this.prisma.documentUploadSession.update({
            where: { id: session.id },
            data: { cleanupPending: false },
          });
          continue;
        }
        try {
          await this.storageService.deleteObject(session.storageKey);
          await this.prisma.documentUploadSession.update({
            where: { id: session.id },
            data: { cleanupPending: false },
          });
          cleanedCount += 1;
        } catch {
          pendingRetryCount += 1;
        }
        continue;
      }

      const claimed = await this.prisma.documentUploadSession.updateMany({
        where: {
          id: session.id,
          documentId: null,
          OR: [
            { status: 'RESERVED', expiresAt: { lte: now } },
            { status: 'UPLOADING', leaseExpiresAt: { lte: now } },
          ],
        },
        data: {
          status: 'EXPIRED',
          leaseOwnerToken: null,
          leaseExpiresAt: null,
        },
      });

      if (claimed.count === 0) continue;

      let deleteFailed = false;
      const referenced = await this.isStorageKeyReferenced(session.storageKey);
      if (!referenced) {
        try {
          await this.storageService.deleteObject(session.storageKey);
        } catch {
          deleteFailed = true;
        }
      }

      if (deleteFailed) {
        await this.prisma.documentUploadSession.update({
          where: { id: session.id },
          data: { cleanupPending: true },
        });
        pendingRetryCount += 1;
      }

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
        metadata: {
          releasedBytes: Number(session.reservedBytes),
          cleanupPending: deleteFailed,
        },
      });

      cleanedCount += 1;
      releasedBytes += Number(session.reservedBytes);
    }

    return {
      eligibleCount: sessions.length,
      cleanedCount,
      pendingRetryCount,
      releasedBytes,
    };
  }
}
