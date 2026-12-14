import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { StorageKeyService } from '../storage/storage-key.service';
import { DocumentStorageService } from '../storage/storage.service';

export interface OrphanReconciliationResult {
  organizationId: string;
  dryRun: boolean;
  scannedObjects: number;
  orphanKeys: string[];
  deletedKeys: string[];
  failedKeys: string[];
  preservedWithinGraceCount: number;
}

const DEFAULT_GRACE_PERIOD_MS = 30 * 60 * 1000;

@Injectable()
export class StorageReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: DocumentStorageService,
    private readonly keyService: StorageKeyService,
    private readonly auditService: AuditService,
  ) {}

  private async loadConsistentReferences(
    organizationId: string,
  ): Promise<Set<string>> {
    return this.prisma.$transaction(
      async (tx) => {
        const [
          docs,
          versions,
          activeSessions,
          activeAttempts,
          activeVersionReservations,
        ] = await Promise.all([
          tx.document.findMany({
            where: { organizationId },
            select: { storageKey: true },
          }),
          tx.documentVersion.findMany({
            where: { document: { organizationId } },
            select: { storageKey: true },
          }),
          tx.documentUploadSession.findMany({
            where: {
              organizationId,
              status: { in: ['RESERVED', 'UPLOADING'] },
            },
            select: { storageKey: true },
          }),
          tx.documentUploadAttempt.findMany({
            where: {
              organizationId,
              OR: [
                { status: 'ACTIVE' },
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
            },
            select: { storageKey: true },
          }),
          tx.documentStorageReservation.findMany({
            where: {
              organizationId,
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
              attemptStorageKey: { not: null },
            },
            select: { attemptStorageKey: true },
          }),
        ]);

        return new Set<string>([
          ...docs.map((d) => d.storageKey),
          ...versions.map((v) => v.storageKey),
          ...activeSessions.map((s) => s.storageKey),
          ...activeAttempts.map((a) => a.storageKey),
          ...activeVersionReservations
            .map((r) => r.attemptStorageKey)
            .filter((k): k is string => Boolean(k)),
        ]);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async isKeyReferencedPointInTime(
    organizationId: string,
    storageKey: string,
  ): Promise<boolean> {
    const [docCount, versionCount, sessionCount, attemptCount, resCount] =
      await Promise.all([
        this.prisma.document.count({ where: { organizationId, storageKey } }),
        this.prisma.documentVersion.count({
          where: { storageKey, document: { organizationId } },
        }),
        this.prisma.documentUploadSession.count({
          where: {
            organizationId,
            storageKey,
            status: { in: ['RESERVED', 'UPLOADING', 'COMPLETED'] },
          },
        }),
        this.prisma.documentUploadAttempt.count({
          where: {
            organizationId,
            storageKey,
            OR: [
              { status: { in: ['ACTIVE', 'SUCCEEDED'] } },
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
          },
        }),
        this.prisma.documentStorageReservation.count({
          where: {
            organizationId,
            attemptStorageKey: storageKey,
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
          },
        }),
      ]);
    return docCount + versionCount + sessionCount + attemptCount + resCount > 0;
  }

  async reconcileOrganizationStorage(params: {
    organizationId: string;
    dryRun?: boolean;
    gracePeriodMs?: number;
    actorUserId?: string;
  }): Promise<OrphanReconciliationResult> {
    const dryRun = params.dryRun ?? true;
    const graceMs = params.gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    const cutoff = new Date(Date.now() - graceMs);

    const listed = await this.storageService.listObjects(
      `${params.organizationId}/`,
    );

    const referencedKeys = await this.loadConsistentReferences(
      params.organizationId,
    );

    const orphanKeys: string[] = [];
    const deletedKeys: string[] = [];
    const failedKeys: string[] = [];
    let preservedWithinGraceCount = 0;

    for (const obj of listed) {
      this.keyService.assertKeyBelongsToOrganization(
        params.organizationId,
        obj.key,
      );

      if (referencedKeys.has(obj.key)) {
        continue;
      }

      if (obj.lastModified && obj.lastModified > cutoff) {
        preservedWithinGraceCount += 1;
        continue;
      }

      // Final point-in-time check prevents deleting an object committed after RepeatableRead snapshot
      const committedAfterSnapshot = await this.isKeyReferencedPointInTime(
        params.organizationId,
        obj.key,
      );
      if (committedAfterSnapshot) {
        continue;
      }

      orphanKeys.push(obj.key);

      if (!dryRun) {
        try {
          await this.storageService.deleteObject(obj.key);
          deletedKeys.push(obj.key);
        } catch {
          failedKeys.push(obj.key);
        }
      }
    }

    await this.auditService.log({
      organizationId: params.organizationId,
      actorUserId: params.actorUserId ?? null,
      action: 'DOCUMENT_STORAGE_RECONCILED',
      entityType: 'DocumentStorageUsage',
      metadata: {
        dryRun,
        scannedObjects: listed.length,
        orphanCount: orphanKeys.length,
        deletedCount: deletedKeys.length,
        failedCount: failedKeys.length,
        preservedWithinGraceCount,
      },
    });

    return {
      organizationId: params.organizationId,
      dryRun,
      scannedObjects: listed.length,
      orphanKeys,
      deletedKeys,
      failedKeys,
      preservedWithinGraceCount,
    };
  }
}
