import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../database/prisma.service';
import {
  ClaimedUploadAttempt,
  ClaimedUploadSession,
  DEFAULT_CLEANUP_CLAIM_TTL_MS,
  MAX_CLEANUP_ATTEMPTS,
} from './upload-cleanup.types';

@Injectable()
export class UploadCleanupClaimService {
  constructor(private readonly prisma: PrismaService) {}

  async claimEligibleSessions(params: {
    organizationId?: string;
    batchSize: number;
    cutoff: Date;
    claimTtlMs?: number;
  }): Promise<ClaimedUploadSession[]> {
    const claimToken = randomUUID();
    const now = new Date();
    const claimExpiresAt = new Date(
      now.getTime() + (params.claimTtlMs ?? DEFAULT_CLEANUP_CLAIM_TTL_MS),
    );
    const limit = Math.min(500, Math.max(1, params.batchSize));

    return this.prisma.$transaction(async (tx) => {
      const orgCondition = params.organizationId
        ? Prisma.sql`AND s."organization_id" = ${params.organizationId}::uuid`
        : Prisma.empty;

      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          organization_id: string;
          branch_id: string | null;
          storage_key: string;
          reserved_bytes: bigint;
          status: string;
          cleanup_pending: boolean;
          cleanup_attempt_count: number;
          created_by_id: string | null;
          had_stale_claim: boolean;
        }>
      >`
        SELECT
          s."id",
          s."organization_id",
          s."branch_id",
          s."storage_key",
          s."reserved_bytes",
          s."status"::text AS "status",
          s."cleanup_pending",
          s."cleanup_attempt_count",
          s."created_by_id",
          (s."cleanup_claim_token" IS NOT NULL) AS "had_stale_claim"
        FROM "document_upload_sessions" s
        WHERE s."document_id" IS NULL
          ${orgCondition}
          AND s."cleanup_attempt_count" < ${MAX_CLEANUP_ATTEMPTS}
          AND (s."cleanup_claim_token" IS NULL OR s."cleanup_claim_expires_at" <= ${now})
          AND (
            (s."status" = 'RESERVED' AND s."expires_at" <= ${params.cutoff})
            OR (
              s."status" = 'UPLOADING'
              AND s."lease_expires_at" <= ${params.cutoff}
              AND NOT EXISTS (
                SELECT 1
                FROM "document_upload_attempts" a
                WHERE a."upload_session_id" = s."id"
                  AND a."status" = 'ACTIVE'
                  AND a."started_at" > ${params.cutoff}
              )
            )
            OR (
              s."status" IN ('FAILED', 'CANCELLED', 'EXPIRED')
              AND (
                s."cleanup_pending" = true
                OR (
                  s."quota_committed" = false
                  AND s."quota_released" = false
                  AND s."reserved_bytes" > 0
                )
              )
            )
          )
        ORDER BY s."created_at" ASC
        LIMIT ${limit}
        FOR UPDATE OF s SKIP LOCKED
      `;

      if (rows.length === 0) return [];

      const ids = rows.map((r) => r.id);
      await tx.$executeRaw`
        UPDATE "document_upload_sessions"
        SET
          "cleanup_claim_token" = ${claimToken},
          "cleanup_claimed_at" = ${now},
          "cleanup_claim_expires_at" = ${claimExpiresAt},
          "cleanup_attempt_count" = "cleanup_attempt_count" + 1,
          "last_cleanup_attempt_at" = ${now}
        WHERE "id" = ANY(${ids}::uuid[])
      `;

      return rows.map((r) => ({
        id: r.id,
        organizationId: r.organization_id,
        branchId: r.branch_id,
        storageKey: r.storage_key,
        reservedBytes: BigInt(r.reserved_bytes),
        status: r.status,
        cleanupPending: r.cleanup_pending,
        cleanupClaimToken: claimToken,
        cleanupAttemptCount: Number(r.cleanup_attempt_count) + 1,
        createdById: r.created_by_id,
        recoveredStaleClaim: Boolean(r.had_stale_claim),
      }));
    });
  }

  async claimEligibleAttempts(params: {
    organizationId?: string;
    batchSize: number;
    cutoff: Date;
    claimTtlMs?: number;
  }): Promise<ClaimedUploadAttempt[]> {
    const claimToken = randomUUID();
    const now = new Date();
    const claimExpiresAt = new Date(
      now.getTime() + (params.claimTtlMs ?? DEFAULT_CLEANUP_CLAIM_TTL_MS),
    );
    const limit = Math.min(500, Math.max(1, params.batchSize));

    return this.prisma.$transaction(async (tx) => {
      const orgCondition = params.organizationId
        ? Prisma.sql`AND a."organization_id" = ${params.organizationId}::uuid`
        : Prisma.empty;

      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          organization_id: string;
          upload_session_id: string;
          storage_key: string;
          status: string;
          cleanup_pending: boolean;
          io_outcome: string | null;
          io_completed_at: Date | null;
          cleanup_state: string | null;
          cleanup_attempt_count: number;
          had_stale_claim: boolean;
        }>
      >`
        SELECT
          a."id",
          a."organization_id",
          a."upload_session_id",
          a."storage_key",
          a."status",
          a."cleanup_pending",
          a."io_outcome",
          a."io_completed_at",
          a."cleanup_state",
          a."cleanup_attempt_count",
          (a."cleanup_claim_token" IS NOT NULL) AS "had_stale_claim"
        FROM "document_upload_attempts" a
        WHERE (
            a."cleanup_pending" = true
            OR a."cleanup_state" IN ('PENDING_CLEANUP', 'UNCERTAIN_LATE_WRITE', 'FAILED_RETRYABLE')
          )
          ${orgCondition}
          AND a."status" IN ('FAILED', 'ABORTED')
          AND a."started_at" <= ${params.cutoff}
          AND (a."cleanup_retry_eligible_at" IS NULL OR a."cleanup_retry_eligible_at" <= ${now})
          AND (
            a."cleanup_state" = 'UNCERTAIN_LATE_WRITE'
            OR a."cleanup_attempt_count" < ${MAX_CLEANUP_ATTEMPTS}
          )
          AND (a."cleanup_claim_token" IS NULL OR a."cleanup_claim_expires_at" <= ${now})
        ORDER BY a."started_at" ASC
        LIMIT ${limit}
        FOR UPDATE OF a SKIP LOCKED
      `;

      if (rows.length === 0) return [];

      const ids = rows.map((r) => r.id);
      await tx.$executeRaw`
        UPDATE "document_upload_attempts"
        SET
          "cleanup_claim_token" = ${claimToken},
          "cleanup_claimed_at" = ${now},
          "cleanup_claim_expires_at" = ${claimExpiresAt},
          "cleanup_attempt_count" = "cleanup_attempt_count" + 1,
          "last_cleanup_attempt_at" = ${now}
        WHERE "id" = ANY(${ids}::uuid[])
      `;

      return rows.map((r) => ({
        id: r.id,
        organizationId: r.organization_id,
        uploadSessionId: r.upload_session_id,
        storageKey: r.storage_key,
        status: r.status,
        cleanupPending: r.cleanup_pending,
        ioOutcome: r.io_outcome,
        ioCompletedAt: r.io_completed_at,
        cleanupState: r.cleanup_state,
        cleanupClaimToken: claimToken,
        cleanupAttemptCount: Number(r.cleanup_attempt_count) + 1,
        recoveredStaleClaim: Boolean(r.had_stale_claim),
      }));
    });
  }

  async verifyAttemptClaim(
    attemptId: string,
    claimToken: string,
  ): Promise<boolean> {
    const count = await this.prisma.documentUploadAttempt.count({
      where: {
        id: attemptId,
        cleanupClaimToken: claimToken,
        cleanupClaimExpiresAt: { gt: new Date() },
      },
    });
    return count > 0;
  }

  async verifySessionClaim(
    sessionId: string,
    claimToken: string,
  ): Promise<boolean> {
    const count = await this.prisma.documentUploadSession.count({
      where: {
        id: sessionId,
        cleanupClaimToken: claimToken,
        cleanupClaimExpiresAt: { gt: new Date() },
      },
    });
    return count > 0;
  }

  async renewAttemptClaim(
    attemptId: string,
    claimToken: string,
    ttlMs = DEFAULT_CLEANUP_CLAIM_TTL_MS,
  ): Promise<boolean> {
    const now = new Date();
    const res = await this.prisma.documentUploadAttempt.updateMany({
      where: {
        id: attemptId,
        cleanupClaimToken: claimToken,
        cleanupClaimExpiresAt: { gt: now },
      },
      data: {
        cleanupClaimExpiresAt: new Date(now.getTime() + ttlMs),
      },
    });
    return res.count > 0;
  }

  async renewSessionClaim(
    sessionId: string,
    claimToken: string,
    ttlMs = DEFAULT_CLEANUP_CLAIM_TTL_MS,
  ): Promise<boolean> {
    const now = new Date();
    const res = await this.prisma.documentUploadSession.updateMany({
      where: {
        id: sessionId,
        cleanupClaimToken: claimToken,
        cleanupClaimExpiresAt: { gt: now },
      },
      data: {
        cleanupClaimExpiresAt: new Date(now.getTime() + ttlMs),
      },
    });
    return res.count > 0;
  }

  async renewBatchClaims(params: {
    sessionIds: string[];
    sessionClaimToken?: string;
    attemptIds: string[];
    attemptClaimToken?: string;
    ttlMs?: number;
  }): Promise<{ sessionsRenewed: number; attemptsRenewed: number }> {
    const now = new Date();
    const newExpiry = new Date(
      now.getTime() + (params.ttlMs ?? DEFAULT_CLEANUP_CLAIM_TTL_MS),
    );
    const [sessRes, attRes] = await Promise.all([
      params.sessionIds.length > 0 && params.sessionClaimToken
        ? this.prisma.documentUploadSession.updateMany({
            where: {
              id: { in: params.sessionIds },
              cleanupClaimToken: params.sessionClaimToken,
              cleanupClaimExpiresAt: { gt: now },
            },
            data: { cleanupClaimExpiresAt: newExpiry },
          })
        : Promise.resolve({ count: 0 }),
      params.attemptIds.length > 0 && params.attemptClaimToken
        ? this.prisma.documentUploadAttempt.updateMany({
            where: {
              id: { in: params.attemptIds },
              cleanupClaimToken: params.attemptClaimToken,
              cleanupClaimExpiresAt: { gt: now },
            },
            data: { cleanupClaimExpiresAt: newExpiry },
          })
        : Promise.resolve({ count: 0 }),
    ]);

    return {
      sessionsRenewed: sessRes.count,
      attemptsRenewed: attRes.count,
    };
  }

  async finalizeAttemptSuccess(params: {
    attemptId: string;
    claimToken: string;
    newStatus: 'CLEANED' | 'FAILED' | 'ABORTED';
    cleanupState?: 'CLEANED' | 'PROTECTED_BY_VERSION';
    resultMessage?: string;
  }): Promise<boolean> {
    const now = new Date();
    const res = await this.prisma.documentUploadAttempt.updateMany({
      where: {
        id: params.attemptId,
        cleanupClaimToken: params.claimToken,
      },
      data: {
        status: params.newStatus,
        cleanupPending: false,
        cleanupState: params.cleanupState ?? 'CLEANED',
        cleanupCompletedAt: now,
        cleanupRetryEligibleAt: null,
        lastCleanupResult: params.resultMessage ?? params.newStatus,
        cleanupClaimToken: null,
        cleanupClaimedAt: null,
        cleanupClaimExpiresAt: null,
        lastCleanupError: null,
      },
    });
    return res.count > 0;
  }

  async retainUncertainAttempt(params: {
    attemptId: string;
    claimToken: string;
    resultMessage: string;
    retryDelayMs?: number;
  }): Promise<boolean> {
    const nextRetry = new Date(Date.now() + (params.retryDelayMs ?? 60_000));
    const res = await this.prisma.documentUploadAttempt.updateMany({
      where: {
        id: params.attemptId,
        cleanupClaimToken: params.claimToken,
      },
      data: {
        cleanupPending: true,
        cleanupState: 'UNCERTAIN_LATE_WRITE',
        cleanupRetryEligibleAt: nextRetry,
        lastCleanupResult: params.resultMessage.slice(0, 480),
        cleanupClaimToken: null,
        cleanupClaimedAt: null,
        cleanupClaimExpiresAt: null,
      },
    });
    return res.count > 0;
  }

  async recordAttemptFailure(params: {
    attemptId: string;
    claimToken: string;
    errorMessage: string;
    retryDelayMs?: number;
  }): Promise<boolean> {
    const nextRetry =
      params.retryDelayMs && params.retryDelayMs > 0
        ? new Date(Date.now() + params.retryDelayMs)
        : null;
    const res = await this.prisma.documentUploadAttempt.updateMany({
      where: {
        id: params.attemptId,
        cleanupClaimToken: params.claimToken,
      },
      data: {
        cleanupPending: true,
        cleanupState: 'FAILED_RETRYABLE',
        cleanupRetryEligibleAt: nextRetry,
        lastCleanupResult: params.errorMessage.slice(0, 480),
        cleanupClaimToken: null,
        cleanupClaimedAt: null,
        cleanupClaimExpiresAt: null,
        lastCleanupError: params.errorMessage.slice(0, 480),
      },
    });
    return res.count > 0;
  }

  async finalizeSessionSuccess(
    params: {
      sessionId: string;
      claimToken: string;
      markExpired: boolean;
    },
    externalTx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = externalTx ?? this.prisma;
    const res = await client.documentUploadSession.updateMany({
      where: {
        id: params.sessionId,
        cleanupClaimToken: params.claimToken,
        documentId: null,
      },
      data: {
        ...(params.markExpired
          ? {
              status: 'EXPIRED',
              leaseOwnerToken: null,
              leaseExpiresAt: null,
            }
          : {}),
        cleanupPending: false,
        cleanupClaimToken: null,
        cleanupClaimedAt: null,
        cleanupClaimExpiresAt: null,
        lastCleanupError: null,
      },
    });
    return res.count > 0;
  }

  async releaseSessionClaimWithoutPenalty(params: {
    sessionId: string;
    claimToken: string;
    note?: string;
  }): Promise<boolean> {
    const count = await this.prisma.$executeRaw`
      UPDATE "document_upload_sessions"
      SET
        "cleanup_claim_token" = NULL,
        "cleanup_claimed_at" = NULL,
        "cleanup_claim_expires_at" = NULL,
        "cleanup_attempt_count" = GREATEST(0, "cleanup_attempt_count" - 1),
        "last_cleanup_error" = ${params.note ? params.note.slice(0, 480) : null}
      WHERE "id" = ${params.sessionId}::uuid
        AND "cleanup_claim_token" = ${params.claimToken}
    `;
    return Number(count) > 0;
  }

  async recordSessionFailure(params: {
    sessionId: string;
    claimToken: string;
    markExpired: boolean;
    errorMessage: string;
  }): Promise<boolean> {
    const res = await this.prisma.documentUploadSession.updateMany({
      where: {
        id: params.sessionId,
        cleanupClaimToken: params.claimToken,
      },
      data: {
        ...(params.markExpired
          ? {
              status: 'EXPIRED',
              leaseOwnerToken: null,
              leaseExpiresAt: null,
            }
          : {}),
        cleanupPending: true,
        cleanupClaimToken: null,
        cleanupClaimedAt: null,
        cleanupClaimExpiresAt: null,
        lastCleanupError: params.errorMessage.slice(0, 480),
      },
    });
    return res.count > 0;
  }
}
