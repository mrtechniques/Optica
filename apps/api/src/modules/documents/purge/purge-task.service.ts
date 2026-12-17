import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../database/prisma.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import {
  StorageObjectNotFoundError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from '../storage/storage-errors';
import { StorageConfigService } from '../storage/storage-config.service';
import { DocumentStorageService } from '../storage/storage.service';
import { StorageQuotaService } from '../upload/storage-quota.service';
import { PurgeEligibilityService } from './purge-eligibility.service';

export interface PurgeExecutionBatchResult {
  executed: boolean;
  disabledReason?: string;
  claimedCount: number;
  completedCount: number;
  blockedCount: number;
  retryableCount: number;
  uncertainCount: number;
}

@Injectable()
export class PurgeTaskService {
  private readonly logger = new Logger(PurgeTaskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: PurgeEligibilityService,
    private readonly legalHoldService: LegalHoldService,
    private readonly documentAudit: DocumentAuditService,
    private readonly quotaService: StorageQuotaService,
    private readonly storageService: DocumentStorageService,
    private readonly storageConfig: StorageConfigService,
  ) {}

  private isObjectMissingError(err: unknown): boolean {
    if (err instanceof StorageObjectNotFoundError) return true;
    const msg = err instanceof Error ? err.message : String(err);
    return /NoSuchKey|NotFound|ENOENT|404/i.test(msg);
  }

  private isUncertainStorageError(err: unknown): boolean {
    if (err instanceof StorageTimeoutError) return true;
    const msg = err instanceof Error ? err.message : String(err);
    return /timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNABORTED|aborted|socket hang up/i.test(
      msg,
    );
  }

  private isRetryableProviderError(err: unknown): boolean {
    if (err instanceof StorageProviderUnavailableError) return true;
    const msg = err instanceof Error ? err.message : String(err);
    return /unavailable|503|500|502|504|ECONNREFUSED|ENOTFOUND/i.test(msg);
  }

  async createTaskForApprovedRequest(
    organizationId: string,
    requestId: string,
    options?: { actorUserId?: string; gracePeriodMs?: number },
  ) {
    const now = new Date();
    const graceMs =
      options?.gracePeriodMs ?? this.storageConfig.getPurgeGracePeriodMs();
    const gracePeriodEndsAt = new Date(now.getTime() + graceMs);

    return this.prisma.$transaction(async (tx) => {
      const reqPeek = await tx.documentPurgeRequest.findFirst({
        where: { id: requestId, organizationId },
      });
      if (!reqPeek) {
        throw new NotFoundException('Purge request not found in organization');
      }

      const docPeek = await tx.document.findFirst({
        where: { id: reqPeek.documentId, organizationId },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          patientId: true,
          salesInvoiceId: true,
        },
      });
      if (!docPeek) {
        throw new NotFoundException('Document not found in organization');
      }

      // Canonical lock order: Scope advisory locks -> PurgeRequest FOR UPDATE -> Document FOR UPDATE
      await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);
      await tx.$queryRaw`
        SELECT id FROM document_purge_requests
        WHERE id = ${requestId}::uuid AND organization_id = ${organizationId}::uuid
        FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM documents
        WHERE id = ${reqPeek.documentId}::uuid AND organization_id = ${organizationId}::uuid
        FOR UPDATE
      `;

      const existingTask = await tx.documentPurgeTask.findUnique({
        where: { purgeRequestId: requestId },
        include: { versions: true },
      });
      if (existingTask) {
        return existingTask;
      }

      const currentReq = await tx.documentPurgeRequest.findFirstOrThrow({
        where: { id: requestId, organizationId },
      });
      if (currentReq.status !== 'APPROVED') {
        throw new ConflictException(
          `Purge request is in status ${currentReq.status}; only APPROVED requests can create purge tasks`,
        );
      }

      if (currentReq.expiresAt <= now) {
        await tx.documentPurgeRequest.update({
          where: { id: currentReq.id },
          data: { status: 'EXPIRED' },
        });
        await tx.document.updateMany({
          where: {
            id: currentReq.documentId,
            organizationId,
            status: 'DELETION_PENDING',
          },
          data: { status: 'DELETED' },
        });
        await this.documentAudit.recordAccess(
          {
            organizationId,
            documentId: currentReq.documentId,
            actorType: 'SYSTEM',
            actorId: options?.actorUserId,
            action: 'PURGE_REQUEST_EXPIRED',
            reason: 'Approved purge request expired before task creation',
            metadata: { purgeRequestId: currentReq.id },
          },
          tx,
        );
        throw new ConflictException(
          'Purge request has expired before purge task creation',
        );
      }

      const eligibility = await this.eligibilityService.evaluateEligibilityInTx(
        tx,
        organizationId,
        currentReq.documentId,
        { allowedDocumentStatuses: ['DELETION_PENDING'] },
      );
      if (!eligibility.eligible) {
        const failReason = eligibility.reasons.join('; ');
        await this.documentAudit.recordAccess(
          {
            organizationId,
            documentId: currentReq.documentId,
            actorType: options?.actorUserId ? 'STAFF' : 'SYSTEM',
            actorId: options?.actorUserId,
            action: 'PURGE_ELIGIBILITY_FAILED',
            reason: failReason.slice(0, 500),
            metadata: {
              stage: 'TASK_CREATE',
              purgeRequestId: currentReq.id,
              reasons: eligibility.reasons,
            },
          },
          tx,
        );
        throw new ConflictException(failReason);
      }

      const versions = await tx.documentVersion.findMany({
        where: { documentId: currentReq.documentId, purgedAt: null },
        orderBy: { versionNumber: 'asc' },
      });

      const taskId = randomUUID();
      await tx.documentPurgeTask.create({
        data: {
          id: taskId,
          organizationId,
          documentId: currentReq.documentId,
          purgeRequestId: currentReq.id,
          status: 'PENDING',
          gracePeriodEndsAt,
          totalVersions: versions.length,
          completedVersions: 0,
        },
      });

      if (versions.length > 0) {
        await tx.documentPurgeTaskVersion.createMany({
          data: versions.map((v) => ({
            id: randomUUID(),
            purgeTaskId: taskId,
            organizationId,
            documentId: currentReq.documentId,
            documentVersionId: v.id,
            versionNumber: v.versionNumber,
            storageProvider: v.storageProvider,
            storageKey: v.storageKey,
            fileSizeBytes: v.fileSizeBytes,
            attemptKey: `purge-${taskId}-v${v.versionNumber}-${randomUUID().slice(0, 8)}`,
            outcome: 'PENDING',
          })),
        });
      }

      await this.documentAudit.recordAccess(
        {
          organizationId,
          documentId: currentReq.documentId,
          actorType: options?.actorUserId ? 'STAFF' : 'SYSTEM',
          actorId: options?.actorUserId,
          action: 'PURGE_TASK_CREATED',
          reason: 'Durable purge task created for approved request',
          metadata: {
            purgeRequestId: currentReq.id,
            purgeTaskId: taskId,
            totalVersions: versions.length,
            gracePeriodEndsAt: gracePeriodEndsAt.toISOString(),
          },
        },
        tx,
      );

      return tx.documentPurgeTask.findUniqueOrThrow({
        where: { id: taskId },
        include: { versions: true },
      });
    });
  }

  async claimTaskById(
    taskId: string,
    workerId: string,
  ): Promise<{
    id: string;
    organizationId: string;
    claimToken: string;
  } | null> {
    const now = new Date();
    const leaseMs = this.storageConfig.getPurgeClaimLeaseMs();
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    const claimToken = randomUUID();

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; organization_id: string }>
      >`
        SELECT id, organization_id
        FROM document_purge_tasks
        WHERE id = ${taskId}::uuid
          AND grace_period_ends_at <= ${now}
          AND (next_retry_at IS NULL OR next_retry_at <= ${now})
          AND (
            status IN ('PENDING', 'FAILED_RETRYABLE', 'PARTIALLY_COMPLETED')
            OR (status IN ('CLAIMED', 'IN_PROGRESS') AND lease_expires_at <= ${now})
          )
        FOR UPDATE SKIP LOCKED
      `;

      if (rows.length === 0) {
        return null;
      }

      const row = rows[0];
      await tx.documentPurgeTask.update({
        where: { id: row.id },
        data: {
          status: 'CLAIMED',
          claimToken,
          claimedByWorker: workerId,
          claimedAt: now,
          leaseExpiresAt,
          attemptCount: { increment: 1 },
        },
      });

      const task = await tx.documentPurgeTask.findUniqueOrThrow({
        where: { id: row.id },
        select: { documentId: true, attemptCount: true },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId: row.organization_id,
          documentId: task.documentId,
          actorType: 'SYSTEM',
          action: 'PURGE_TASK_CLAIMED',
          reason: `Purge task claimed by ${workerId}`,
          metadata: {
            purgeTaskId: row.id,
            attemptCount: task.attemptCount,
            leaseExpiresAt: leaseExpiresAt.toISOString(),
          },
        },
        tx,
      );

      return { id: row.id, organizationId: row.organization_id, claimToken };
    });
  }

  async claimNextEligibleTasks(
    limit: number,
    workerId: string,
  ): Promise<
    Array<{ id: string; organizationId: string; claimToken: string }>
  > {
    const now = new Date();
    const candidates = await this.prisma.documentPurgeTask.findMany({
      where: {
        gracePeriodEndsAt: { lte: now },
        AND: [
          { OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }] },
          {
            OR: [
              {
                status: {
                  in: ['PENDING', 'FAILED_RETRYABLE', 'PARTIALLY_COMPLETED'],
                },
              },
              {
                status: { in: ['CLAIMED', 'IN_PROGRESS'] },
                leaseExpiresAt: { lte: now },
              },
            ],
          },
        ],
      },
      orderBy: { gracePeriodEndsAt: 'asc' },
      take: limit,
      select: { id: true },
    });

    const claimed: Array<{
      id: string;
      organizationId: string;
      claimToken: string;
    }> = [];
    for (const c of candidates) {
      const res = await this.claimTaskById(c.id, workerId);
      if (res) claimed.push(res);
    }
    return claimed;
  }

  async renewLease(taskId: string, claimToken: string): Promise<boolean> {
    const now = new Date();
    const leaseExpiresAt = new Date(
      now.getTime() + this.storageConfig.getPurgeClaimLeaseMs(),
    );
    const updated = await this.prisma.documentPurgeTask.updateMany({
      where: {
        id: taskId,
        claimToken,
        status: { in: ['CLAIMED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED'] },
        leaseExpiresAt: { gt: now },
      },
      data: { leaseExpiresAt },
    });
    return updated.count === 1;
  }

  async executeClaimedTask(
    taskId: string,
    claimToken: string,
    signal?: AbortSignal,
  ): Promise<
    | 'COMPLETED'
    | 'BLOCKED'
    | 'FAILED_RETRYABLE'
    | 'UNCERTAIN_STORAGE'
    | 'LEASE_LOST'
  > {
    if (signal?.aborted) {
      return 'LEASE_LOST';
    }

    // 1. Pre-execution revalidation inside short DB transaction
    const preCheck = await this.prisma.$transaction(async (tx) => {
      const task = await tx.documentPurgeTask.findUnique({
        where: { id: taskId },
        include: { purgeRequest: true },
      });
      if (
        !task ||
        task.claimToken !== claimToken ||
        !task.leaseExpiresAt ||
        task.leaseExpiresAt <= new Date()
      ) {
        return { state: 'LEASE_LOST' as const };
      }

      if (task.purgeRequest.status !== 'APPROVED') {
        await tx.documentPurgeTask.updateMany({
          where: { id: taskId, claimToken },
          data: {
            status: 'CANCELLED',
            cancelledAt: new Date(),
            claimToken: null,
            leaseExpiresAt: null,
            blockedReason: `Request status is ${task.purgeRequest.status}`,
          },
        });
        return { state: 'BLOCKED' as const };
      }

      if (task.purgeRequest.expiresAt <= new Date()) {
        await tx.documentPurgeRequest.update({
          where: { id: task.purgeRequest.id },
          data: { status: 'EXPIRED' },
        });
        await tx.documentPurgeTask.updateMany({
          where: { id: taskId, claimToken },
          data: {
            status: 'BLOCKED',
            claimToken: null,
            leaseExpiresAt: null,
            blockedReason: 'Purge request expired prior to execution',
          },
        });
        await tx.document.updateMany({
          where: {
            id: task.documentId,
            organizationId: task.organizationId,
            status: 'DELETION_PENDING',
          },
          data: { status: 'DELETED' },
        });
        await this.documentAudit.recordAccess(
          {
            organizationId: task.organizationId,
            documentId: task.documentId,
            actorType: 'SYSTEM',
            action: 'PURGE_REQUEST_EXPIRED',
            reason: 'Purge request expired before task execution',
            metadata: {
              purgeTaskId: taskId,
              purgeRequestId: task.purgeRequestId,
            },
          },
          tx,
        );
        return { state: 'BLOCKED' as const };
      }

      const docPeek = await tx.document.findFirst({
        where: { id: task.documentId, organizationId: task.organizationId },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          patientId: true,
          salesInvoiceId: true,
        },
      });
      if (!docPeek) {
        return { state: 'BLOCKED' as const };
      }

      await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);
      const eligibility = await this.eligibilityService.evaluateEligibilityInTx(
        tx,
        task.organizationId,
        task.documentId,
        {
          allowedDocumentStatuses: ['DELETION_PENDING'],
          excludeTaskId: taskId,
        },
      );

      if (!eligibility.eligible) {
        const reason = eligibility.reasons.join('; ').slice(0, 500);
        await tx.documentPurgeTask.updateMany({
          where: { id: taskId, claimToken },
          data: {
            status: 'BLOCKED',
            blockedReason: reason,
            claimToken: null,
            leaseExpiresAt: null,
          },
        });
        await this.documentAudit.recordAccess(
          {
            organizationId: task.organizationId,
            documentId: task.documentId,
            actorType: 'SYSTEM',
            action: 'PURGE_ELIGIBILITY_FAILED',
            reason,
            metadata: {
              stage: 'EXECUTE',
              purgeTaskId: taskId,
              reasons: eligibility.reasons,
            },
          },
          tx,
        );
        return { state: 'BLOCKED' as const };
      }

      await tx.documentPurgeTask.updateMany({
        where: { id: taskId, claimToken },
        data: { status: 'IN_PROGRESS' },
      });

      const pendingVersions = await tx.documentPurgeTaskVersion.findMany({
        where: {
          purgeTaskId: taskId,
          outcome: { in: ['PENDING', 'FAILED_RETRYABLE', 'UNCERTAIN_OUTCOME'] },
        },
        orderBy: { versionNumber: 'asc' },
      });

      return {
        state: 'READY' as const,
        organizationId: task.organizationId,
        documentId: task.documentId,
        attemptCount: task.attemptCount,
        maxAttempts: task.maxAttempts,
        pendingVersions,
      };
    });

    if (preCheck.state !== 'READY') {
      return preCheck.state;
    }

    // 2. Per-version physical deletion outside long-running DB transactions
    for (const tv of preCheck.pendingVersions) {
      if (signal?.aborted) {
        return 'LEASE_LOST';
      }
      const leaseOk = await this.renewLease(taskId, claimToken);
      if (!leaseOk) {
        return 'LEASE_LOST';
      }

      const refCheck = await this.prisma.$transaction(async (tx) => {
        const taskNow = await tx.documentPurgeTask.findUnique({
          where: { id: taskId },
          select: { claimToken: true, leaseExpiresAt: true },
        });
        if (
          !taskNow ||
          taskNow.claimToken !== claimToken ||
          !taskNow.leaseExpiresAt ||
          taskNow.leaseExpiresAt <= new Date()
        ) {
          return { leaseLost: true as const };
        }

        const [
          otherVersionCount,
          otherDocCount,
          activeSessionCount,
          activeReservationCount,
          activeAttemptCount,
        ] = await Promise.all([
          tx.documentVersion.count({
            where: {
              documentId: { not: preCheck.documentId },
              storageKey: tv.storageKey,
              purgedAt: null,
            },
          }),
          tx.document.count({
            where: {
              id: { not: preCheck.documentId },
              storageKey: tv.storageKey,
              status: { not: 'PURGED' },
            },
          }),
          tx.documentUploadSession.count({
            where: {
              organizationId: preCheck.organizationId,
              status: { in: ['RESERVED', 'UPLOADING'] },
              attempts: { some: { storageKey: tv.storageKey } },
            },
          }),
          tx.documentStorageReservation.count({
            where: {
              organizationId: preCheck.organizationId,
              attemptStorageKey: tv.storageKey,
              status: { in: ['RESERVED', 'IN_PROGRESS'] },
            },
          }),
          tx.documentUploadAttempt.count({
            where: {
              organizationId: preCheck.organizationId,
              storageKey: tv.storageKey,
              OR: [
                { status: { in: ['IN_PROGRESS', 'STARTED'] } },
                {
                  cleanupState: {
                    in: ['PENDING', 'FAILED_RETRYABLE', 'UNCERTAIN_LATE_WRITE'],
                  },
                },
              ],
            },
          }),
        ]);

        return {
          leaseLost: false as const,
          isShared:
            otherVersionCount > 0 ||
            otherDocCount > 0 ||
            activeSessionCount > 0 ||
            activeReservationCount > 0 ||
            activeAttemptCount > 0,
        };
      });

      if (refCheck.leaseLost) {
        return 'LEASE_LOST';
      }

      const now = new Date();
      if (refCheck.isShared) {
        await this.prisma.$transaction(async (tx) => {
          const updatedTask = await tx.documentPurgeTask.updateMany({
            where: { id: taskId, claimToken },
            data: { completedVersions: { increment: 1 } },
          });
          if (updatedTask.count === 0) return;

          await tx.documentPurgeTaskVersion.update({
            where: { id: tv.id },
            data: {
              outcome: 'SKIPPED_SHARED_REFERENCE',
              sharedReferenceDetected: true,
              lastAttemptAt: now,
              completedAt: now,
            },
          });

          await tx.documentVersion.updateMany({
            where: {
              id: tv.documentVersionId,
              documentId: preCheck.documentId,
            },
            data: {
              purgedAt: now,
              purgeOutcome: 'SKIPPED_SHARED_REFERENCE',
              purgeTaskId: taskId,
              storageKey: `PURGED:${tv.documentVersionId}`,
              originalFileName: 'PURGED',
              changeReason: null,
              scanResultMessage: null,
              lastScanError: null,
            },
          });

          await this.documentAudit.recordAccess(
            {
              organizationId: preCheck.organizationId,
              documentId: preCheck.documentId,
              versionNumber: tv.versionNumber,
              actorType: 'SYSTEM',
              action: 'PURGE_VERSION_SKIPPED_SHARED_REF',
              reason:
                'Physical object retained because another live reference exists',
              metadata: { purgeTaskId: taskId, attemptKey: tv.attemptKey },
            },
            tx,
          );
        });
        continue;
      }

      // Physical storage I/O outside transaction
      let alreadyMissing = false;
      try {
        await this.storageService.deleteObject(tv.storageKey);
      } catch (err) {
        if (this.isObjectMissingError(err)) {
          alreadyMissing = true;
        } else if (this.isUncertainStorageError(err)) {
          await this.recordUncertainVersionOutcome(
            taskId,
            claimToken,
            preCheck.organizationId,
            preCheck.documentId,
            tv,
            err instanceof Error ? err.message : String(err),
          );
          return 'UNCERTAIN_STORAGE';
        } else if (this.isRetryableProviderError(err)) {
          await this.recordRetryableVersionFailure(
            taskId,
            claimToken,
            preCheck.organizationId,
            preCheck.documentId,
            preCheck.attemptCount,
            preCheck.maxAttempts,
            tv,
            err instanceof Error ? err.message : String(err),
          );
          return 'FAILED_RETRYABLE';
        } else {
          await this.recordUncertainVersionOutcome(
            taskId,
            claimToken,
            preCheck.organizationId,
            preCheck.documentId,
            tv,
            err instanceof Error ? err.message : String(err),
          );
          return 'UNCERTAIN_STORAGE';
        }
      }

      // Verify physical absence using provider
      try {
        const head = await this.storageService.headObject(tv.storageKey);
        if (head.exists) {
          await this.recordUncertainVersionOutcome(
            taskId,
            claimToken,
            preCheck.organizationId,
            preCheck.documentId,
            tv,
            'Object still reported present after deleteObject',
          );
          return 'UNCERTAIN_STORAGE';
        }
      } catch (err) {
        if (!this.isObjectMissingError(err)) {
          await this.recordUncertainVersionOutcome(
            taskId,
            claimToken,
            preCheck.organizationId,
            preCheck.documentId,
            tv,
            err instanceof Error ? err.message : String(err),
          );
          return 'UNCERTAIN_STORAGE';
        }
      }

      const outcome = alreadyMissing ? 'ALREADY_MISSING' : 'DELETED';
      await this.prisma.$transaction(async (tx) => {
        const updatedTask = await tx.documentPurgeTask.updateMany({
          where: { id: taskId, claimToken },
          data: { completedVersions: { increment: 1 } },
        });
        if (updatedTask.count === 0) return;

        await tx.documentPurgeTaskVersion.update({
          where: { id: tv.id },
          data: {
            outcome,
            providerVerifiedAbsent: true,
            lastAttemptAt: now,
            completedAt: now,
          },
        });

        await tx.documentVersion.updateMany({
          where: { id: tv.documentVersionId, documentId: preCheck.documentId },
          data: {
            purgedAt: now,
            purgeOutcome: outcome,
            purgeTaskId: taskId,
            storageKey: `PURGED:${tv.documentVersionId}`,
            originalFileName: 'PURGED',
            changeReason: null,
            scanResultMessage: null,
            lastScanError: null,
          },
        });

        await this.documentAudit.recordAccess(
          {
            organizationId: preCheck.organizationId,
            documentId: preCheck.documentId,
            versionNumber: tv.versionNumber,
            actorType: 'SYSTEM',
            action: 'PURGE_VERSION_DELETED',
            reason:
              outcome === 'ALREADY_MISSING'
                ? 'Physical object already absent and verified'
                : 'Physical object deleted and absence verified',
            metadata: {
              purgeTaskId: taskId,
              attemptKey: tv.attemptKey,
              outcome,
            },
          },
          tx,
        );
      });
    }

    // 3. Finalization & Quota Release under canonical lock hierarchy:
    // Organization Quota Lock -> Legal Hold Scope Locks -> PurgeTask/Request FOR UPDATE -> Document FOR UPDATE
    return this.finalizePurgeAndReleaseQuota(
      preCheck.organizationId,
      preCheck.documentId,
      taskId,
      claimToken,
    );
  }

  private async recordUncertainVersionOutcome(
    taskId: string,
    claimToken: string,
    organizationId: string,
    documentId: string,
    tv: { id: string; versionNumber: number; attemptKey: string },
    errorMessage: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.documentPurgeTask.updateMany({
        where: { id: taskId, claimToken },
        data: {
          status: 'UNCERTAIN_STORAGE',
          lastErrorCode: 'UNCERTAIN_STORAGE_OUTCOME',
          lastErrorMessage: errorMessage.slice(0, 500),
          nextRetryAt: new Date(now.getTime() + 60_000),
          claimToken: null,
          leaseExpiresAt: null,
        },
      });
      if (claimed.count === 0) return;

      await tx.documentPurgeTaskVersion.update({
        where: { id: tv.id },
        data: {
          outcome: 'UNCERTAIN_OUTCOME',
          lastAttemptAt: now,
          errorMessage: errorMessage.slice(0, 500),
        },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId,
          documentId,
          versionNumber: tv.versionNumber,
          actorType: 'SYSTEM',
          action: 'PURGE_STORAGE_UNCERTAIN',
          reason: errorMessage.slice(0, 500),
          metadata: { purgeTaskId: taskId, attemptKey: tv.attemptKey },
        },
        tx,
      );
    });
  }

  private async recordRetryableVersionFailure(
    taskId: string,
    claimToken: string,
    organizationId: string,
    documentId: string,
    attemptCount: number,
    maxAttempts: number,
    tv: { id: string; versionNumber: number; attemptKey: string },
    errorMessage: string,
  ): Promise<void> {
    const now = new Date();
    const backoffMs = Math.min(
      300_000,
      15_000 * Math.pow(2, Math.max(0, attemptCount - 1)),
    );
    const nextRetryAt =
      attemptCount >= maxAttempts ? null : new Date(now.getTime() + backoffMs);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.documentPurgeTask.updateMany({
        where: { id: taskId, claimToken },
        data: {
          status: attemptCount >= maxAttempts ? 'BLOCKED' : 'FAILED_RETRYABLE',
          lastErrorCode: 'STORAGE_PROVIDER_UNAVAILABLE',
          lastErrorMessage: errorMessage.slice(0, 500),
          blockedReason:
            attemptCount >= maxAttempts
              ? `Exceeded maxAttempts (${maxAttempts}): ${errorMessage.slice(0, 400)}`
              : null,
          nextRetryAt,
          claimToken: null,
          leaseExpiresAt: null,
        },
      });
      if (claimed.count === 0) return;

      await tx.documentPurgeTaskVersion.update({
        where: { id: tv.id },
        data: {
          outcome: 'FAILED_RETRYABLE',
          lastAttemptAt: now,
          errorMessage: errorMessage.slice(0, 500),
        },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId,
          documentId,
          versionNumber: tv.versionNumber,
          actorType: 'SYSTEM',
          action: 'PURGE_TASK_RETRY_SCHEDULED',
          reason: errorMessage.slice(0, 500),
          metadata: {
            purgeTaskId: taskId,
            attemptKey: tv.attemptKey,
            attemptCount,
            nextRetryAt: nextRetryAt?.toISOString() ?? null,
          },
        },
        tx,
      );
    });
  }

  private async finalizePurgeAndReleaseQuota(
    organizationId: string,
    documentId: string,
    taskId: string,
    claimToken: string,
  ): Promise<'COMPLETED' | 'BLOCKED' | 'LEASE_LOST'> {
    const now = new Date();

    return this.quotaService.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const docPeek = await tx.document.findFirst({
          where: { id: documentId, organizationId },
          select: {
            id: true,
            organizationId: true,
            status: true,
            legalHold: true,
            customerId: true,
            patientId: true,
            salesInvoiceId: true,
          },
        });
        if (!docPeek) {
          return 'BLOCKED';
        }

        // Lock Order: Org Quota Row (held) -> Legal Hold Scope Locks -> PurgeTask/Request FOR UPDATE -> Document FOR UPDATE
        await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);

        await tx.$queryRaw`
          SELECT id FROM document_purge_tasks
          WHERE id = ${taskId}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        await tx.$queryRaw`
          SELECT id FROM documents
          WHERE id = ${documentId}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;

        const task = await tx.documentPurgeTask.findUniqueOrThrow({
          where: { id: taskId },
          include: {
            purgeRequest: true,
            versions: true,
          },
        });

        if (
          task.claimToken !== claimToken ||
          !task.leaseExpiresAt ||
          task.leaseExpiresAt <= now
        ) {
          return 'LEASE_LOST';
        }

        const doc = await tx.document.findUniqueOrThrow({
          where: { id: documentId },
          select: {
            id: true,
            status: true,
            legalHold: true,
            customerId: true,
            patientId: true,
            salesInvoiceId: true,
          },
        });

        if (doc.status === 'PURGED' && task.status === 'COMPLETED') {
          return 'COMPLETED';
        }

        const activeHolds =
          await this.legalHoldService.findActiveHoldsForDocumentInTx(tx, {
            id: doc.id,
            organizationId,
            customerId: doc.customerId,
            patientId: doc.patientId,
            salesInvoiceId: doc.salesInvoiceId,
          });
        if (activeHolds.length > 0 || doc.legalHold) {
          await tx.documentPurgeTask.update({
            where: { id: taskId },
            data: {
              status: 'BLOCKED',
              blockedReason: 'Active legal hold detected before finalization',
              claimToken: null,
              leaseExpiresAt: null,
            },
          });
          await this.documentAudit.recordAccess(
            {
              organizationId,
              documentId,
              actorType: 'SYSTEM',
              action: 'PURGE_ELIGIBILITY_FAILED',
              reason: 'Active legal hold detected before finalization',
              metadata: { stage: 'FINALIZE', purgeTaskId: taskId },
            },
            tx,
          );
          return 'BLOCKED';
        }

        const allVersionsResolved = task.versions.every(
          (v) =>
            v.outcome === 'DELETED' ||
            v.outcome === 'ALREADY_MISSING' ||
            v.outcome === 'SKIPPED_SHARED_REFERENCE',
        );
        if (!allVersionsResolved) {
          return 'BLOCKED';
        }

        let releasedBytes = BigInt(0);
        let releasedFileCount = 0;

        if (!task.quotaReleased) {
          const totalVersionBytes = task.versions.reduce(
            (sum, v) => sum + BigInt(v.fileSizeBytes),
            BigInt(0),
          );
          releasedBytes =
            usage.usedBytes >= totalVersionBytes
              ? totalVersionBytes
              : usage.usedBytes;
          releasedFileCount = usage.fileCount > 0 ? 1 : 0;

          await tx.documentStorageUsage.update({
            where: { organizationId },
            data: {
              usedBytes: usage.usedBytes - releasedBytes,
              fileCount: Math.max(0, usage.fileCount - releasedFileCount),
            },
          });
        }

        const receiptSummary = {
          purgeTaskId: taskId,
          purgeRequestId: task.purgeRequestId,
          completedAt: now.toISOString(),
          totalVersions: task.versions.length,
          deletedCount: task.versions.filter((v) => v.outcome === 'DELETED')
            .length,
          alreadyMissingCount: task.versions.filter(
            (v) => v.outcome === 'ALREADY_MISSING',
          ).length,
          sharedRefSkippedCount: task.versions.filter(
            (v) => v.outcome === 'SKIPPED_SHARED_REFERENCE',
          ).length,
          releasedBytes: releasedBytes.toString(),
          releasedFileCount,
        };

        await tx.documentPurgeTask.update({
          where: { id: taskId },
          data: {
            status: 'COMPLETED',
            completedAt: now,
            claimToken: null,
            leaseExpiresAt: null,
            quotaReleased: true,
            quotaReleasedBytes: releasedBytes,
            quotaReleasedArchivedBytes: BigInt(0),
            quotaReleasedFileCount: releasedFileCount,
            quotaReleasedAt: now,
          },
        });

        await tx.document.update({
          where: { id: documentId },
          data: {
            status: 'PURGED',
            purgedAt: now,
            purgedByTaskId: taskId,
            purgeReceiptSummary: receiptSummary,
            title: 'PURGED DOCUMENT',
            description: null,
            originalFileName: 'PURGED',
            storedFileName: 'PURGED',
            storageKey: 'PURGED',
          },
        });

        await this.documentAudit.recordAccess(
          {
            organizationId,
            documentId,
            actorType: 'SYSTEM',
            action: 'PURGE_QUOTA_RELEASED',
            reason: `Released ${releasedBytes.toString()} bytes and ${releasedFileCount} file count`,
            metadata: {
              purgeTaskId: taskId,
              releasedBytes: releasedBytes.toString(),
              releasedFileCount,
            },
          },
          tx,
        );

        await this.documentAudit.recordAccess(
          {
            organizationId,
            documentId,
            actorType: 'SYSTEM',
            action: 'PURGE_COMPLETED',
            reason: 'Document permanently purged and tombstone retained',
            metadata: receiptSummary,
          },
          tx,
        );

        return 'COMPLETED';
      },
    );
  }

  async runBatch(options?: {
    batchSize?: number;
    workerId?: string;
    signal?: AbortSignal;
  }): Promise<PurgeExecutionBatchResult> {
    if (!this.storageConfig.isPurgeExecutionEnabled()) {
      return {
        executed: false,
        disabledReason: 'DOCUMENT_PURGE_EXECUTION_ENABLED is false',
        claimedCount: 0,
        completedCount: 0,
        blockedCount: 0,
        retryableCount: 0,
        uncertainCount: 0,
      };
    }

    const batchSize = Math.min(50, Math.max(1, options?.batchSize ?? 10));
    const workerId = options?.workerId ?? `purge-worker-${process.pid}`;

    const claimed = await this.claimNextEligibleTasks(batchSize, workerId);
    let completedCount = 0;
    let blockedCount = 0;
    let retryableCount = 0;
    let uncertainCount = 0;

    for (const c of claimed) {
      if (options?.signal?.aborted) break;
      const result = await this.executeClaimedTask(
        c.id,
        c.claimToken,
        options?.signal,
      );
      if (result === 'COMPLETED') completedCount++;
      else if (result === 'BLOCKED') blockedCount++;
      else if (result === 'FAILED_RETRYABLE') retryableCount++;
      else if (result === 'UNCERTAIN_STORAGE') uncertainCount++;
    }

    return {
      executed: true,
      claimedCount: claimed.length,
      completedCount,
      blockedCount,
      retryableCount,
      uncertainCount,
    };
  }

  async listPurgeTasks(
    organizationId: string,
    query: {
      status?: string;
      documentId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Prisma.DocumentPurgeTaskWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.documentId ? { documentId: query.documentId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.documentPurgeTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          versions: {
            select: {
              id: true,
              versionNumber: true,
              outcome: true,
              providerVerifiedAbsent: true,
              sharedReferenceDetected: true,
              lastAttemptAt: true,
              completedAt: true,
              errorMessage: true,
            },
          },
        },
      }),
      this.prisma.documentPurgeTask.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async getPurgeTask(organizationId: string, taskId: string) {
    const task = await this.prisma.documentPurgeTask.findFirst({
      where: { id: taskId, organizationId },
      include: {
        versions: {
          select: {
            id: true,
            versionNumber: true,
            outcome: true,
            providerVerifiedAbsent: true,
            sharedReferenceDetected: true,
            lastAttemptAt: true,
            completedAt: true,
            errorMessage: true,
          },
        },
      },
    });
    if (!task) {
      throw new NotFoundException('Purge task not found in organization');
    }
    return task;
  }
}
