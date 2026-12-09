import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../database/prisma.service';
import type { PlatformRequestUser } from '../../platform/decorators/platform-security.decorators';
import { PlatformAuditService } from '../../platform/platform-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { StorageQuotaService } from '../upload/storage-quota.service';
import {
  QuotaCountersBigInt,
  ReconciliationQuotaService,
} from './reconciliation-quota.service';

export interface QuotaCorrectionPreviewResponse {
  organizationId: string;
  reportId: string;
  calculatedAt: string;
  dryRun: true;
  currentUsedBytes: string;
  expectedUsedBytes: string;
  usedBytesDelta: string;
  currentReservedBytes: string;
  expectedReservedBytes: string;
  reservedBytesDelta: string;
  currentArchivedBytes: string;
  expectedArchivedBytes: string;
  archivedBytesDelta: string;
  currentFileCount: number;
  expectedFileCount: number;
  fileCountDelta: number;
  hasDrift: boolean;
  eligible: boolean;
  blockingConditions: string[];
}

function serializeBigIntCounters(c: QuotaCountersBigInt) {
  return {
    usedBytes: c.usedBytes.toString(),
    reservedBytes: c.reservedBytes.toString(),
    archivedBytes: c.archivedBytes.toString(),
    fileCount: c.fileCount,
  };
}

