import { Injectable } from '@nestjs/common';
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

  async reconcileOrganizationStorage(params: {
    organizationId: string;
    dryRun?: boolean;
    gracePeriodMs?: number;
    actorUserId?: string;
  }): Promise<OrphanReconciliationResult> {
    const dryRun = params.dryRun ?? true; // Safety default: dry-run
    const graceMs = params.gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    const cutoff = new Date(Date.now() - graceMs);

    const listed = await this.storageService.listObjects(
      `${params.organizationId}/`,
    );

    const [docs, versions, activeSessions] = await Promise.all([
      this.prisma.document.findMany({
        where: { organizationId: params.organizationId },
        select: { storageKey: true },
      }),
      this.prisma.documentVersion.findMany({
        where: { document: { organizationId: params.organizationId } },
        select: { storageKey: true },
      }),
      this.prisma.documentUploadSession.findMany({
        where: {
          organizationId: params.organizationId,
          status: { in: ['RESERVED', 'UPLOADING'] },
        },
        select: { storageKey: true },
      }),
    ]);

    const referencedKeys = new Set<string>([
      ...docs.map((d) => d.storageKey),
      ...versions.map((v) => v.storageKey),
      ...activeSessions.map((s) => s.storageKey),
    ]);

    const orphanKeys: string[] = [];
    const deletedKeys: string[] = [];
    const failedKeys: string[] = [];
    let preservedWithinGraceCount = 0;

    for (const obj of listed) {
      // Never delete objects belonging to another organization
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
