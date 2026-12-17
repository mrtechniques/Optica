import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Document, DocumentVersion } from '@prisma/client';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { PrismaService } from '../../../database/prisma.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';

export interface StaffAccessContext {
  organizationId: string;
  branchId: string | null;
  userId: string;
  permissions: readonly string[];
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class DocumentAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageConfig: StorageConfigService,
    private readonly documentAudit: DocumentAuditService,
  ) {}

  async getAuthorizedDocument(
    ctx: StaffAccessContext,
    documentId: string,
    options?: { allowArchived?: boolean; forRetrieval?: boolean },
  ): Promise<Document> {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, organizationId: ctx.organizationId },
    });

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (
      doc.status === 'DELETED' ||
      doc.status === 'DELETION_PENDING' ||
      doc.status === 'PURGED'
    ) {
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'ACCESS_DENIED_DELETED',
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new NotFoundException('Document is deleted or pending deletion');
    }

    if (doc.status === 'QUARANTINED' || doc.scanStatus === 'INFECTED') {
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'ACCESS_DENIED_QUARANTINED',
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ForbiddenException(
        'Document is quarantined and cannot be accessed',
      );
    }

    if (doc.status === 'FAILED' || doc.status === 'UPLOADING') {
      throw new NotFoundException('Document is not available');
    }

    if (doc.status === 'ARCHIVED' && options?.allowArchived === false) {
      throw new ForbiddenException(
        'Archived document is not available for this operation',
      );
    }

    if (
      doc.visibility === 'PRIVATE' &&
      doc.uploadedById &&
      doc.uploadedById !== ctx.userId &&
      !ctx.permissions.includes(OPTICA_PERMISSIONS.DOCUMENTS_AUDIT_VIEW)
    ) {
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'ACCESS_DENIED_PRIVATE',
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ForbiddenException('Private document access denied');
    }

    if (
      doc.visibility === 'BRANCH' &&
      doc.branchId &&
      (!ctx.branchId || doc.branchId !== ctx.branchId)
    ) {
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: doc.id,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'ACCESS_DENIED_BRANCH',
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ForbiddenException(
        !ctx.branchId
          ? 'Active branch context is required to access branch-restricted documents'
          : 'Document belongs to a different branch',
      );
    }

    const isClinical =
      doc.visibility === 'CLINICAL_RESTRICTED' ||
      Boolean(doc.patientId) ||
      Boolean(doc.prescriptionId) ||
      Boolean(doc.encounterId) ||
      doc.categoryCode.startsWith('CLINICAL');

    if (isClinical) {
      const hasClinicalPerm = ctx.permissions.includes(
        OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
      );
      if (!hasClinicalPerm) {
        await this.documentAudit.recordAccess({
          organizationId: ctx.organizationId,
          documentId: doc.id,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'ACCESS_DENIED_CLINICAL_PRIVACY',
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        });
        throw new ForbiddenException(
          'Clinical permissions are required to access clinical documents',
        );
      }

      if (doc.patientId) {
        const patient = await this.prisma.patient.findFirst({
          where: { id: doc.patientId, organizationId: ctx.organizationId },
          select: { id: true },
        });
        if (!patient) {
          await this.documentAudit.recordAccess({
            organizationId: ctx.organizationId,
            documentId: doc.id,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'ACCESS_DENIED_CLINICAL_ASSOCIATION',
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          });
          throw new ForbiddenException(
            'Clinical document patient association is invalid',
          );
        }
      }

      if (doc.prescriptionId) {
        const rx = await this.prisma.prescription.findFirst({
          where: {
            id: doc.prescriptionId,
            organizationId: ctx.organizationId,
          },
          select: { id: true, patientId: true, encounterId: true },
        });
        if (
          !rx ||
          (doc.patientId && rx.patientId !== doc.patientId) ||
          (doc.encounterId &&
            rx.encounterId &&
            rx.encounterId !== doc.encounterId)
        ) {
          await this.documentAudit.recordAccess({
            organizationId: ctx.organizationId,
            documentId: doc.id,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'ACCESS_DENIED_CLINICAL_ASSOCIATION',
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          });
          throw new ForbiddenException(
            'Clinical document prescription association is invalid',
          );
        }
      }

      if (doc.encounterId) {
        const enc = await this.prisma.clinicalEncounter.findFirst({
          where: { id: doc.encounterId, organizationId: ctx.organizationId },
          select: { id: true, patientId: true },
        });
        if (!enc || (doc.patientId && enc.patientId !== doc.patientId)) {
          await this.documentAudit.recordAccess({
            organizationId: ctx.organizationId,
            documentId: doc.id,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'ACCESS_DENIED_CLINICAL_ASSOCIATION',
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          });
          throw new ForbiddenException(
            'Clinical document encounter association is invalid',
          );
        }
      }
    }

    if (options?.forRetrieval) {
      if (doc.status === 'PENDING_SCAN') {
        throw new ServiceUnavailableException(
          'Document is pending malware scan and cannot be retrieved yet',
        );
      }
      if (
        doc.status === 'SCAN_NOT_CONFIGURED' &&
        this.storageConfig.getScannerProvider() === 'clamav'
      ) {
        throw new ServiceUnavailableException(
          'Document has not completed required malware scanning',
        );
      }
      if (doc.integrityStatus === 'MISMATCH') {
        throw new ForbiddenException(
          'Document failed SHA-256 integrity verification',
        );
      }
    }

    return doc;
  }

  async isUnscannedRetrievalAllowed(): Promise<boolean> {
    if (this.storageConfig.getScannerProvider() === 'clamav') {
      return false;
    }
    if (this.storageConfig.isEnvUnscannedRetrievalAllowed()) {
      return true;
    }
    const settings = await this.prisma.platformSettings.findUnique({
      where: { settingKey: 'GLOBAL' },
      select: { featureFlags: true },
    });
    const flags = settings?.featureFlags as Record<string, unknown> | null;
    return flags?.documentsAllowUnscannedRetrieval === true;
  }

  async assertVersionRetrievable(
    doc: Pick<Document, 'id' | 'organizationId' | 'status' | 'integrityStatus'>,
    version: Pick<
      DocumentVersion,
      | 'id'
      | 'versionNumber'
      | 'scanStatus'
      | 'checksumSha256'
      | 'scannedChecksumSha256'
    >,
    actor: {
      actorType: 'STAFF' | 'PORTAL' | 'SYSTEM';
      actorId?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<void> {
    if (
      doc.status === 'DELETED' ||
      doc.status === 'DELETION_PENDING' ||
      doc.status === 'PURGED'
    ) {
      await this.documentAudit.recordAccess({
        organizationId: doc.organizationId,
        documentId: doc.id,
        versionNumber: version.versionNumber,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: 'ACCESS_DENIED_DELETED',
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      throw new NotFoundException('Document is deleted or pending deletion');
    }

    if (doc.status === 'QUARANTINED' || version.scanStatus === 'INFECTED') {
      await this.documentAudit.recordAccess({
        organizationId: doc.organizationId,
        documentId: doc.id,
        versionNumber: version.versionNumber,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: 'ACCESS_DENIED_QUARANTINED',
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      throw new ForbiddenException(
        'Document version is infected or quarantined and cannot be retrieved',
      );
    }

    if (doc.integrityStatus === 'MISMATCH') {
      throw new ForbiddenException(
        'Document failed SHA-256 integrity verification',
      );
    }

    if (version.scanStatus === 'PENDING') {
      await this.documentAudit.recordAccess({
        organizationId: doc.organizationId,
        documentId: doc.id,
        versionNumber: version.versionNumber,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: 'ACCESS_DENIED_PENDING_SCAN',
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      throw new ServiceUnavailableException(
        'Document version is pending malware scan and cannot be retrieved yet',
      );
    }

    if (version.scanStatus === 'FAILED') {
      await this.documentAudit.recordAccess({
        organizationId: doc.organizationId,
        documentId: doc.id,
        versionNumber: version.versionNumber,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: 'ACCESS_DENIED_SCAN_FAILED',
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      throw new ServiceUnavailableException(
        'Document version malware scan failed and cannot be retrieved',
      );
    }

    if (version.scanStatus === 'SCAN_NOT_CONFIGURED') {
      const allowed = await this.isUnscannedRetrievalAllowed();
      if (!allowed) {
        await this.documentAudit.recordAccess({
          organizationId: doc.organizationId,
          documentId: doc.id,
          versionNumber: version.versionNumber,
          actorType: actor.actorType,
          actorId: actor.actorId,
          action: 'ACCESS_DENIED_UNSCANNED',
          reason:
            'Unscanned retrieval is disabled by platform policy (SCAN_NOT_CONFIGURED)',
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });
        throw new ServiceUnavailableException(
          'Document version has not been scanned and unscanned retrieval is disabled by platform policy',
        );
      }

      await this.documentAudit.recordAccess({
        organizationId: doc.organizationId,
        documentId: doc.id,
        versionNumber: version.versionNumber,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: 'UNSCANNED_RETRIEVAL_ALLOWED_BY_POLICY',
        reason:
          'Explicit platform policy permitted SCAN_NOT_CONFIGURED retrieval',
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
      return;
    }

    if (version.scanStatus === 'CLEAN') {
      if (
        !version.scannedChecksumSha256 ||
        version.scannedChecksumSha256.toLowerCase() !==
          version.checksumSha256.toLowerCase()
      ) {
        await this.documentAudit.recordAccess({
          organizationId: doc.organizationId,
          documentId: doc.id,
          versionNumber: version.versionNumber,
          actorType: actor.actorType,
          actorId: actor.actorId,
          action: 'ACCESS_DENIED_SCAN_CHECKSUM_MISMATCH',
          reason:
            'Version scan checksum does not match immutable version checksum',
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });
        throw new ServiceUnavailableException(
          'Document version scan evidence does not match version checksum',
        );
      }
      return;
    }

    throw new ServiceUnavailableException(
      'Document version scan status is not acceptable for retrieval',
    );
  }

  sanitizeDocumentMetadata(doc: Document) {
    return {
      id: doc.id,
      organizationId: doc.organizationId,
      branchId: doc.branchId,
      documentNumber: doc.documentNumber,
      title: doc.title,
      description: doc.description,
      categoryCode: doc.categoryCode,
      documentType: doc.documentType,
      mimeType: doc.mimeType,
      originalFileName: doc.originalFileName,
      fileSizeBytes: Number(doc.fileSizeBytes),
      checksumSha256: doc.checksumSha256,
      scanStatus: doc.scanStatus,
      integrityStatus: doc.integrityStatus,
      status: doc.status,
      visibility: doc.visibility,
      currentVersionNumber: doc.currentVersionNumber,
      legalHold: doc.legalHold,
      legalHoldReason: doc.legalHoldReason,
      retentionPolicyId: doc.retentionPolicyId,
      retentionPolicyVersion: doc.retentionPolicyVersion,
      retentionStatus: doc.retentionStatus,
      retentionAnchorType: doc.retentionAnchorType,
      retentionAnchorDate: doc.retentionAnchorDate,
      retentionBaselineAt: doc.retentionBaselineAt,
      retentionUntil: doc.retentionUntil,
      retentionLockedMinimumUntil: doc.retentionLockedMinimumUntil,
      retentionSource: doc.retentionSource,
      retentionResolutionNote: doc.retentionResolutionNote,
      retentionProvenance: doc.retentionProvenance ?? null,
      archivedAt: doc.archivedAt,
      customerId: doc.customerId,
      patientId: doc.patientId,
      prescriptionId: doc.prescriptionId,
      spectacleOrderId: doc.spectacleOrderId,
      salesInvoiceId: doc.salesInvoiceId,
      supplierId: doc.supplierId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
