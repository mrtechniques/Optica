import {
  Injectable,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { Readable } from 'node:stream';
import { PrismaService } from '../../../database/prisma.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { DocumentStorageService } from '../storage/storage.service';
import { normalizeSafeFileName } from '../validation/file-type-policy';

const SAFE_PREVIEW_MIMES = new Set<string>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

export interface PreparedDocumentStream {
  stream: Readable;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  contentDisposition: string;
  isPreview: boolean;
}

@Injectable()
export class DocumentRetrievalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: DocumentAccessService,
    private readonly storageService: DocumentStorageService,
    private readonly documentAudit: DocumentAuditService,
  ) {}

  async listDocuments(
    ctx: StaffAccessContext,
    query?: {
      categoryCode?: string;
      status?: string;
      branchId?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const hasClinicalPerm = ctx.permissions.includes(
      OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
    );
    const hasAuditView = ctx.permissions.includes(
      OPTICA_PERMISSIONS.DOCUMENTS_AUDIT_VIEW,
    );

    const securityFilters: Prisma.DocumentWhereInput[] = [];

    if (!hasClinicalPerm) {
      securityFilters.push({
        visibility: { not: 'CLINICAL_RESTRICTED' },
        patientId: null,
        prescriptionId: null,
        encounterId: null,
        NOT: { categoryCode: { startsWith: 'CLINICAL' } },
      });
    }

    if (!hasAuditView) {
      securityFilters.push({
        OR: [
          { visibility: { not: 'PRIVATE' } },
          { visibility: 'PRIVATE', uploadedById: ctx.userId },
        ],
      });
    }

    securityFilters.push(
      ctx.branchId
        ? {
            OR: [
              { visibility: { not: 'BRANCH' } },
              { visibility: 'BRANCH', branchId: null },
              { visibility: 'BRANCH', branchId: ctx.branchId },
            ],
          }
        : {
            OR: [
              { visibility: { not: 'BRANCH' } },
              { visibility: 'BRANCH', branchId: null },
            ],
          },
    );

    const where: Prisma.DocumentWhereInput = {
      organizationId: ctx.organizationId,
      status: query?.status
        ? (query.status as Prisma.EnumDocumentStatusFilter<'Document'>)
        : { notIn: ['DELETED', 'DELETION_PENDING', 'UPLOADING'] },
      ...(query?.categoryCode
        ? { categoryCode: query.categoryCode.trim().toUpperCase() }
        : {}),
      ...(query?.branchId ? { branchId: query.branchId } : {}),
      ...(query?.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              {
                documentNumber: { contains: query.search, mode: 'insensitive' },
              },
              {
                originalFileName: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      AND: securityFilters,
    };

    const [items, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.document.count({ where }),
    ]);

    return {
      items: items.map((d) => this.accessService.sanitizeDocumentMetadata(d)),
      total,
      page,
      limit,
    };
  }

  async getDocumentMetadata(ctx: StaffAccessContext, documentId: string) {
    const doc = await this.accessService.getAuthorizedDocument(ctx, documentId);
    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: doc.currentVersionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'METADATA_VIEW',
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
    return this.accessService.sanitizeDocumentMetadata(doc);
  }

  async prepareDownload(
    ctx: StaffAccessContext,
    documentId: string,
    versionNumber?: number,
  ): Promise<PreparedDocumentStream> {
    const doc = await this.accessService.getAuthorizedDocument(ctx, documentId);

    const targetVersionNumber = versionNumber ?? doc.currentVersionNumber;
    const version = await this.prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: doc.id,
          versionNumber: targetVersionNumber,
        },
      },
    });

    if (!version) {
      throw new NotFoundException(
        `Document version ${targetVersionNumber} not found`,
      );
    }

    await this.accessService.assertVersionRetrievable(doc, version, {
      actorType: 'STAFF',
      actorId: ctx.userId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    const obj = await this.storageService.getObject(version.storageKey);
    const { safeFileName } = normalizeSafeFileName(version.originalFileName);

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: version.versionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action:
        versionNumber !== undefined
          ? 'HISTORICAL_VERSION_DOWNLOAD'
          : 'DOWNLOAD',
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      stream: obj.stream,
      mimeType: version.mimeType,
      fileName: safeFileName,
      sizeBytes: Number(version.fileSizeBytes),
      contentDisposition: `attachment; filename="${safeFileName}"`,
      isPreview: false,
    };
  }

  async preparePreview(
    ctx: StaffAccessContext,
    documentId: string,
    versionNumber?: number,
  ): Promise<PreparedDocumentStream> {
    const doc = await this.accessService.getAuthorizedDocument(ctx, documentId);

    const targetVersionNumber = versionNumber ?? doc.currentVersionNumber;
    const version = await this.prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: doc.id,
          versionNumber: targetVersionNumber,
        },
      },
    });

    if (!version) {
      throw new NotFoundException(
        `Document version ${targetVersionNumber} not found`,
      );
    }

    if (!SAFE_PREVIEW_MIMES.has(version.mimeType.toLowerCase())) {
      throw new UnsupportedMediaTypeException(
        `Safe inline preview is not supported for MIME type ${version.mimeType}; download the file or configure a document conversion service.`,
      );
    }

    const obj = await this.storageService.getObject(version.storageKey);
    const { safeFileName } = normalizeSafeFileName(version.originalFileName);

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: version.versionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'PREVIEW',
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      stream: obj.stream,
      mimeType: version.mimeType,
      fileName: safeFileName,
      sizeBytes: Number(version.fileSizeBytes),
      contentDisposition: `inline; filename="${safeFileName}"`,
      isPreview: true,
    };
  }
}
