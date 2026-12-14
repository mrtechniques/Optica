import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  StorageReconciliationIssueCategory,
  StorageReconciliationSeverity,
  StorageReconciliationStatus,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';

export interface IssueCreateInput {
  reportId: string;
  organizationId: string;
  category: StorageReconciliationIssueCategory;
  severity: StorageReconciliationSeverity;
  documentId?: string | null;
  versionNumber?: number | null;
  objectKeyHash?: string | null;
  expectedSizeBytes?: bigint | null;
  actualSizeBytes?: bigint | null;
  expectedChecksum?: string | null;
  actualChecksum?: string | null;
  remediationEligible?: boolean;
  details?: Record<string, unknown>;
}

@Injectable()
export class ReconciliationReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createReport(params: {
    organizationId: string | null;
    provider: string;
    dryRun: boolean;
    initiatedBy?: string;
  }) {
    return this.prisma.storageReconciliationReport.create({
      data: {
        id: randomUUID(),
        organizationId: params.organizationId,
        provider: params.provider,
        status: 'RUNNING',
        dryRun: params.dryRun,
        initiatedBy: params.initiatedBy ?? null,
      },
    });
  }

  async addIssuesBatch(issues: IssueCreateInput[]): Promise<void> {
    if (issues.length === 0) return;
    await this.prisma.storageReconciliationIssue.createMany({
      data: issues.map((i) => ({
        id: randomUUID(),
        reportId: i.reportId,
        organizationId: i.organizationId,
        category: i.category,
        severity: i.severity,
        documentId: i.documentId ?? null,
        versionNumber: i.versionNumber ?? null,
        objectKeyHash: i.objectKeyHash ?? null,
        expectedSizeBytes: i.expectedSizeBytes ?? null,
        actualSizeBytes: i.actualSizeBytes ?? null,
        expectedChecksum: i.expectedChecksum ?? null,
        actualChecksum: i.actualChecksum ?? null,
        remediationEligible: i.remediationEligible ?? false,
        details: (i.details ?? {}) as Prisma.InputJsonValue,
      })),
    });
  }

  async finalizeReport(params: {
    reportId: string;
    status: StorageReconciliationStatus;
    startedAt: Date;
    scannedObjectCount: number;
    scannedDocumentCount: number;
    scannedVersionCount: number;
    orphanedObjectCount: number;
    missingObjectCount: number;
    checksumMismatchCount: number;
    duplicateReferenceCount: number;
    metadataMismatchCount: number;
    unverifiedCount: number;
    errorCount: number;
    summary: Record<string, unknown>;
  }) {
    const completedAt = new Date();
    const durationMs = Math.max(
      0,
      completedAt.getTime() - params.startedAt.getTime(),
    );
    return this.prisma.storageReconciliationReport.update({
      where: { id: params.reportId },
      data: {
        status: params.status,
        completedAt,
        durationMs,
        scannedObjectCount: params.scannedObjectCount,
        scannedDocumentCount: params.scannedDocumentCount,
        scannedVersionCount: params.scannedVersionCount,
        orphanedObjectCount: params.orphanedObjectCount,
        missingObjectCount: params.missingObjectCount,
        checksumMismatchCount: params.checksumMismatchCount,
        duplicateReferenceCount: params.duplicateReferenceCount,
        metadataMismatchCount: params.metadataMismatchCount,
        unverifiedCount: params.unverifiedCount,
        errorCount: params.errorCount,
        summary: params.summary as Prisma.InputJsonValue,
      },
    });
  }

  async isReportCancelled(reportId: string): Promise<boolean> {
    const report = await this.prisma.storageReconciliationReport.findUnique({
      where: { id: reportId },
      select: { status: true },
    });
    return report?.status === 'CANCELLED';
  }

  async cancelOrganizationReport(
    organizationId: string,
    reportId: string,
    actorUserId: string,
  ) {
    const existing = await this.prisma.storageReconciliationReport.findFirst({
      where: { id: reportId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Reconciliation report not found');
    }
    const updated = await this.prisma.storageReconciliationReport.updateMany({
      where: { id: reportId, organizationId, status: 'RUNNING' },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'DOCUMENT_RECONCILIATION_CANCELLED',
      entityType: 'StorageReconciliationReport',
      entityId: reportId,
      metadata: { cancelled: updated.count > 0 },
    });
    return this.getOrganizationReport(organizationId, reportId, actorUserId);
  }

  async listOrganizationReports(organizationId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const [items, total] = await Promise.all([
      this.prisma.storageReconciliationReport.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.storageReconciliationReport.count({
        where: { organizationId },
      }),
    ]);
    return {
      items: items.map((r) => this.sanitizeReconciliationPayload(r)),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  async getOrganizationReport(
    organizationId: string,
    reportId: string,
    actorUserId?: string,
  ) {
    const report = await this.prisma.storageReconciliationReport.findFirst({
      where: { id: reportId, organizationId },
    });
    if (!report) {
      throw new NotFoundException('Reconciliation report not found');
    }
    if (actorUserId) {
      await this.auditService.log({
        organizationId,
        actorUserId,
        action: 'DOCUMENT_RECONCILIATION_REPORT_VIEWED',
        entityType: 'StorageReconciliationReport',
        entityId: reportId,
      });
    }
    return this.sanitizeReconciliationPayload(report);
  }

  async listOrganizationReportIssues(params: {
    organizationId: string;
    reportId: string;
    category?: StorageReconciliationIssueCategory;
    severity?: StorageReconciliationSeverity;
    page?: number;
    limit?: number;
    actorUserId?: string;
  }) {
    const report = await this.prisma.storageReconciliationReport.findFirst({
      where: { id: params.reportId, organizationId: params.organizationId },
      select: { id: true },
    });
    if (!report) {
      throw new NotFoundException('Reconciliation report not found');
    }

    const safePage = Math.max(1, params.page ?? 1);
    const safeLimit = Math.min(100, Math.max(1, params.limit ?? 20));
    const where: Prisma.StorageReconciliationIssueWhereInput = {
      reportId: params.reportId,
      organizationId: params.organizationId,
      ...(params.category ? { category: params.category } : {}),
      ...(params.severity ? { severity: params.severity } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.storageReconciliationIssue.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.storageReconciliationIssue.count({ where }),
    ]);

    if (params.actorUserId) {
      await this.auditService.log({
        organizationId: params.organizationId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_RECONCILIATION_ISSUES_VIEWED',
        entityType: 'StorageReconciliationReport',
        entityId: params.reportId,
        metadata: { category: params.category ?? null, total },
      });
    }

    return {
      items: items.map((i) =>
        this.sanitizeReconciliationPayload({
          ...i,
          expectedSizeBytes:
            i.expectedSizeBytes !== null ? Number(i.expectedSizeBytes) : null,
          actualSizeBytes:
            i.actualSizeBytes !== null ? Number(i.actualSizeBytes) : null,
        }),
      ),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  async getPlatformOverview(page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));

    const [recentReports, totalReports, aggIssues] = await Promise.all([
      this.prisma.storageReconciliationReport.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        select: {
          id: true,
          provider: true,
          status: true,
          dryRun: true,
          startedAt: true,
          completedAt: true,
          durationMs: true,
          scannedObjectCount: true,
          orphanedObjectCount: true,
          missingObjectCount: true,
          checksumMismatchCount: true,
          duplicateReferenceCount: true,
          metadataMismatchCount: true,
          unverifiedCount: true,
          errorCount: true,
        },
      }),
      this.prisma.storageReconciliationReport.count(),
      this.prisma.storageReconciliationReport.aggregate({
        _sum: {
          orphanedObjectCount: true,
          missingObjectCount: true,
          checksumMismatchCount: true,
          duplicateReferenceCount: true,
          metadataMismatchCount: true,
          unverifiedCount: true,
          errorCount: true,
        },
      }),
    ]);

    return {
      totals: {
        reportsCount: totalReports,
        orphanedObjects: aggIssues._sum.orphanedObjectCount ?? 0,
        missingObjects: aggIssues._sum.missingObjectCount ?? 0,
        checksumMismatches: aggIssues._sum.checksumMismatchCount ?? 0,
        duplicateReferences: aggIssues._sum.duplicateReferenceCount ?? 0,
        metadataMismatches: aggIssues._sum.metadataMismatchCount ?? 0,
        unverifiedObjects: aggIssues._sum.unverifiedCount ?? 0,
        errors: aggIssues._sum.errorCount ?? 0,
      },
      items: recentReports,
      total: totalReports,
      page: safePage,
      limit: safeLimit,
    };
  }

  async getPlatformReport(reportId: string) {
    const report = await this.prisma.storageReconciliationReport.findUnique({
      where: { id: reportId },
    });
    if (!report) {
      throw new NotFoundException('Reconciliation report not found');
    }
    return this.sanitizeReconciliationPayload(report);
  }

  async listPlatformReportIssues(params: {
    reportId: string;
    category?: StorageReconciliationIssueCategory;
    severity?: StorageReconciliationSeverity;
    page?: number;
    limit?: number;
  }) {
    await this.getPlatformReport(params.reportId);
    const safePage = Math.max(1, params.page ?? 1);
    const safeLimit = Math.min(100, Math.max(1, params.limit ?? 20));
    const where: Prisma.StorageReconciliationIssueWhereInput = {
      reportId: params.reportId,
      ...(params.category ? { category: params.category } : {}),
      ...(params.severity ? { severity: params.severity } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.storageReconciliationIssue.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.storageReconciliationIssue.count({ where }),
    ]);

    return {
      items: items.map((i) =>
        this.sanitizeReconciliationPayload({
          ...i,
          expectedSizeBytes:
            i.expectedSizeBytes !== null ? Number(i.expectedSizeBytes) : null,
          actualSizeBytes:
            i.actualSizeBytes !== null ? Number(i.actualSizeBytes) : null,
        }),
      ),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  private sanitizeReconciliationPayload<T>(payload: T): T {
    const sensitiveKeys = new Set([
      'storagekey',
      'objectkey',
      'storagepath',
      'rootrealpath',
      'bucket',
      'credentials',
      'accesskeyid',
      'secretaccesskey',
    ]);
    const scrub = (val: unknown): unknown => {
      if (val === null || val === undefined) return val;
      if (val instanceof Date) return val;
      if (Array.isArray(val)) return val.map(scrub);
      if (typeof val === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
          if (sensitiveKeys.has(k.toLowerCase())) continue;
          out[k] = scrub(v);
        }
        return out;
      }
      return val;
    };
    return scrub(payload) as T;
  }
}
