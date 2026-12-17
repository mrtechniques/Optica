import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { PrismaService } from '../../database/prisma.service';
import { DocumentAccessService } from '../documents/access/document-access.service';
import { DocumentAuditService } from '../documents/audit/document-audit.service';
import { StorageConfigService } from '../documents/storage/storage-config.service';
import { DocumentStorageService } from '../documents/storage/storage.service';
import { normalizeSafeFileName } from '../documents/validation/file-type-policy';
import { CustomerPortalAccessService } from './customer-portal-access.service';

@Injectable()
export class CustomerPortalDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly accessService: CustomerPortalAccessService,
    private readonly documentAccessService: DocumentAccessService,
    private readonly storageService: DocumentStorageService,
    private readonly storageConfig: StorageConfigService,
    private readonly documentAudit: DocumentAuditService,
  ) {}

  private getSecret(): string {
    return (
      this.configService.get<string>('PORTAL_JWT_SECRET') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      'optica-doc-access-secret'
    );
  }

  private signAccessToken(payload: {
    organizationId: string;
    customerId: string;
    documentId: string;
    versionNumber: number;
    operation: string;
    category: string;
  }): { signedToken: string; expiresAt: string } {
    const expiresAtDate = new Date(Date.now() + 5 * 60 * 1000);
    const raw = `${payload.organizationId}:${payload.customerId}:${payload.documentId}:${payload.versionNumber}:${payload.operation}:${payload.category}:${expiresAtDate.toISOString()}`;
    const sig = createHmac('sha256', this.getSecret())
      .update(raw)
      .digest('hex');
    return {
      signedToken: `${Buffer.from(raw).toString('base64url')}.${sig}`,
      expiresAt: expiresAtDate.toISOString(),
    };
  }

  private verifyAccessToken(
    signedToken: string,
    expected: {
      organizationId: string;
      customerId: string;
      documentId: string;
      operation: string;
    },
  ): { versionNumber: number; category: string } {
    if (!signedToken || !signedToken.includes('.')) {
      throw new ForbiddenException('Invalid document access token');
    }
    const [encoded, sigHex] = signedToken.split('.', 2);
    if (!encoded || !sigHex || !/^[0-9a-f]{64}$/i.test(sigHex)) {
      throw new ForbiddenException('Malformed document access token');
    }

    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    const expectedSig = createHmac('sha256', this.getSecret())
      .update(raw)
      .digest('hex');

    const sigBuf = Buffer.from(sigHex, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenException('Tampered document access token');
    }

    const parts = raw.split(':');
    if (parts.length < 7) {
      throw new ForbiddenException('Invalid document access token payload');
    }
    const [orgId, custId, docId, verStr, op, category, ...expParts] = parts;
    const expiresAtIso = expParts.join(':');

    if (
      orgId !== expected.organizationId ||
      custId !== expected.customerId ||
      docId !== expected.documentId ||
      op !== expected.operation
    ) {
      throw new ForbiddenException('Document access token scope mismatch');
    }

    const expMs = Date.parse(expiresAtIso);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      throw new ForbiddenException('Document access token has expired');
    }

    return {
      versionNumber: Number(verStr) || 1,
      category,
    };
  }

  async requestDocumentAccess(
    organizationId: string,
    customerId: string,
    documentId: string,
  ) {
    const clinicalDoc = await this.prisma.clinicalDocument.findFirst({
      where: { id: documentId, organizationId },
      include: { document: true },
    });
    if (clinicalDoc) {
      await this.accessService.assertPatientAccess(
        organizationId,
        customerId,
        clinicalDoc.patientId,
      );
      if (!clinicalDoc.storageReference && !clinicalDoc.document) {
        throw new ServiceUnavailableException(
          'Document storage object is not yet available for download',
        );
      }
      if (
        clinicalDoc.document &&
        (clinicalDoc.document.status === 'DELETED' ||
          clinicalDoc.document.status === 'DELETION_PENDING' ||
          clinicalDoc.document.status === 'PURGED')
      ) {
        throw new ForbiddenException(
          'Document is not available for portal access',
        );
      }

      const versionNumber = clinicalDoc.document?.currentVersionNumber ?? 1;
      const token = this.signAccessToken({
        organizationId,
        customerId,
        documentId: clinicalDoc.id,
        versionNumber,
        operation: 'STREAM',
        category: 'CLINICAL_DOCUMENT',
      });

      return {
        documentId: clinicalDoc.id,
        fileName: clinicalDoc.fileName,
        category: 'CLINICAL_DOCUMENT',
        accessUrl: `/api/v1/portal/documents/${clinicalDoc.id}/access`,
        streamUrl: `/api/v1/portal/documents/${clinicalDoc.id}/stream`,
        accessToken: token.signedToken,
        tokenHeader: 'X-Document-Access-Token',
        expiresAt: token.expiresAt,
      };
    }

    const centralDoc = await this.prisma.document.findFirst({
      where: { id: documentId, organizationId },
    });
    if (centralDoc) {
      await this.assertPortalCentralDocAccess(
        organizationId,
        customerId,
        centralDoc,
      );
      const currentVer = await this.prisma.documentVersion.findUnique({
        where: {
          documentId_versionNumber: {
            documentId: centralDoc.id,
            versionNumber: centralDoc.currentVersionNumber,
          },
        },
      });
      if (currentVer) {
        await this.documentAccessService.assertVersionRetrievable(
          centralDoc,
          currentVer,
          {
            actorType: 'PORTAL',
            actorId: customerId,
          },
        );
      }
      const token = this.signAccessToken({
        organizationId,
        customerId,
        documentId: centralDoc.id,
        versionNumber: centralDoc.currentVersionNumber,
        operation: 'STREAM',
        category: centralDoc.categoryCode,
      });
      return {
        documentId: centralDoc.id,
        fileName: centralDoc.originalFileName,
        category: centralDoc.categoryCode,
        accessUrl: `/api/v1/portal/documents/${centralDoc.id}/access`,
        streamUrl: `/api/v1/portal/documents/${centralDoc.id}/stream`,
        accessToken: token.signedToken,
        tokenHeader: 'X-Document-Access-Token',
        expiresAt: token.expiresAt,
      };
    }

    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id: documentId,
        organizationId,
        sale: {
          OR: [{ customerId }, { payerCustomerId: customerId }],
        },
      },
      select: { id: true, invoiceNumber: true },
    });
    if (invoice) {
      const token = this.signAccessToken({
        organizationId,
        customerId,
        documentId: invoice.id,
        versionNumber: 1,
        operation: 'STREAM',
        category: 'SALES_INVOICE',
      });
      return {
        documentId: invoice.id,
        fileName: `${invoice.invoiceNumber}.html`,
        category: 'SALES_INVOICE',
        accessUrl: `/api/v1/portal/invoices/${invoice.id}/print`,
        expiresAt: token.expiresAt,
      };
    }

    throw new NotFoundException(
      'Permitted document not found for this customer',
    );
  }

  private async assertPortalCentralDocAccess(
    organizationId: string,
    customerId: string,
    doc: {
      id: string;
      status: string;
      scanStatus: string;
      visibility: string;
      categoryCode: string;
      customerId: string | null;
      patientId: string | null;
    },
  ): Promise<void> {
    if (
      doc.status === 'DELETED' ||
      doc.status === 'DELETION_PENDING' ||
      doc.status === 'PURGED' ||
      doc.status === 'QUARANTINED' ||
      doc.status === 'FAILED' ||
      doc.status === 'UPLOADING' ||
      doc.status === 'PENDING_SCAN' ||
      doc.scanStatus === 'INFECTED'
    ) {
      throw new ForbiddenException(
        'Document is not available for portal access',
      );
    }

    if (
      doc.status === 'SCAN_NOT_CONFIGURED' &&
      this.storageConfig.getScannerProvider() === 'clamav'
    ) {
      throw new ServiceUnavailableException(
        'Document has not completed malware scanning',
      );
    }

    const isClinical =
      doc.visibility === 'CLINICAL_RESTRICTED' ||
      Boolean(doc.patientId) ||
      doc.categoryCode.startsWith('CLINICAL');

    if (isClinical) {
      if (!doc.patientId) {
        throw new ForbiddenException('Clinical document patient link missing');
      }
      await this.accessService.assertPatientAccess(
        organizationId,
        customerId,
        doc.patientId,
      );
      return;
    }

    if (doc.customerId === customerId && doc.visibility === 'PORTAL_SHARED') {
      return;
    }

    const share = await this.prisma.documentShare.findFirst({
      where: {
        organizationId,
        documentId: doc.id,
        sharedWithCustomerId: customerId,
        allowPortalDownload: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (!share) {
      throw new ForbiddenException(
        'Customer is not authorized to access this document',
      );
    }
  }

  async streamDocument(params: {
    organizationId: string;
    customerId: string;
    documentId: string;
    token: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{
    stream: Readable;
    mimeType: string;
    fileName: string;
    sizeBytes: number;
    contentDisposition: string;
  }> {
    const verified = this.verifyAccessToken(params.token, {
      organizationId: params.organizationId,
      customerId: params.customerId,
      documentId: params.documentId,
      operation: 'STREAM',
    });

    // Resolve via ClinicalDocument -> Document or directly via Document
    let centralDocId = params.documentId;
    const clinicalDoc = await this.prisma.clinicalDocument.findFirst({
      where: { id: params.documentId, organizationId: params.organizationId },
    });
    if (clinicalDoc) {
      await this.accessService.assertPatientAccess(
        params.organizationId,
        params.customerId,
        clinicalDoc.patientId,
      );
      if (!clinicalDoc.documentId) {
        throw new ServiceUnavailableException(
          'Clinical document is not linked to a stored object',
        );
      }
      centralDocId = clinicalDoc.documentId;
    }

    const doc = await this.prisma.document.findFirst({
      where: { id: centralDocId, organizationId: params.organizationId },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    await this.assertPortalCentralDocAccess(
      params.organizationId,
      params.customerId,
      doc,
    );

    const version = await this.prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: doc.id,
          versionNumber: verified.versionNumber || doc.currentVersionNumber,
        },
      },
    });
    if (!version) {
      throw new NotFoundException('Document version not found');
    }

    await this.documentAccessService.assertVersionRetrievable(doc, version, {
      actorType: 'PORTAL',
      actorId: params.customerId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    const obj = await this.storageService.getObject(version.storageKey);
    const { safeFileName } = normalizeSafeFileName(version.originalFileName);

    await this.documentAudit.recordAccess({
      organizationId: params.organizationId,
      documentId: doc.id,
      versionNumber: version.versionNumber,
      actorType: 'PORTAL',
      actorId: params.customerId,
      action: 'PORTAL_DOCUMENT_STREAM',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      stream: obj.stream,
      mimeType: version.mimeType,
      fileName: safeFileName,
      sizeBytes: Number(version.fileSizeBytes),
      contentDisposition: `attachment; filename="${safeFileName}"`,
    };
  }
}
