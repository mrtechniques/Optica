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
import { StorageConfigService } from '../storage/storage-config.service';
import { StorageQuotaService } from '../upload/storage-quota.service';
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
    private readonly quotaService: StorageQuotaService,
    private readonly storageConfig: StorageConfigService,
  ) {}

  private buildSecurityFilters(
    ctx: StaffAccessContext,
  ): Prisma.DocumentWhereInput[] {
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

    return securityFilters;
  }

  async getOverview(ctx: StaffAccessContext) {
    const securityFilters = this.buildSecurityFilters(ctx);
    const baseWhere: Prisma.DocumentWhereInput = {
      organizationId: ctx.organizationId,
      AND: securityFilters,
    };

    const [
      statusGroups,
      pendingUploadSessionsCount,
      usage,
      effectiveQuota,
      purgeRequestsPendingCount,
      purgeTasksActiveCount,
    ] = await Promise.all([
      this.prisma.document.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: { _all: true },
      }),
      this.prisma.documentUploadSession.count({
        where: {
          organizationId: ctx.organizationId,
          status: { in: ['RESERVED', 'UPLOADING'] },
        },
      }),
      this.prisma.documentStorageUsage.findUnique({
        where: { organizationId: ctx.organizationId },
      }),
      this.quotaService.resolveEffectiveQuota(ctx.organizationId),
      this.prisma.documentPurgeRequest.count({
        where: { organizationId: ctx.organizationId, status: 'REQUESTED' },
      }),
      this.prisma.documentPurgeTask.count({
        where: {
          organizationId: ctx.organizationId,
          status: {
            in: [
              'PENDING',
              'CLAIMED',
              'IN_PROGRESS',
              'PARTIALLY_COMPLETED',
              'FAILED_RETRYABLE',
              'UNCERTAIN_STORAGE',
            ],
          },
        },
      }),
    ]);

    const counts: Record<string, number> = {};
    let totalDocuments = 0;
    for (const row of statusGroups) {
      counts[row.status] = row._count._all;
      totalDocuments += row._count._all;
    }

    const usedBytes = BigInt(usage?.usedBytes ?? 0);
    const reservedBytes = BigInt(usage?.reservedBytes ?? 0);
    const archivedBytes = BigInt(usage?.archivedBytes ?? 0);
    const maxBytes = effectiveQuota.maxBytes;
    const availableBytes =
      maxBytes !== null
        ? maxBytes > usedBytes + reservedBytes
          ? maxBytes - usedBytes - reservedBytes
          : BigInt(0)
        : null;

    return {
      counts: {
        totalDocuments,
        available:
          (counts['AVAILABLE'] ?? 0) + (counts['SCAN_NOT_CONFIGURED'] ?? 0),
        archived: counts['ARCHIVED'] ?? 0,
        deleted: counts['DELETED'] ?? 0,
        deletionPending: counts['DELETION_PENDING'] ?? 0,
        purged: counts['PURGED'] ?? 0,
        quarantined: counts['QUARANTINED'] ?? 0,
        pendingScan: counts['PENDING_SCAN'] ?? 0,
        failed: counts['FAILED'] ?? 0,
        pendingUploadSessions: pendingUploadSessionsCount,
        purgeRequestsPending: purgeRequestsPendingCount,
        purgeTasksActive: purgeTasksActiveCount,
      },
      storage: {
        usedBytes: usedBytes.toString(),
        reservedBytes: reservedBytes.toString(),
        archivedBytes: archivedBytes.toString(),
        fileCount: usage?.fileCount ?? 0,
        isUnlimited: effectiveQuota.isUnlimited,
        maxStorageMb: effectiveQuota.maxStorageMb,
        maxBytes: maxBytes?.toString() ?? null,
        availableBytes: availableBytes?.toString() ?? null,
        quotaSource: effectiveQuota.source,
      },
      health: {
        storageProvider: this.storageConfig.getProviderType(),
        scannerProvider: this.storageConfig.getScannerProvider(),
        purgeExecutionEnabled: this.storageConfig.isPurgeExecutionEnabled(),
        purgeSchedulerEnabled: this.storageConfig.isPurgeSchedulerEnabled(),
      },
    };
  }

  async listDocuments(
    ctx: StaffAccessContext,
    query?: {
      categoryCode?: string;
      status?: string;
      retentionStatus?: string;
      mimeType?: string;
      uploadedById?: string;
      customerId?: string;
      branchId?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      sortBy?: string;
      sortOrder?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const securityFilters = this.buildSecurityFilters(ctx);

    const createdAtFilter: Prisma.DateTimeFilter<'Document'> = {};
    if (query?.dateFrom) {
      const from = new Date(query.dateFrom);
      if (!Number.isNaN(from.getTime())) createdAtFilter.gte = from;
    }
    if (query?.dateTo) {
      const to = new Date(query.dateTo);
      if (!Number.isNaN(to.getTime())) createdAtFilter.lte = to;
    }

    const allowedSortFields = new Set([
      'createdAt',
      'title',
      'fileSizeBytes',
      'status',
    ]);
    const sortField = allowedSortFields.has(query?.sortBy ?? '')
      ? (query!.sortBy as 'createdAt' | 'title' | 'fileSizeBytes' | 'status')
      : 'createdAt';
    const sortDir: Prisma.SortOrder =
      query?.sortOrder === 'asc' ? 'asc' : 'desc';

    const where: Prisma.DocumentWhereInput = {
      organizationId: ctx.organizationId,
      status: query?.status
        ? (query.status as Prisma.EnumDocumentStatusFilter<'Document'>)
        : { notIn: ['DELETED', 'DELETION_PENDING', 'PURGED', 'UPLOADING'] },
      ...(query?.categoryCode
        ? { categoryCode: query.categoryCode.trim().toUpperCase() }
        : {}),
      ...(query?.retentionStatus
        ? {
            retentionStatus:
              query.retentionStatus as Prisma.EnumDocumentRetentionStatusFilter<'Document'>,
          }
        : {}),
      ...(query?.mimeType
        ? { mimeType: { contains: query.mimeType.trim(), mode: 'insensitive' } }
        : {}),
      ...(query?.uploadedById ? { uploadedById: query.uploadedById } : {}),
      ...(query?.customerId ? { customerId: query.customerId } : {}),
      ...(query?.branchId ? { branchId: query.branchId } : {}),
      ...(Object.keys(createdAtFilter).length > 0
        ? { createdAt: createdAtFilter }
        : {}),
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
        orderBy: { [sortField]: sortDir },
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

  private async resolveRetrievableVersion(
    ctx: StaffAccessContext,
    documentId: string,
    versionNumber?: number,
  ) {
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

    return { doc, version };
  }

  async prepareDownload(
    ctx: StaffAccessContext,
    documentId: string,
    versionNumber?: number,
  ): Promise<PreparedDocumentStream> {
    const { doc, version } = await this.resolveRetrievableVersion(
      ctx,
      documentId,
      versionNumber,
    );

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
    const { doc, version } = await this.resolveRetrievableVersion(
      ctx,
      documentId,
      versionNumber,
    );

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