@Injectable()
export class QuotaCorrectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotaService: StorageQuotaService,
    private readonly reconciliationQuota: ReconciliationQuotaService,
    private readonly storageConfig: StorageConfigService,
    private readonly platformAudit: PlatformAuditService,
  ) {}

  async previewCorrection(params: {
    organizationId: string;
    actor: PlatformRequestUser;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<QuotaCorrectionPreviewResponse> {
    const org = await this.prisma.organization.findUnique({
      where: { id: params.organizationId },
      select: { id: true, status: true },
    });
    if (!org) {
      throw new NotFoundException('Target organization not found');
    }

    const provider = this.storageConfig.getProviderType();

    return this.quotaService.withOrganizationQuotaLock(
      params.organizationId,
      async (tx) => {
        const calc =
          await this.reconciliationQuota.compareOrganizationQuotaBigInt(
            params.organizationId,
            tx,
          );

        const blockingConditions: string[] = [];
        if (calc.expected.archivedBytes > calc.expected.usedBytes) {
          blockingConditions.push('ARCHIVED_BYTES_EXCEEDS_USED_BYTES');
        }

        const reportId = randomUUID();
        const serialized = {
          recorded: serializeBigIntCounters(calc.recorded),
          expected: serializeBigIntCounters(calc.expected),
          drift: serializeBigIntCounters(calc.drift),
          calculatedAt: calc.calculatedAt,
        };

        await tx.storageReconciliationReport.create({
          data: {
            id: reportId,
            organizationId: params.organizationId,
            provider,
            status: 'COMPLETED',
            startedAt: new Date(),
            completedAt: new Date(),
            durationMs: 0,
            dryRun: true,
            initiatedBy: params.actor.id,
            summary: {
              dryRun: true,
              previewQuotaSnapshot: serialized,
              blockingConditions,
            },
          },
        });

        await this.platformAudit.recordWithTransaction(tx, {
          actorAdminId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          action: 'DOCUMENT_QUOTA_CORRECTION_PREVIEW',
          resourceType: 'StorageReconciliationReport',
          resourceId: reportId,
          organizationId: params.organizationId,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: {
            hasDrift: calc.hasDrift,
            ...serialized,
          },
        });

        return {
          organizationId: params.organizationId,
          reportId,
          calculatedAt: calc.calculatedAt,
          dryRun: true,
          currentUsedBytes: calc.recorded.usedBytes.toString(),
          expectedUsedBytes: calc.expected.usedBytes.toString(),
          usedBytesDelta: calc.drift.usedBytes.toString(),
          currentReservedBytes: calc.recorded.reservedBytes.toString(),
          expectedReservedBytes: calc.expected.reservedBytes.toString(),
          reservedBytesDelta: calc.drift.reservedBytes.toString(),
          currentArchivedBytes: calc.recorded.archivedBytes.toString(),
          expectedArchivedBytes: calc.expected.archivedBytes.toString(),
          archivedBytesDelta: calc.drift.archivedBytes.toString(),
          currentFileCount: calc.recorded.fileCount,
          expectedFileCount: calc.expected.fileCount,
          fileCountDelta: calc.drift.fileCount,
          hasDrift: calc.hasDrift,
          eligible: blockingConditions.length === 0,
          blockingConditions,
        };
      },
    );
  }

  async executeCorrection(params: {
    organizationId: string;
    previewReportId: string;
    dryRun?: boolean;
    confirmCorrection?: boolean;
    reason?: string;
    idempotencyKey?: string;
    actor: PlatformRequestUser;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const dryRun = params.dryRun ?? true;
    if (dryRun) {
      return this.previewCorrection({
        organizationId: params.organizationId,
        actor: params.actor,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      });
    }

    if (params.confirmCorrection !== true) {
      await this.platformAudit
        .record({
          actorAdminId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          action: 'DOCUMENT_QUOTA_CORRECTION_REJECTED',
          resourceType: 'StorageQuotaCorrection',
          organizationId: params.organizationId,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: { reason: 'CONFIRMATION_MISSING' },
        })
        .catch(() => undefined);
      throw new BadRequestException(
        'confirmCorrection=true is required to execute quota correction',
      );
    }

    const reason = params.reason?.trim() ?? '';
    if (reason.length < 3) {
      await this.platformAudit
        .record({
          actorAdminId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          action: 'DOCUMENT_QUOTA_CORRECTION_REJECTED',
          resourceType: 'StorageQuotaCorrection',
          organizationId: params.organizationId,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: { reason: 'REASON_MISSING' },
        })
        .catch(() => undefined);
      throw new BadRequestException(
        'A non-empty reason is required for quota correction',
      );
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: params.organizationId },
      select: { id: true },
    });
    if (!org) {
      throw new NotFoundException('Target organization not found');
    }

    const idempotencyKey =
      params.idempotencyKey?.trim() || `preview:${params.previewReportId}`;

    return this.quotaService.withOrganizationQuotaLock(
      params.organizationId,
      async (tx) => {
        const existing = await tx.storageQuotaCorrection.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: params.organizationId,
              idempotencyKey,
            },
          },
        });
        if (existing) {
          return {
            ...existing,
            idempotentReplay: true,
          };
        }

        const previewReport = await tx.storageReconciliationReport.findFirst({
          where: {
            id: params.previewReportId,
            organizationId: params.organizationId,
          },
        });
        if (!previewReport) {
          throw new NotFoundException(
            'Preview report not found for this organization',
          );
        }
        if (previewReport.status !== 'COMPLETED') {
          throw new BadRequestException(
            `Preview report status ${previewReport.status} is not eligible for correction`,
          );
        }

        const summaryObj = (previewReport.summary ?? {}) as {
          previewQuotaSnapshot?: {
            recorded?: {
              usedBytes: string;
              reservedBytes: string;
              archivedBytes: string;
              fileCount: number;
            };
            expected?: {
              usedBytes: string;
              reservedBytes: string;
              archivedBytes: string;
              fileCount: number;
            };
          };
          blockingConditions?: string[];
        };
        const previewRecorded = summaryObj.previewQuotaSnapshot?.recorded;
        const previewExpected = summaryObj.previewQuotaSnapshot?.expected;
        if (!previewExpected) {
          throw new BadRequestException(
            'Report does not contain a valid quota correction preview snapshot',
          );
        }
        if ((summaryObj.blockingConditions ?? []).length > 0) {
          throw new ConflictException(
            'Preview has unresolved blocking conditions',
          );
        }

        const current =
          await this.reconciliationQuota.compareOrganizationQuotaBigInt(
            params.organizationId,
            tx,
          );

        if (
          current.expected.usedBytes.toString() !== previewExpected.usedBytes ||
          current.expected.reservedBytes.toString() !==
            previewExpected.reservedBytes ||
          current.expected.archivedBytes.toString() !==
            previewExpected.archivedBytes ||
          current.expected.fileCount !== previewExpected.fileCount ||
          (previewRecorded &&
            (current.recorded.usedBytes.toString() !==
              previewRecorded.usedBytes ||
              current.recorded.reservedBytes.toString() !==
                previewRecorded.reservedBytes ||
              current.recorded.archivedBytes.toString() !==
                previewRecorded.archivedBytes ||
              current.recorded.fileCount !== previewRecorded.fileCount))
        ) {
          await this.platformAudit.recordWithTransaction(tx, {
            actorAdminId: params.actor.id,
            actorEmail: params.actor.email,
            actorRole: params.actor.role,
            action: 'DOCUMENT_QUOTA_CORRECTION_REJECTED',
            resourceType: 'StorageReconciliationReport',
            resourceId: previewReport.id,
            organizationId: params.organizationId,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
            metadata: { reason: 'STALE_PREVIEW' },
          });
          throw new ConflictException(
            'Stale preview: authoritative quota values changed since preview; generate a new preview',
          );
        }

        const beforeValues = serializeBigIntCounters(current.recorded);
        const expectedValues = serializeBigIntCounters(current.expected);
        const deltas = serializeBigIntCounters(current.drift);

        if (!current.hasDrift) {
          const noopRecord = await tx.storageQuotaCorrection.create({
            data: {
              id: randomUUID(),
              organizationId: params.organizationId,
              previewReportId: previewReport.id,
              idempotencyKey,
              status: 'NO_OP',
              reason,
              initiatedByPlatformAdminId: params.actor.id,
              beforeValues: beforeValues,
              expectedValues: expectedValues,
              afterValues: beforeValues,
              deltas: deltas,
              completedAt: new Date(),
            },
          });
          return {
            ...noopRecord,
            idempotentReplay: false,
          };
        }

        const now = new Date();
        await tx.documentStorageUsage.update({
          where: { organizationId: params.organizationId },
          data: {
            usedBytes: current.expected.usedBytes,
            reservedBytes: current.expected.reservedBytes,
            archivedBytes: current.expected.archivedBytes,
            fileCount: current.expected.fileCount,
            lastReconciledAt: now,
          },
        });

        await this.quotaService.syncSubscriptionSnapshot(
          params.organizationId,
          current.expected.usedBytes,
          tx,
        );

        const correction = await tx.storageQuotaCorrection.create({
          data: {
            id: randomUUID(),
            organizationId: params.organizationId,
            previewReportId: previewReport.id,
            idempotencyKey,
            status: 'COMPLETED',
            reason,
            initiatedByPlatformAdminId: params.actor.id,
            beforeValues: beforeValues,
            expectedValues: expectedValues,
            afterValues: expectedValues,
            deltas: deltas,
            completedAt: now,
          },
        });

        await this.platformAudit.recordWithTransaction(tx, {
          actorAdminId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          action: 'DOCUMENT_QUOTA_CORRECTED',
          resourceType: 'StorageQuotaCorrection',
          resourceId: correction.id,
          organizationId: params.organizationId,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: {
            previewReportId: previewReport.id,
            idempotencyKey,
            reason,
            beforeValues,
            afterValues: expectedValues,
            deltas,
          },
        });

        return {
          ...correction,
          idempotentReplay: false,
        };
      },
    );
  }

  async getCorrection(correctionId: string) {
    const record = await this.prisma.storageQuotaCorrection.findUnique({
      where: { id: correctionId },
    });
    if (!record) {
      throw new NotFoundException('Quota correction record not found');
    }
    return record;
  }
}
