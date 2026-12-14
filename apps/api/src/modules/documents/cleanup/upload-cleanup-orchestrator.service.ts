import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import {
  QUEUE_NAMES,
  RETRY_PROFILES,
} from '../../../infrastructure/queue/queue.constants';
import { buildStableJobId } from '../../../infrastructure/queue/queue-idempotency.util';
import { UploadCleanupAuditService } from './upload-cleanup.audit.service';
import { UploadCleanupClaimService } from './upload-cleanup-claim.service';
import { UploadCleanupRecoveryService } from './upload-cleanup-recovery.service';
import {
  CleanupEligibilitySnapshot,
  DEFAULT_CLEANUP_CLAIM_TTL_MS,
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  MAX_CLEANUP_ATTEMPTS,
  UploadCleanupBatchSummary,
  UploadCleanupJobPayload,
} from './upload-cleanup.types';

@Injectable()
export class UploadCleanupOrchestratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly queueRegistry: QueueRegistryService,
    private readonly claimService: UploadCleanupClaimService,
    private readonly recoveryService: UploadCleanupRecoveryService,
    private readonly cleanupAudit: UploadCleanupAuditService,
  ) {}

  isCleanupEnabled(): boolean {
    return (
      this.configService.get<boolean>('DOCUMENT_UPLOAD_CLEANUP_ENABLED') ===
      true
    );
  }

  isSchedulerEnabled(): boolean {
    return (
      this.configService.get<boolean>(
        'DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED',
      ) === true
    );
  }

  getDefaultBatchSize(): number {
    return (
      this.configService.get<number>('DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE') ??
      100
    );
  }

  getDefaultGracePeriodMinutes(): number {
    return (
      this.configService.get<number>(
        'DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES',
      ) ?? 15
    );
  }

  getIntervalMinutes(): number {
    return (
      this.configService.get<number>(
        'DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES',
      ) ?? 15
    );
  }

  private getCutoff(gracePeriodMinutes?: number): Date {
    const minutes = gracePeriodMinutes ?? this.getDefaultGracePeriodMinutes();
    return new Date(Date.now() - Math.max(0, minutes) * 60_000);
  }

  async inspectEligibility(params?: {
    organizationId?: string;
    gracePeriodMinutes?: number;
  }): Promise<CleanupEligibilitySnapshot> {
    const now = new Date();
    const gracePeriodMinutes =
      params?.gracePeriodMinutes ?? this.getDefaultGracePeriodMinutes();
    const cutoff = this.getCutoff(gracePeriodMinutes);
    const orgFilter = params?.organizationId
      ? { organizationId: params.organizationId }
      : {};

    const [
      eligibleSessions,
      eligibleAttemptsCount,
      cleanupPendingCount,
      staleClaimsCount,
    ] = await Promise.all([
      this.prisma.documentUploadSession.findMany({
        where: {
          ...orgFilter,
          documentId: null,
          cleanupAttemptCount: { lt: MAX_CLEANUP_ATTEMPTS },
          OR: [
            { status: 'RESERVED', expiresAt: { lte: cutoff } },
            { status: 'UPLOADING', leaseExpiresAt: { lte: cutoff } },
            {
              status: { in: ['FAILED', 'CANCELLED', 'EXPIRED'] },
              OR: [
                { cleanupPending: true },
                {
                  quotaCommitted: false,
                  quotaReleased: false,
                  reservedBytes: { gt: BigInt(0) },
                },
              ],
            },
          ],
        },
        select: { reservedBytes: true, status: true },
        take: 500,
      }),
      this.prisma.documentUploadAttempt.count({
        where: {
          ...orgFilter,
          cleanupPending: true,
          status: { in: ['FAILED', 'ABORTED'] },
          startedAt: { lte: cutoff },
          cleanupAttemptCount: { lt: MAX_CLEANUP_ATTEMPTS },
        },
      }),
      this.prisma.documentUploadAttempt.count({
        where: { ...orgFilter, cleanupPending: true },
      }),
      this.prisma.documentUploadSession.count({
        where: {
          ...orgFilter,
          cleanupClaimToken: { not: null },
          cleanupClaimExpiresAt: { lte: now },
        },
      }),
    ]);

    const estimatedReleasableBytes = eligibleSessions
      .filter((s) => s.status === 'RESERVED' || s.status === 'UPLOADING')
      .reduce((acc, s) => acc + Number(s.reservedBytes), 0);

    return {
      cleanupEnabled: this.isCleanupEnabled(),
      schedulerEnabled: this.isSchedulerEnabled(),
      gracePeriodMinutes,
      eligibleSessionsCount: eligibleSessions.length,
      eligibleAttemptsCount,
      cleanupPendingCount,
      staleClaimsCount,
      estimatedReleasableBytes,
      checkedAt: now.toISOString(),
    };
  }

  async runDryRun(params?: {
    organizationId?: string;
    gracePeriodMinutes?: number;
    actorAdminId?: string;
    actorRole?: string;
  }): Promise<UploadCleanupBatchSummary> {
    if (params?.organizationId !== undefined) {
      if (!isUUID(params.organizationId)) {
        throw new BadRequestException('organizationId must be a valid UUID');
      }
      const org = await this.prisma.organization.findUnique({
        where: { id: params.organizationId },
        select: { id: true },
      });
      if (!org) {
        throw new NotFoundException('Target organization not found');
      }
    }

    let supportRequestId: string | null = null;
    if (params?.actorRole === 'PLATFORM_SUPPORT') {
      if (!params.organizationId || !params.actorAdminId) {
        throw new ForbiddenException(
          'PLATFORM_SUPPORT must specify an organization with an approved support request',
        );
      }
      const activeSupport = await this.prisma.platformSupportRequest.findFirst({
        where: {
          requestedById: params.actorAdminId,
          organizationId: params.organizationId,
          status: 'APPROVED',
          approvedAt: { not: null },
          terminatedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!activeSupport) {
        throw new ForbiddenException(
          'PLATFORM_SUPPORT requires an active approved support request for this organization',
        );
      }
      supportRequestId = activeSupport.id;
    }

    const startedAt = new Date().toISOString();
    const snapshot = await this.inspectEligibility(params);

    await this.cleanupAudit.record({
      action: 'CLEANUP_DRY_RUN',
      organizationId: params?.organizationId ?? null,
      actorUserId: params?.actorAdminId ?? null,
      entityType: 'DocumentUploadCleanup',
      metadata: {
        supportRequestId,
        eligibleSessions: snapshot.eligibleSessionsCount,
        eligibleAttempts: snapshot.eligibleAttemptsCount,
        estimatedReleasableBytes: snapshot.estimatedReleasableBytes,
      },
    });

    return {
      dryRun: true,
      eligibleSessions: snapshot.eligibleSessionsCount,
      eligibleAttempts: snapshot.eligibleAttemptsCount,
      claimedSessions: 0,
      claimedAttempts: 0,
      cleanedSessions: 0,
      cleanedAttempts: 0,
      failedCount: 0,
      releasedQuotaBytes: snapshot.estimatedReleasableBytes,
      recoveredClaims: 0,
      skippedProtectedCount: 0,
      startedAt,
      completedAt: new Date().toISOString(),
    };
  }

  async enqueueCleanupBatch(params: {
    organizationId?: string;
    batchSize?: number;
    gracePeriodMinutes?: number;
    requestedByAdminId: string;
  }) {
    if (!this.isCleanupEnabled()) {
      throw new ServiceUnavailableException({
        code: 'UPLOAD_CLEANUP_DISABLED',
        message:
          'Automated upload cleanup is disabled (DOCUMENT_UPLOAD_CLEANUP_ENABLED=false)',
      });
    }

    const payload: UploadCleanupJobPayload = {
      organizationId: params.organizationId,
      batchSize: Math.min(
        500,
        Math.max(1, params.batchSize ?? this.getDefaultBatchSize()),
      ),
      gracePeriodMinutes:
        params.gracePeriodMinutes ?? this.getDefaultGracePeriodMinutes(),
      dryRun: false,
      requestedByAdminId: params.requestedByAdminId,
    };

    const windowBucket = Math.floor(Date.now() / 10_000);
    const jobId = buildStableJobId('upload_cleanup', [
      params.organizationId ?? 'global',
      windowBucket,
    ]);

    const enqueued = await this.queueRegistry.enqueueJob(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
      DOCUMENT_UPLOAD_CLEANUP_JOB,
      payload as unknown as Record<string, unknown>,
      {
        jobId,
        retryProfile: RETRY_PROFILES.STORAGE_OUTAGE,
      },
    );

    await this.cleanupAudit.record({
      action: 'CLEANUP_REQUESTED',
      organizationId: params.organizationId ?? null,
      actorUserId: params.requestedByAdminId,
      entityType: 'DocumentUploadCleanup',
      jobId: enqueued.jobId,
      metadata: {
        batchSize: payload.batchSize,
        gracePeriodMinutes: payload.gracePeriodMinutes,
      },
    });

    return enqueued;
  }

  async executeCleanupBatch(
    payload?: UploadCleanupJobPayload & { jobId?: string; claimTtlMs?: number },
  ): Promise<UploadCleanupBatchSummary> {
    if (payload?.dryRun) {
      return this.runDryRun({
        organizationId: payload.organizationId,
        gracePeriodMinutes: payload.gracePeriodMinutes,
        actorAdminId: payload.requestedByAdminId,
      });
    }

    const startedAt = new Date().toISOString();
    const batchSize = Math.min(
      500,
      Math.max(1, payload?.batchSize ?? this.getDefaultBatchSize()),
    );
    const cutoff = this.getCutoff(payload?.gracePeriodMinutes);
    const claimTtlMs = payload?.claimTtlMs ?? DEFAULT_CLEANUP_CLAIM_TTL_MS;

    await this.cleanupAudit.record({
      action: 'CLEANUP_BATCH_STARTED',
      organizationId: payload?.organizationId ?? null,
      actorUserId: payload?.requestedByAdminId ?? null,
      entityType: 'DocumentUploadCleanup',
      jobId: payload?.jobId,
      metadata: { batchSize },
    });

    const [claimedAttempts, claimedSessions] = await Promise.all([
      this.claimService.claimEligibleAttempts({
        organizationId: payload?.organizationId,
        batchSize,
        cutoff,
        claimTtlMs,
      }),
      this.claimService.claimEligibleSessions({
        organizationId: payload?.organizationId,
        batchSize,
        cutoff,
        claimTtlMs,
      }),
    ]);

    const remainingAttemptIds = new Set(claimedAttempts.map((a) => a.id));
    const remainingSessionIds = new Set(claimedSessions.map((s) => s.id));
    let claimOwnershipLost = false;
    const renewIntervalMs = Math.max(25, Math.floor(claimTtlMs / 3));

    const renewalTimer =
      claimedAttempts.length > 0 || claimedSessions.length > 0
        ? setInterval(() => {
            void this.claimService
              .renewBatchClaims({
                attemptIds: Array.from(remainingAttemptIds),
                attemptClaimToken: claimedAttempts[0]?.cleanupClaimToken,
                sessionIds: Array.from(remainingSessionIds),
                sessionClaimToken: claimedSessions[0]?.cleanupClaimToken,
                ttlMs: claimTtlMs,
              })
              .then((res) => {
                if (
                  (remainingAttemptIds.size > 0 && res.attemptsRenewed === 0) ||
                  (remainingSessionIds.size > 0 && res.sessionsRenewed === 0)
                ) {
                  claimOwnershipLost = true;
                }
              })
              .catch(() => {
                claimOwnershipLost = true;
              });
          }, renewIntervalMs)
        : null;

    let cleanedAttempts = 0;
    let cleanedSessions = 0;
    let failedCount = 0;
    let releasedQuotaBytes = 0;
    let skippedProtectedCount = 0;
    const recoveredClaims =
      claimedAttempts.filter((a) => a.recoveredStaleClaim).length +
      claimedSessions.filter((s) => s.recoveredStaleClaim).length;

    try {
      for (const attempt of claimedAttempts) {
        if (claimOwnershipLost) {
          skippedProtectedCount += 1;
          remainingAttemptIds.delete(attempt.id);
          continue;
        }
        const outcome = await this.recoveryService.recoverClaimedAttempt(
          attempt,
          payload?.jobId,
        );
        remainingAttemptIds.delete(attempt.id);
        if (outcome === 'CLEANED') cleanedAttempts += 1;
        else if (outcome === 'SKIPPED') skippedProtectedCount += 1;
        else failedCount += 1;
      }

      for (const session of claimedSessions) {
        if (claimOwnershipLost) {
          skippedProtectedCount += 1;
          remainingSessionIds.delete(session.id);
          continue;
        }
        const res = await this.recoveryService.recoverClaimedSession(
          session,
          payload?.jobId,
        );
        remainingSessionIds.delete(session.id);
        releasedQuotaBytes += res.releasedBytes;
        if (res.outcome === 'CLEANED') cleanedSessions += 1;
        else if (res.outcome === 'SKIPPED') skippedProtectedCount += 1;
        else failedCount += 1;
      }
    } finally {
      if (renewalTimer) {
        clearInterval(renewalTimer);
      }
    }

    const summary: UploadCleanupBatchSummary = {
      dryRun: false,
      eligibleSessions: claimedSessions.length,
      eligibleAttempts: claimedAttempts.length,
      claimedSessions: claimedSessions.length,
      claimedAttempts: claimedAttempts.length,
      cleanedSessions,
      cleanedAttempts,
      failedCount,
      releasedQuotaBytes,
      recoveredClaims,
      skippedProtectedCount,
      startedAt,
      completedAt: new Date().toISOString(),
      jobId: payload?.jobId,
    };

    await this.cleanupAudit.record({
      action: 'CLEANUP_BATCH_COMPLETED',
      organizationId: payload?.organizationId ?? null,
      actorUserId: payload?.requestedByAdminId ?? null,
      entityType: 'DocumentUploadCleanup',
      jobId: payload?.jobId,
      metadata: summary as unknown as Record<string, unknown>,
    });

    return summary;
  }
}
