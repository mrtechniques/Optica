import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { StorageKeyService } from '../storage/storage-key.service';
import { DocumentStorageService } from '../storage/storage.service';
import { DEFINITIVE_STORAGE_IO_OUTCOMES } from '../storage/storage-io-outcome.util';
import { StorageQuotaService } from '../upload/storage-quota.service';
import { UploadCleanupAuditService } from './upload-cleanup.audit.service';
import { UploadCleanupClaimService } from './upload-cleanup-claim.service';
import type {
  ClaimedUploadAttempt,
  ClaimedUploadSession,
} from './upload-cleanup.types';

@Injectable()
export class UploadCleanupRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: DocumentStorageService,
    private readonly keyService: StorageKeyService,
    private readonly quotaService: StorageQuotaService,
    private readonly claimService: UploadCleanupClaimService,
    private readonly cleanupAudit: UploadCleanupAuditService,
  ) {}

  private async isStorageKeyProtected(
    organizationId: string,
    storageKey: string,
    excludeSessionId?: string,
    excludeAttemptId?: string,
  ): Promise<boolean> {
    const [docCount, versionCount, activeSessionCount, activeAttemptCount] =
      await Promise.all([
        this.prisma.document.count({ where: { storageKey } }),
        this.prisma.documentVersion.count({ where: { storageKey } }),
        this.prisma.documentUploadSession.count({
          where: {
            organizationId,
            storageKey,
            status: { in: ['RESERVED', 'UPLOADING', 'COMPLETED'] },
            ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
          },
        }),
        this.prisma.documentUploadAttempt.count({
          where: {
            organizationId,
            storageKey,
            status: { in: ['ACTIVE', 'SUCCEEDED'] },
            ...(excludeAttemptId ? { id: { not: excludeAttemptId } } : {}),
          },
        }),
      ]);
    return (
      docCount > 0 ||
      versionCount > 0 ||
      activeSessionCount > 0 ||
      activeAttemptCount > 0
    );
  }

  async recoverClaimedAttempt(
    attempt: ClaimedUploadAttempt,
    jobId?: string,
  ): Promise<'CLEANED' | 'SKIPPED' | 'FAILED'> {
    if (attempt.recoveredStaleClaim) {
      await this.cleanupAudit.record({
        action: 'CLEANUP_CLAIM_RECOVERED',
        organizationId: attempt.organizationId,
        entityType: 'DocumentUploadAttempt',
        entityId: attempt.id,
        jobId,
      });
    }

    await this.cleanupAudit.record({
      action: 'UPLOAD_ATTEMPT_CLAIMED',
      organizationId: attempt.organizationId,
      entityType: 'DocumentUploadAttempt',
      entityId: attempt.id,
      jobId,
    });

    const stillOwns = await this.claimService.verifyAttemptClaim(
      attempt.id,
      attempt.cleanupClaimToken,
    );
    if (!stillOwns) {
      return 'SKIPPED';
    }

    try {
      this.keyService.assertKeyBelongsToOrganization(
        attempt.organizationId,
        attempt.storageKey,
      );
    } catch {
      await this.claimService.recordAttemptFailure({
        attemptId: attempt.id,
        claimToken: attempt.cleanupClaimToken,
        errorMessage: 'CROSS_TENANT_KEY_REJECTED',
      });
      return 'FAILED';
    }

    const isProtected = await this.isStorageKeyProtected(
      attempt.organizationId,
      attempt.storageKey,
      undefined,
      attempt.id,
    );
    if (isProtected) {
      const versionRefCount = await this.prisma.documentVersion.count({
        where: {
          storageKey: attempt.storageKey,
          document: { organizationId: attempt.organizationId },
        },
      });
      await this.claimService.finalizeAttemptSuccess({
        attemptId: attempt.id,
        claimToken: attempt.cleanupClaimToken,
        newStatus: attempt.status === 'ABORTED' ? 'ABORTED' : 'FAILED',
        cleanupState: versionRefCount > 0 ? 'PROTECTED_BY_VERSION' : 'CLEANED',
        resultMessage:
          versionRefCount > 0
            ? 'PROTECTED_BY_VERSION'
            : 'PROTECTED_BY_ACTIVE_REF',
      });
      return 'SKIPPED';
    }

    // Re-verify claim ownership immediately before physical storage deletion
    const ownsBeforeDelete = await this.claimService.verifyAttemptClaim(
      attempt.id,
      attempt.cleanupClaimToken,
    );
    if (!ownsBeforeDelete) {
      return 'SKIPPED';
    }

    const isUncertainState = attempt.cleanupState === 'UNCERTAIN_LATE_WRITE';
    let existedBefore = false;
    try {
      if (isUncertainState) {
        existedBefore = await this.storageService.objectExists(
          attempt.storageKey,
        );
      }
      if (!isUncertainState || existedBefore) {
        await this.storageService.deleteObject(attempt.storageKey);
        const existsAfter = await this.storageService.objectExists(
          attempt.storageKey,
        );
        if (existsAfter) {
          throw new Error('STORAGE_OBJECT_STILL_EXISTS_AFTER_DELETE');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'STORAGE_DELETE_FAILED';
      await this.claimService.recordAttemptFailure({
        attemptId: attempt.id,
        claimToken: attempt.cleanupClaimToken,
        errorMessage: 'STORAGE_DELETE_FAILED',
      });
      await this.cleanupAudit.record({
        action: 'CLEANUP_FAILED',
        organizationId: attempt.organizationId,
        entityType: 'DocumentUploadAttempt',
        entityId: attempt.id,
        jobId,
        outcome: 'RETRY_PENDING',
        errorClassification: msg.slice(0, 100),
      });
      return 'FAILED';
    }

    const hasDefinitiveIoEvidence =
      attempt.ioCompletedAt !== null &&
      Boolean(
        attempt.ioOutcome &&
        DEFINITIVE_STORAGE_IO_OUTCOMES.has(attempt.ioOutcome),
      );

    if (!hasDefinitiveIoEvidence) {
      await this.claimService.retainUncertainAttempt({
        attemptId: attempt.id,
        claimToken: attempt.cleanupClaimToken,
        resultMessage: existedBefore
          ? 'DELETED_UNCERTAIN_IO_RETAINED'
          : 'ABSENT_UNCERTAIN_IO_RETAINED',
      });
      if (existedBefore) {
        await this.cleanupAudit.record({
          action: 'STORAGE_OBJECT_DELETED',
          organizationId: attempt.organizationId,
          entityType: 'DocumentUploadAttempt',
          entityId: attempt.id,
          jobId,
          metadata: {
            lateWriteDeleted: true,
            uncertainRetained: true,
          },
        });
      } else {
        await this.cleanupAudit.record({
          action: 'UPLOAD_ATTEMPT_UNCERTAIN_RECHECKED',
          organizationId: attempt.organizationId,
          entityType: 'DocumentUploadAttempt',
          entityId: attempt.id,
          jobId,
          metadata: { objectAbsent: true },
        });
      }
      return 'SKIPPED';
    }

    const finalized = await this.claimService.finalizeAttemptSuccess({
      attemptId: attempt.id,
      claimToken: attempt.cleanupClaimToken,
      newStatus: 'CLEANED',
      cleanupState: 'CLEANED',
      resultMessage: 'DELETED_AND_VERIFIED_ABSENT',
    });
    if (!finalized) {
      return 'SKIPPED';
    }

    await this.cleanupAudit.record({
      action: 'STORAGE_OBJECT_DELETED',
      organizationId: attempt.organizationId,
      entityType: 'DocumentUploadAttempt',
      entityId: attempt.id,
      jobId,
    });
    return 'CLEANED';
  }

  async recoverClaimedSession(
    session: ClaimedUploadSession,
    jobId?: string,
    ioGracePeriodMs = 60_000,
  ): Promise<{
    outcome: 'CLEANED' | 'SKIPPED' | 'FAILED';
    releasedBytes: number;
  }> {
    if (session.recoveredStaleClaim) {
      await this.cleanupAudit.record({
        action: 'CLEANUP_CLAIM_RECOVERED',
        organizationId: session.organizationId,
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        jobId,
      });
    }

    await this.cleanupAudit.record({
      action: 'UPLOAD_SESSION_CLAIMED',
      organizationId: session.organizationId,
      actorUserId: session.createdById,
      entityType: 'DocumentUploadSession',
      entityId: session.id,
      jobId,
    });

    const stillOwns = await this.claimService.verifySessionClaim(
      session.id,
      session.cleanupClaimToken,
    );
    if (!stillOwns) {
      return { outcome: 'SKIPPED', releasedBytes: 0 };
    }

    const markExpired =
      session.status === 'RESERVED' || session.status === 'UPLOADING';

    // Check all attempts for this session before deciding whether quota can be safely released
    const sessionAttempts = await this.prisma.documentUploadAttempt.findMany({
      where: {
        uploadSessionId: session.id,
        organizationId: session.organizationId,
      },
    });
    const nowMs = Date.now();
    for (const att of sessionAttempts) {
      const ioStartMs = (att.ioStartedAt ?? att.startedAt).getTime();
      const inGrace =
        (att.status === 'ACTIVE' || att.ioOutcome === 'IN_FLIGHT') &&
        !att.ioCompletedAt &&
        ioStartMs + ioGracePeriodMs > nowMs;
      if (inGrace) {
        await this.claimService.releaseSessionClaimWithoutPenalty({
          sessionId: session.id,
          claimToken: session.cleanupClaimToken,
          note: 'DEFERRED_IO_GRACE_PERIOD',
        });
        return { outcome: 'SKIPPED', releasedBytes: 0 };
      }
      if (att.cleanupState === 'FAILED_RETRYABLE' && att.cleanupPending) {
        await this.claimService.releaseSessionClaimWithoutPenalty({
          sessionId: session.id,
          claimToken: session.cleanupClaimToken,
          note: 'DEFERRED_FAILED_RETRYABLE_ATTEMPT',
        });
        return { outcome: 'SKIPPED', releasedBytes: 0 };
      }
    }

    // Verify/clean every uncertain attempt's exact storage key while preserving UNCERTAIN_LATE_WRITE tombstones
    for (const att of sessionAttempts) {
      if (
        !att.cleanupPending &&
        att.cleanupState !== 'UNCERTAIN_LATE_WRITE' &&
        att.cleanupState !== 'PENDING_CLEANUP'
      ) {
        continue;
      }
      this.keyService.assertKeyBelongsToOrganization(
        session.organizationId,
        att.storageKey,
      );
      const attProtected = await this.isStorageKeyProtected(
        session.organizationId,
        att.storageKey,
        session.id,
        att.id,
      );
      if (attProtected) {
        await this.prisma.documentUploadAttempt.updateMany({
          where: { id: att.id },
          data: {
            cleanupPending: false,
            cleanupState: 'PROTECTED_BY_VERSION',
            lastCleanupResult: 'PROTECTED_BY_VERSION',
          },
        });
        await this.claimService.releaseSessionClaimWithoutPenalty({
          sessionId: session.id,
          claimToken: session.cleanupClaimToken,
          note: 'DEFERRED_PROTECTED_BY_VERSION',
        });
        return { outcome: 'SKIPPED', releasedBytes: 0 };
      }

      try {
        const existed = await this.storageService.objectExists(att.storageKey);
        if (existed) {
          await this.storageService.deleteObject(att.storageKey);
          const stillExists = await this.storageService.objectExists(
            att.storageKey,
          );
          if (stillExists) {
            throw new Error('STORAGE_OBJECT_STILL_EXISTS_AFTER_DELETE');
          }
          await this.cleanupAudit.record({
            action: 'STORAGE_OBJECT_DELETED',
            organizationId: session.organizationId,
            entityType: 'DocumentUploadAttempt',
            entityId: att.id,
            jobId,
            metadata: { lateWriteDeleted: true, uncertainRetained: true },
          });
        }
      } catch {
        await this.prisma.documentUploadAttempt.updateMany({
          where: { id: att.id },
          data: {
            cleanupPending: true,
            cleanupState: 'FAILED_RETRYABLE',
            lastCleanupError: 'STORAGE_DELETE_FAILED',
          },
        });
        await this.claimService.releaseSessionClaimWithoutPenalty({
          sessionId: session.id,
          claimToken: session.cleanupClaimToken,
          note: 'DEFERRED_ATTEMPT_DELETE_FAILED',
        });
        return { outcome: 'FAILED', releasedBytes: 0 };
      }
    }

    // Check if an attempt-specific key is used; never delete shared session key if protected
    let storageDeleted = false;
    let protectedSkip = false;

    try {
      this.keyService.assertKeyBelongsToOrganization(
        session.organizationId,
        session.storageKey,
      );
      const isProtected = await this.isStorageKeyProtected(
        session.organizationId,
        session.storageKey,
        session.id,
      );
      if (isProtected) {
        protectedSkip = true;
      } else {
        const ownsBeforeDelete = await this.claimService.verifySessionClaim(
          session.id,
          session.cleanupClaimToken,
        );
        if (!ownsBeforeDelete) {
          return { outcome: 'SKIPPED', releasedBytes: 0 };
        }
        await this.storageService.deleteObject(session.storageKey);
        const existsAfter = await this.storageService.objectExists(
          session.storageKey,
        );
        if (existsAfter) {
          throw new Error('STORAGE_OBJECT_STILL_EXISTS_AFTER_DELETE');
        }
        storageDeleted = true;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'STORAGE_DELETE_FAILED';
      await this.claimService.recordSessionFailure({
        sessionId: session.id,
        claimToken: session.cleanupClaimToken,
        markExpired,
        errorMessage: 'STORAGE_DELETE_FAILED',
      });
      await this.cleanupAudit.record({
        action: 'CLEANUP_FAILED',
        organizationId: session.organizationId,
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        jobId,
        outcome: 'RETRY_PENDING',
        errorClassification: msg.slice(0, 100),
      });

      return { outcome: 'FAILED', releasedBytes: 0 };
    }

    const { finalized, released } =
      await this.quotaService.withOrganizationQuotaLock(
        session.organizationId,
        async (tx) => {
          const isFinalized = await this.claimService.finalizeSessionSuccess(
            {
              sessionId: session.id,
              claimToken: session.cleanupClaimToken,
              markExpired,
            },
            tx,
          );
          if (!isFinalized) {
            return { finalized: false, released: false };
          }
          const isReleased =
            await this.quotaService.releaseReservationForSession(
              session.organizationId,
              session.id,
              tx,
            );
          return { finalized: true, released: isReleased };
        },
      );
    if (!finalized) {
      return { outcome: 'SKIPPED', releasedBytes: 0 };
    }

    if (storageDeleted) {
      await this.cleanupAudit.record({
        action: 'STORAGE_OBJECT_DELETED',
        organizationId: session.organizationId,
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        jobId,
      });
    }

    const releasedBytes = released ? Number(session.reservedBytes) : 0;
    if (released) {
      await this.cleanupAudit.record({
        action: 'QUOTA_RESERVATION_RELEASED',
        organizationId: session.organizationId,
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        jobId,
        metadata: { releasedBytes },
      });
    }

    return {
      outcome: protectedSkip ? 'SKIPPED' : 'CLEANED',
      releasedBytes,
    };
  }
}
