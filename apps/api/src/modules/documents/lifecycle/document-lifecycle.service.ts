import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import { RetentionLinkGuardService } from '../retention/retention-link-guard.service';
import { StorageQuotaService } from '../upload/storage-quota.service';

@Injectable()
export class DocumentLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: DocumentAccessService,
    private readonly documentAudit: DocumentAuditService,
    private readonly quotaService: StorageQuotaService,
    @Optional() private readonly linkGuard?: RetentionLinkGuardService,
    @Optional() private readonly legalHoldService?: LegalHoldService,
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

    const now = new Date();
    const deletionReason = reason?.trim() || 'Authorized soft deletion';

    let blockedAudit: { action: string; reason: string } | null = null;

    const updated = await this.quotaService.withOrganizationQuotaLock(
      ctx.organizationId,
      async (tx) => {
        if (this.legalHoldService) {
          await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, {
            id: doc.id,
            organizationId: ctx.organizationId,
            customerId: doc.customerId,
            patientId: doc.patientId,
            salesInvoiceId: doc.salesInvoiceId,
          });
        }

        await tx.$queryRaw`
          SELECT id FROM documents
          WHERE id = ${doc.id}::uuid AND organization_id = ${ctx.organizationId}::uuid
          FOR UPDATE
        `;

        const current = await tx.document.findFirst({
          where: { id: doc.id, organizationId: ctx.organizationId },
          select: {
            id: true,
            organizationId: true,
            status: true,
            legalHold: true,
            legalHoldReason: true,
            retentionStatus: true,
            retentionUntil: true,
            customerId: true,
            patientId: true,
            salesInvoiceId: true,
            purchaseOrderId: true,
            grnId: true,
            encounterId: true,
            spectacleOrderId: true,
          },
        });
        if (!current || current.status === 'DELETED') {
          throw new ConflictException('Document is already deleted');
        }

        const activeHolds = this.legalHoldService
          ? await this.legalHoldService.findActiveHoldsForDocumentInTx(tx, {
              id: current.id,
              organizationId: current.organizationId,
              customerId: current.customerId,
              patientId: current.patientId,
              salesInvoiceId: current.salesInvoiceId,
            })
          : [];

        if (activeHolds.length > 0 || current.legalHold) {
          blockedAudit = {
            action: 'DELETE_BLOCKED_LEGAL_HOLD',
            reason:
              activeHolds[0]?.reason ??
              current.legalHoldReason ??
              'Active legal hold',
          };
          return null;
        }

        if (current.retentionStatus !== 'ASSIGNED' || !current.retentionUntil) {
          blockedAudit = {
            action: 'DELETE_BLOCKED_UNASSIGNED_RETENTION',
            reason: `Retention status is ${current.retentionStatus}; deletion requires an assigned, expired retention policy`,
          };
          return null;
        }

        if (current.retentionUntil > now) {
          blockedAudit = {
            action: 'DELETE_BLOCKED_RETENTION',
            reason: `Document is under active retention policy until ${current.retentionUntil.toISOString()}`,
          };
          return null;
        }

        if (this.linkGuard) {
          const linkCheck =
            await this.linkGuard.evaluateLinkedRecordEligibility(tx, {
              organizationId: ctx.organizationId,
              salesInvoiceId: current.salesInvoiceId,
              purchaseOrderId: current.purchaseOrderId,
              grnId: current.grnId,
              encounterId: current.encounterId,
              spectacleOrderId: current.spectacleOrderId,
            });
          if (!linkCheck.eligible) {
            blockedAudit = {
              action: 'DELETE_BLOCKED_ACTIVE_LINK',
              reason:
                linkCheck.blockingReason ??
                'Document is linked to an active business record',
            };
            return null;
          }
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

    if (blockedAudit !== null || !updated) {
      const auditInfo = blockedAudit as unknown as {
        action: string;
        reason: string;
      } | null;
      const action = auditInfo?.action ?? 'DELETE_BLOCKED_RETENTION';
      const auditReason =
        auditInfo?.reason ?? 'Document is not eligible for deletion';
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        versionNumber: doc.currentVersionNumber,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action,
        reason: auditReason,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ConflictException(auditReason);
    }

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
