import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { StorageQuotaService } from '../upload/storage-quota.service';

@Injectable()
export class DocumentLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: DocumentAccessService,
    private readonly documentAudit: DocumentAuditService,
    private readonly quotaService: StorageQuotaService,
  ) {}

  async archiveDocument(
    ctx: StaffAccessContext,
    documentId: string,
    reason?: string,
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: false,
      },
    );

    if (doc.status !== 'AVAILABLE' && doc.status !== 'SCAN_NOT_CONFIGURED') {
      throw new BadRequestException(
        `Cannot archive document in status ${doc.status}`,
      );
    }

    const updated = await this.quotaService.withOrganizationQuotaLock(
      ctx.organizationId,
      async (tx) => {
        const versionAgg = await tx.documentVersion.aggregate({
          where: { documentId: doc.id },
          _sum: { fileSizeBytes: true },
        });
        const archiveBytes = BigInt(versionAgg._sum.fileSizeBytes ?? 0);

        const claimed = await tx.document.updateMany({
          where: {
            id: doc.id,
            organizationId: ctx.organizationId,
            status: { in: ['AVAILABLE', 'SCAN_NOT_CONFIGURED'] },
          },
          data: {
            status: 'ARCHIVED',
            archivedAt: new Date(),
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'Document status changed concurrently and could not be archived',
          );
        }

        const nextDoc = await tx.document.findUniqueOrThrow({
          where: { id: doc.id },
        });

        await this.quotaService.adjustArchivedBytes(
          ctx.organizationId,
          archiveBytes,
          tx,
        );

        return nextDoc;
      },
    );

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: doc.currentVersionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'ARCHIVE',
      reason: reason?.trim() ?? null,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return this.accessService.sanitizeDocumentMetadata(updated);
  }

  async restoreFromArchive(
    ctx: StaffAccessContext,
    documentId: string,
    reason?: string,
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: true,
      },
    );

    if (doc.status !== 'ARCHIVED') {
      throw new BadRequestException(
        `Document is in status ${doc.status}, not ARCHIVED`,
      );
    }

    const restoredStatus =
      doc.scanStatus === 'CLEAN' ? 'AVAILABLE' : 'SCAN_NOT_CONFIGURED';

    const updated = await this.quotaService.withOrganizationQuotaLock(
      ctx.organizationId,
      async (tx) => {
        const versionAgg = await tx.documentVersion.aggregate({
          where: { documentId: doc.id },
          _sum: { fileSizeBytes: true },
        });
        const restoreBytes = BigInt(versionAgg._sum.fileSizeBytes ?? 0);

        const claimed = await tx.document.updateMany({
          where: {
            id: doc.id,
            organizationId: ctx.organizationId,
            status: 'ARCHIVED',
          },
          data: {
            status: restoredStatus,
            archivedAt: null,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'Document status changed concurrently and could not be restored',
          );
        }

        const nextDoc = await tx.document.findUniqueOrThrow({
          where: { id: doc.id },
        });

        await this.quotaService.adjustArchivedBytes(
          ctx.organizationId,
          -restoreBytes,
          tx,
        );

        return nextDoc;
      },
    );

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: doc.currentVersionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'RESTORE_FROM_ARCHIVE',
      reason: reason?.trim() ?? null,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return this.accessService.sanitizeDocumentMetadata(updated);
  }

  async deleteDocument(
    ctx: StaffAccessContext,
    documentId: string,
    reason?: string,
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: true,
      },
    );

    if (doc.legalHold) {
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'DELETE_BLOCKED_LEGAL_HOLD',
        reason: doc.legalHoldReason ?? 'Active legal hold',
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ConflictException(
        'Document is under legal hold and cannot be deleted',
      );
    }

    if (doc.retentionUntil && doc.retentionUntil > new Date()) {
      throw new ConflictException(
        `Document is under active retention policy until ${doc.retentionUntil.toISOString()}`,
      );
    }

    const now = new Date();
    const deletionReason = reason?.trim() || 'Authorized soft deletion';

    const updated = await this.quotaService.withOrganizationQuotaLock(
      ctx.organizationId,
      async (tx) => {
        const current = await tx.document.findFirst({
          where: { id: doc.id, organizationId: ctx.organizationId },
          select: { id: true, status: true },
        });
        if (!current || current.status === 'DELETED') {
          throw new ConflictException('Document is already deleted');
        }

        const wasArchived = current.status === 'ARCHIVED';
        const claimed = await tx.document.updateMany({
          where: {
            id: doc.id,
            organizationId: ctx.organizationId,
            status: current.status,
          },
          data: {
            status: 'DELETED',
            deletionAuthorizedById: ctx.userId,
            deletionAuthorizedAt: now,
            deletionReason,
            deletedById: ctx.userId,
            deletedAt: now,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'Document status changed concurrently; retry delete',
          );
        }

        if (wasArchived) {
          const versionAgg = await tx.documentVersion.aggregate({
            where: { documentId: doc.id },
            _sum: { fileSizeBytes: true },
          });
          const archivedDelta = BigInt(versionAgg._sum.fileSizeBytes ?? 0);
          if (archivedDelta > BigInt(0)) {
            await this.quotaService.adjustArchivedBytes(
              ctx.organizationId,
              -archivedDelta,
              tx,
            );
          }
        }

        return tx.document.findUniqueOrThrow({ where: { id: doc.id } });
      },
    );

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: doc.currentVersionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'DELETED',
      reason: updated.deletionReason,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      id: updated.id,
      status: updated.status,
      deletedAt: updated.deletedAt,
      deletionReason: updated.deletionReason,
    };
  }
}
