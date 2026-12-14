import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../database/prisma.service';

export const DEFAULT_PLATFORM_MAX_STORAGE_MB = 1024; // 1 GiB safety cap

export interface EffectiveQuotaResult {
  isUnlimited: boolean;
  maxStorageMb: number | null;
  maxBytes: bigint | null;
  source:
    'PLAN_VERSION' | 'PLAN' | 'PLAN_UNLIMITED_FEATURE' | 'PLATFORM_SAFETY_CAP';
}

export type VersionIoOutcome =
  | 'IN_FLIGHT'
  | 'PROVIDER_CONFIRMED_SUCCESS'
  | 'PROVIDER_CONFIRMED_FAILURE'
  | 'CLIENT_TIMEOUT'
  | 'CLIENT_ABORT'
  | 'CONNECTION_LOST'
  | 'UNKNOWN_OUTCOME'
  | 'LATE_WRITE_PENDING_CLEANUP'
  | 'LATE_WRITE_CLEANED';

export const DEFINITIVE_VERSION_IO_OUTCOMES: ReadonlySet<string> = new Set([
  'PROVIDER_CONFIRMED_SUCCESS',
  'PROVIDER_CONFIRMED_FAILURE',
]);

@Injectable()
export class StorageQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveEffectiveQuota(
    organizationId: string,
  ): Promise<EffectiveQuotaResult> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { organizationId },
      include: {
        plan: true,
        planVersion: true,
      },
    });

    const features =
      (subscription?.planVersion?.features as Record<string, unknown> | null) ??
      (subscription?.plan?.features as Record<string, unknown> | null);

    if (features?.unlimitedStorage === true) {
      return {
        isUnlimited: true,
        maxStorageMb: null,
        maxBytes: null,
        source: 'PLAN_UNLIMITED_FEATURE',
      };
    }

    if (subscription?.planVersion?.maxStorageMb != null) {
      const mb = subscription.planVersion.maxStorageMb;
      return {
        isUnlimited: false,
        maxStorageMb: mb,
        maxBytes: BigInt(mb) * BigInt(1024 * 1024),
        source: 'PLAN_VERSION',
      };
    }

    if (subscription?.plan?.maxStorageMb != null) {
      const mb = subscription.plan.maxStorageMb;
      return {
        isUnlimited: false,
        maxStorageMb: mb,
        maxBytes: BigInt(mb) * BigInt(1024 * 1024),
        source: 'PLAN',
      };
    }

    const platformSettings = await this.prisma.platformSettings.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    const flags = platformSettings?.featureFlags as Record<
      string,
      unknown
    > | null;
    const rawCap = flags?.defaultMaxStorageMb;
    const capMb =
      typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0
        ? Math.trunc(rawCap)
        : DEFAULT_PLATFORM_MAX_STORAGE_MB;

    return {
      isUnlimited: false,
      maxStorageMb: capMb,
      maxBytes: BigInt(capMb) * BigInt(1024 * 1024),
      source: 'PLATFORM_SAFETY_CAP',
    };
  }

  async ensureAndLockUsageRow(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<{
    usedBytes: bigint;
    reservedBytes: bigint;
    archivedBytes: bigint;
    fileCount: number;
  }> {
    await tx.$executeRaw`
      INSERT INTO "document_storage_usages" (
        "id", "organization_id", "used_bytes", "reserved_bytes", "archived_bytes", "file_count", "created_at", "updated_at"
      )
      VALUES (${randomUUID()}::uuid, ${organizationId}::uuid, 0, 0, 0, 0, NOW(), NOW())
      ON CONFLICT ("organization_id") DO NOTHING
    `;

    const rows = await tx.$queryRaw<
      Array<{
        used_bytes: bigint;
        reserved_bytes: bigint;
        archived_bytes: bigint;
        file_count: number;
      }>
    >`
      SELECT "used_bytes", "reserved_bytes", "archived_bytes", "file_count"
      FROM "document_storage_usages"
      WHERE "organization_id" = ${organizationId}::uuid
      FOR UPDATE
    `;

    const row = rows[0];
    return {
      usedBytes: BigInt(row?.used_bytes ?? 0),
      reservedBytes: BigInt(row?.reserved_bytes ?? 0),
      archivedBytes: BigInt(row?.archived_bytes ?? 0),
      fileCount: Number(row?.file_count ?? 0),
    };
  }

  async withOrganizationQuotaLock<T>(
    organizationId: string,
    fn: (
      tx: Prisma.TransactionClient,
      usage: {
        usedBytes: bigint;
        reservedBytes: bigint;
        archivedBytes: bigint;
        fileCount: number;
      },
    ) => Promise<T>,
    externalTx?: Prisma.TransactionClient,
  ): Promise<T> {
    if (externalTx) {
      const usage = await this.ensureAndLockUsageRow(
        externalTx,
        organizationId,
      );
      return fn(externalTx, usage);
    }
    return this.prisma.$transaction(async (tx) => {
      const usage = await this.ensureAndLockUsageRow(tx, organizationId);
      return fn(tx, usage);
    });
  }

  async reserveStorage(
    organizationId: string,
    requestedBytesNum: number,
    externalTx?: Prisma.TransactionClient,
  ): Promise<{ quota: EffectiveQuotaResult; reservedBytes: bigint }> {
    if (!Number.isFinite(requestedBytesNum) || requestedBytesNum <= 0) {
      throw new BadRequestException(
        'Requested reservation bytes must be positive',
      );
    }

    const requestedBytes = BigInt(Math.trunc(requestedBytesNum));
    const quota = await this.resolveEffectiveQuota(organizationId);

    await this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const projected =
          usage.usedBytes + usage.reservedBytes + requestedBytes;

        if (
          !quota.isUnlimited &&
          quota.maxBytes !== null &&
          projected > quota.maxBytes
        ) {
          throw new PayloadTooLargeException(
            `Organization storage quota exceeded (used=${usage.usedBytes}, reserved=${usage.reservedBytes}, requested=${requestedBytes}, limit=${quota.maxBytes} bytes)`,
          );
        }

        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            reservedBytes: usage.reservedBytes + requestedBytes,
          },
        });
      },
      externalTx,
    );

    return { quota, reservedBytes: requestedBytes };
  }

  async commitStorageForSession(
    organizationId: string,
    sessionId: string,
    actualBytes: bigint,
    externalTx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const updatedUsedBytes = await this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const claimed = await tx.documentUploadSession.updateMany({
          where: {
            id: sessionId,
            organizationId,
            status: 'COMPLETED',
            quotaCommitted: false,
            quotaReleased: false,
          },
          data: { quotaCommitted: true },
        });

        if (claimed.count === 0) {
          return null;
        }

        const session = await tx.documentUploadSession.findUnique({
          where: { id: sessionId },
          select: { reservedBytes: true },
        });
        if (!session) return null;

        const releaseAmt =
          usage.reservedBytes >= session.reservedBytes
            ? session.reservedBytes
            : usage.reservedBytes;

        const newReserved = usage.reservedBytes - releaseAmt;
        const newUsed = usage.usedBytes + actualBytes;

        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            reservedBytes: newReserved,
            usedBytes: newUsed,
            fileCount: usage.fileCount + 1,
          },
        });

        return newUsed;
      },
      externalTx,
    );

    if (updatedUsedBytes === null) {
      return false;
    }

    await this.syncSubscriptionSnapshot(
      organizationId,
      updatedUsedBytes,
      externalTx,
    );
    return true;
  }

  async releaseReservationForSession(
    organizationId: string,
    sessionId: string,
    externalTx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const claimed = await tx.documentUploadSession.updateMany({
          where: {
            id: sessionId,
            organizationId,
            status: {
              in: ['RESERVED', 'UPLOADING', 'FAILED', 'CANCELLED', 'EXPIRED'],
            },
            quotaCommitted: false,
            quotaReleased: false,
          },
          data: { quotaReleased: true },
        });

        if (claimed.count === 0) {
          return false;
        }

        const session = await tx.documentUploadSession.findUnique({
          where: { id: sessionId },
          select: { reservedBytes: true },
        });
        if (!session || session.reservedBytes <= BigInt(0)) {
          return true;
        }

        const releaseAmt =
          usage.reservedBytes >= session.reservedBytes
            ? session.reservedBytes
            : usage.reservedBytes;

        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            reservedBytes: usage.reservedBytes - releaseAmt,
          },
        });

        return true;
      },
      externalTx,
    );
  }

  async commitStorage(
    organizationId: string,
    params: {
      reservedBytes: bigint;
      actualBytes: bigint;
      incrementFileCount?: boolean;
    },
    externalTx?: Prisma.TransactionClient,
  ): Promise<void> {
    const updatedUsedBytes = await this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const releaseAmt =
          usage.reservedBytes >= params.reservedBytes
            ? params.reservedBytes
            : usage.reservedBytes;

        const newReserved = usage.reservedBytes - releaseAmt;
        const newUsed = usage.usedBytes + params.actualBytes;
        const newCount =
          usage.fileCount + (params.incrementFileCount === false ? 0 : 1);

        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            reservedBytes: newReserved,
            usedBytes: newUsed,
            fileCount: newCount,
          },
        });

        return newUsed;
      },
      externalTx,
    );

    await this.syncSubscriptionSnapshot(
      organizationId,
      updatedUsedBytes,
      externalTx,
    );
  }

  async adjustArchivedBytes(
    organizationId: string,
    deltaBytes: bigint,
    externalTx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (deltaBytes === BigInt(0)) return;
    await this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const nextArchived = usage.archivedBytes + deltaBytes;
        const clampedArchived =
          nextArchived < BigInt(0)
            ? BigInt(0)
            : nextArchived > usage.usedBytes
              ? usage.usedBytes
              : nextArchived;
        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: { archivedBytes: clampedArchived },
        });
      },
      externalTx,
    );
  }

  async releaseReservation(
    organizationId: string,
    reservedBytes: bigint,
    externalTx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (reservedBytes <= BigInt(0)) return;

    await this.withOrganizationQuotaLock(
      organizationId,
      async (tx, usage) => {
        const releaseAmt =
          usage.reservedBytes >= reservedBytes
            ? reservedBytes
            : usage.reservedBytes;

        await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            reservedBytes: usage.reservedBytes - releaseAmt,
          },
        });
      },
      externalTx,
    );
  }

  /**
   * @deprecated Legacy internal-only quota recalculation helper.
   * Application services and admin workflows MUST use `QuotaCorrectionService`
   * (`previewCorrection` / `executeCorrection`), which enforces platform RBAC,
   * audit logging, idempotency, and stale-preview protection.
   */
  async reconcileUsage(organizationId: string) {
    const updated = await this.withOrganizationQuotaLock(
      organizationId,
      async (tx) => {
        const [
          logicalDocsCount,
          versionAgg,
          archivedVersionAgg,
          outstandingSessions,
          outstandingVersionReservations,
        ] = await Promise.all([
          tx.document.count({
            where: {
              organizationId,
              OR: [
                { status: { notIn: ['UPLOADING', 'FAILED', 'DELETED'] } },
                { status: 'DELETED', versions: { some: {} } },
                { status: 'FAILED', versions: { some: {} } },
              ],
            },
          }),
          tx.documentVersion.aggregate({
            where: {
              document: {
                organizationId,
                status: { not: 'UPLOADING' },
              },
            },
            _sum: { fileSizeBytes: true },
          }),
          tx.documentVersion.aggregate({
            where: {
              document: {
                organizationId,
                status: 'ARCHIVED',
              },
            },
            _sum: { fileSizeBytes: true },
          }),
          tx.documentUploadSession.aggregate({
            where: {
              organizationId,
              quotaCommitted: false,
              quotaReleased: false,
              reservedBytes: { gt: BigInt(0) },
            },
            _sum: { reservedBytes: true },
          }),
          tx.documentStorageReservation.aggregate({
            where: {
              organizationId,
              quotaCommitted: false,
              quotaReleased: false,
              reservedBytes: { gt: BigInt(0) },
            },
            _sum: { reservedBytes: true },
          }),
        ]);

        const usedBytes = BigInt(versionAgg._sum.fileSizeBytes ?? 0);
        const reservedBytes =
          BigInt(outstandingSessions._sum.reservedBytes ?? 0) +
          BigInt(outstandingVersionReservations._sum.reservedBytes ?? 0);
        const archivedBytes = BigInt(
          archivedVersionAgg._sum.fileSizeBytes ?? 0,
        );
        const fileCount = logicalDocsCount;

        const row = await tx.documentStorageUsage.update({
          where: { organizationId },
          data: {
            usedBytes,
            reservedBytes,
            archivedBytes,
            fileCount,
            lastReconciledAt: new Date(),
          },
        });

        await this.syncSubscriptionSnapshot(organizationId, usedBytes, tx);
        return row;
      },
    );

    return updated;
  }

  async syncSubscriptionSnapshot(
    organizationId: string,
    usedBytes: bigint,
    externalTx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = externalTx ?? this.prisma;
    const subscription = await client.subscription.findUnique({
      where: { organizationId },
      select: { id: true },
    });
    if (!subscription) return;

    const oneMb = BigInt(1024 * 1024);
    const storageUsedMb =
      usedBytes <= BigInt(0)
        ? 0
        : Math.max(1, Number((usedBytes + oneMb - BigInt(1)) / oneMb));

    const latestSnapshot = await client.subscriptionUsageSnapshot.findFirst({
      where: { subscriptionId: subscription.id },
      orderBy: { capturedAt: 'desc' },
    });

    if (latestSnapshot && latestSnapshot.storageUsedMb === storageUsedMb) {
      return;
    }

    // Never overwrite historical snapshots; append a new current-state observation when MB changes
    await client.subscriptionUsageSnapshot.create({
      data: {
        subscriptionId: subscription.id,
        organizationId,
        activeBranchesCount: latestSnapshot?.activeBranchesCount ?? 0,
        activeUsersCount: latestSnapshot?.activeUsersCount ?? 0,
        monthlyInvoicesCount: latestSnapshot?.monthlyInvoicesCount ?? 0,
        storageUsedMb,
        capturedAt: new Date(),
      },
    });
  }

  async createVersionReservation(params: {
    organizationId: string;
    documentId: string;
    operationType: 'NEW_VERSION' | 'RESTORE_VERSION';
    requestedBytesNum: number;
    attemptStorageKey: string;
    storageProvider: string;
    leaseOwnerToken: string;
    idempotencyKey?: string;
    ttlMs?: number;
  }) {
    if (
      !Number.isFinite(params.requestedBytesNum) ||
      params.requestedBytesNum <= 0
    ) {
      throw new BadRequestException(
        'Requested reservation bytes must be positive',
      );
    }

    const requestedBytes = BigInt(Math.trunc(params.requestedBytesNum));
    const quota = await this.resolveEffectiveQuota(params.organizationId);
    const now = new Date();
    const ttlMs = params.ttlMs ?? 2 * 60 * 1000;
    const leaseExpiresAt = new Date(now.getTime() + ttlMs);
    const expiresAt = new Date(now.getTime() + Math.max(ttlMs, 15 * 60 * 1000));

    return this.withOrganizationQuotaLock(
      params.organizationId,
      async (tx, usage) => {
        if (params.idempotencyKey) {
          const existing = await tx.documentStorageReservation.findUnique({
            where: {
              organizationId_idempotencyKey: {
                organizationId: params.organizationId,
                idempotencyKey: params.idempotencyKey,
              },
            },
          });
          if (existing) {
            return existing;
          }
        }

        const doc = await tx.document.findFirst({
          where: {
            id: params.documentId,
            organizationId: params.organizationId,
            status: { notIn: ['DELETED', 'FAILED'] },
          },
          select: { id: true },
        });
        if (!doc) {
          throw new NotFoundException('Document not found for reservation');
        }

        const projected =
          usage.usedBytes + usage.reservedBytes + requestedBytes;
        if (
          !quota.isUnlimited &&
          quota.maxBytes !== null &&
          projected > quota.maxBytes
        ) {
          throw new PayloadTooLargeException(
            `Organization storage quota exceeded (used=${usage.usedBytes}, reserved=${usage.reservedBytes}, requested=${requestedBytes}, limit=${quota.maxBytes} bytes)`,
          );
        }

        const reservation = await tx.documentStorageReservation.create({
          data: {
            id: randomUUID(),
            organizationId: params.organizationId,
            documentId: params.documentId,
            operationType: params.operationType,
            reservedBytes: requestedBytes,
            status: 'IN_PROGRESS',
            idempotencyKey: params.idempotencyKey ?? null,
            leaseOwnerToken: params.leaseOwnerToken,
            leaseExpiresAt,
            storageProvider: params.storageProvider,
            attemptStorageKey: params.attemptStorageKey,
            ioStartedAt: now,
            ioOutcome: 'IN_FLIGHT',
            cleanupState: 'NONE',
            expiresAt,
          },
        });

        await tx.documentStorageUsage.update({
          where: { organizationId: params.organizationId },
          data: {
            reservedBytes: usage.reservedBytes + requestedBytes,
          },
        });

        return reservation;
      },
    );
  }

  async assertAndLockReservationForCommit(
    params: {
      organizationId: string;
      reservationId: string;
      leaseOwnerToken: string;
    },
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        lease_owner_token: string | null;
        lease_expires_at: Date | null;
        recovery_claim_token: string | null;
        quota_committed: boolean;
        quota_released: boolean;
        status: string;
      }>
    >`
      SELECT
        "id",
        "lease_owner_token",
        "lease_expires_at",
        "recovery_claim_token",
        "quota_committed",
        "quota_released",
        "status"::text
      FROM "document_storage_reservations"
      WHERE "id" = ${params.reservationId}::uuid
        AND "organization_id" = ${params.organizationId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    const now = new Date();
    if (
      !row ||
      row.quota_committed ||
      row.quota_released ||
      row.recovery_claim_token !== null ||
      row.lease_owner_token !== params.leaseOwnerToken ||
      !row.lease_expires_at ||
      row.lease_expires_at <= now ||
      (row.status !== 'RESERVED' && row.status !== 'IN_PROGRESS')
    ) {
      throw new ConflictException(
        'Version reservation lease expired, was already finalized, or was claimed by recovery',
      );
    }
  }

  async markVersionIoCompleted(params: {
    organizationId: string;
    reservationId: string;
    outcome: VersionIoOutcome;
  }): Promise<void> {
    const isDefinitive = DEFINITIVE_VERSION_IO_OUTCOMES.has(params.outcome);
    await this.prisma.documentStorageReservation.updateMany({
      where: {
        id: params.reservationId,
        organizationId: params.organizationId,
      },
      data: {
        ioCompletedAt: isDefinitive ? new Date() : null,
        ioOutcome: params.outcome,
      },
    });
  }

  async markVersionLateWriteCleanupPending(params: {
    organizationId: string;
    reservationId: string;
    failureReason: string;
  }): Promise<void> {
    const now = new Date();
    await this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          quotaCommitted: false,
        },
        data: {
          cleanupPending: true,
          cleanupState: 'FAILED_RETRYABLE',
          lastCleanupAttemptAt: now,
          lastCleanupResult: params.failureReason.slice(0, 500),
          cleanupRetryEligibleAt: now,
          ioOutcome: 'LATE_WRITE_PENDING_CLEANUP',
          failureReason: params.failureReason.slice(0, 500),
          leaseOwnerToken: null,
          leaseExpiresAt: null,
        },
      });
    });
  }

  async clearVersionLateWriteCleanupPending(params: {
    organizationId: string;
    reservationId: string;
    recoveryClaimToken: string;
  }): Promise<boolean> {
    const now = new Date();
    return this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      const updated = await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          quotaCommitted: false,
          quotaReleased: true,
          cleanupPending: true,
          recoveryClaimToken: params.recoveryClaimToken,
          recoveryClaimExpiresAt: { gt: now },
        },
        data: {
          cleanupPending: false,
          cleanupState: 'CLEANED',
          cleanupCompletedAt: now,
          lastCleanupAttemptAt: now,
          lastCleanupResult: 'LATE_OBJECT_DELETED',
          ioOutcome: 'LATE_WRITE_CLEANED',
          recoveryClaimToken: null,
          recoveryClaimExpiresAt: null,
        },
      });
      return updated.count === 1;
    });
  }

  async recordUncertainTombstoneAbsentRecheck(params: {
    organizationId: string;
    reservationId: string;
    recoveryClaimToken: string;
    finalize?: boolean;
  }): Promise<boolean> {
    const now = new Date();
    return this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      const updated = await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          quotaCommitted: false,
          quotaReleased: true,
          recoveryClaimToken: params.recoveryClaimToken,
          recoveryClaimExpiresAt: { gt: now },
        },
        data: params.finalize
          ? {
              cleanupPending: false,
              cleanupState: 'CLEANED',
              cleanupCompletedAt: now,
              lastCleanupAttemptAt: now,
              lastCleanupResult: 'TOMBSTONE_FINALIZED_ABSENT',
              recoveryClaimToken: null,
              recoveryClaimExpiresAt: null,
            }
          : {
              cleanupPending: true,
              cleanupState: 'UNCERTAIN_LATE_WRITE',
              lastCleanupAttemptAt: now,
              lastCleanupResult: 'OBJECT_ABSENT_RECHECK_PENDING',
              cleanupRetryEligibleAt: now,
              recoveryClaimToken: null,
              recoveryClaimExpiresAt: null,
            },
      });
      return updated.count === 1;
    });
  }

  async markVersionCleanupProtectedByVersion(params: {
    organizationId: string;
    reservationId: string;
    recoveryClaimToken: string;
  }): Promise<void> {
    const now = new Date();
    await this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          recoveryClaimToken: params.recoveryClaimToken,
        },
        data: {
          cleanupPending: false,
          cleanupState: 'CLEANED',
          cleanupCompletedAt: now,
          lastCleanupAttemptAt: now,
          lastCleanupResult: 'COMMITTED_VERSION_PROTECTED',
          recoveryClaimToken: null,
          recoveryClaimExpiresAt: null,
        },
      });
    });
  }

  async claimVersionReservationForRecovery(params: {
    organizationId: string;
    reservationId: string;
    claimToken: string;
    claimTtlMs?: number;
    ioGracePeriodMs?: number;
  }): Promise<boolean> {
    const now = new Date();
    const claimExpiresAt = new Date(
      now.getTime() + (params.claimTtlMs ?? 120_000),
    );
    const ioGraceCutoff = new Date(
      now.getTime() - (params.ioGracePeriodMs ?? 60_000),
    );

    return this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      const claimed = await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          quotaCommitted: false,
          OR: [
            { quotaReleased: false },
            { cleanupPending: true },
            {
              cleanupState: {
                in: [
                  'PENDING_CLEANUP',
                  'UNCERTAIN_LATE_WRITE',
                  'FAILED_RETRYABLE',
                ],
              },
            },
          ],
          AND: [
            {
              OR: [
                { cleanupRetryEligibleAt: null },
                { cleanupRetryEligibleAt: { lte: now } },
              ],
            },
            {
              OR: [
                { leaseOwnerToken: null },
                { leaseExpiresAt: null },
                { leaseExpiresAt: { lte: now } },
              ],
            },
            {
              OR: [
                { ioCompletedAt: { not: null } },
                { ioOutcome: { not: 'IN_FLIGHT' } },
                { leaseExpiresAt: null },
                { leaseExpiresAt: { lte: ioGraceCutoff } },
              ],
            },
            {
              OR: [
                { recoveryClaimToken: null },
                { recoveryClaimExpiresAt: null },
                { recoveryClaimExpiresAt: { lte: now } },
              ],
            },
            {
              OR: [
                { leaseExpiresAt: { lte: now } },
                { recoveryClaimExpiresAt: { lte: now } },
                { cleanupPending: true },
                {
                  cleanupState: {
                    in: [
                      'PENDING_CLEANUP',
                      'UNCERTAIN_LATE_WRITE',
                      'FAILED_RETRYABLE',
                    ],
                  },
                },
                { status: { in: ['FAILED', 'EXPIRED'] } },
              ],
            },
          ],
        },
        data: {
          recoveryClaimToken: params.claimToken,
          recoveryClaimExpiresAt: claimExpiresAt,
          cleanupPending: true,
          leaseOwnerToken: null,
          leaseExpiresAt: null,
        },
      });

      return claimed.count === 1;
    });
  }

  async isVersionRecoveryClaimValid(
    reservationId: string,
    claimToken: string,
  ): Promise<boolean> {
    const count = await this.prisma.documentStorageReservation.count({
      where: {
        id: reservationId,
        recoveryClaimToken: claimToken,
        recoveryClaimExpiresAt: { gt: new Date() },
        quotaCommitted: false,
        OR: [
          { quotaReleased: false },
          { cleanupPending: true },
          {
            cleanupState: {
              in: [
                'PENDING_CLEANUP',
                'UNCERTAIN_LATE_WRITE',
                'FAILED_RETRYABLE',
              ],
            },
          },
        ],
      },
    });
    return count > 0;
  }

  async clearVersionRecoveryClaim(params: {
    organizationId: string;
    reservationId: string;
    claimToken: string;
  }): Promise<void> {
    await this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          recoveryClaimToken: params.claimToken,
        },
        data: {
          recoveryClaimToken: null,
          recoveryClaimExpiresAt: null,
        },
      });
    });
  }

  async commitVersionReservation(
    params: {
      organizationId: string;
      reservationId: string;
      leaseOwnerToken: string;
      actualBytes: bigint;
      resultingVersionId: string;
    },
    externalTx: Prisma.TransactionClient,
  ): Promise<void> {
    const now = new Date();
    const updatedUsedBytes = await this.withOrganizationQuotaLock(
      params.organizationId,
      async (tx, usage) => {
        const claimed = await tx.documentStorageReservation.updateMany({
          where: {
            id: params.reservationId,
            organizationId: params.organizationId,
            leaseOwnerToken: params.leaseOwnerToken,
            recoveryClaimToken: null,
            status: { in: ['RESERVED', 'IN_PROGRESS'] },
            quotaCommitted: false,
            quotaReleased: false,
            leaseExpiresAt: { gt: now },
          },
          data: {
            status: 'COMMITTED',
            quotaCommitted: true,
            committedAt: now,
            resultingVersionId: params.resultingVersionId,
            cleanupPending: false,
            cleanupState: 'CLEANED',
            cleanupCompletedAt: now,
            leaseOwnerToken: null,
            leaseExpiresAt: null,
          },
        });

        if (claimed.count === 0) {
          throw new ConflictException(
            'Version reservation lease expired, was already finalized, or was reclaimed',
          );
        }

        const res = await tx.documentStorageReservation.findUniqueOrThrow({
          where: { id: params.reservationId },
          select: { reservedBytes: true },
        });

        const releaseAmt =
          usage.reservedBytes >= res.reservedBytes
            ? res.reservedBytes
            : usage.reservedBytes;
        const newReserved = usage.reservedBytes - releaseAmt;
        const newUsed = usage.usedBytes + params.actualBytes;

        await tx.documentStorageUsage.update({
          where: { organizationId: params.organizationId },
          data: {
            reservedBytes: newReserved,
            usedBytes: newUsed,
          },
        });

        return newUsed;
      },
      externalTx,
    );

    await this.syncSubscriptionSnapshot(
      params.organizationId,
      updatedUsedBytes,
      externalTx,
    );
  }

  async releaseVersionReservation(
    params: {
      organizationId: string;
      reservationId: string;
      leaseOwnerToken?: string;
      recoveryClaimToken?: string;
      failureReason?: string;
      markExpired?: boolean;
      preserveUncertainTombstone?: boolean;
      cleanupResult?: string;
    },
    externalTx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const now = new Date();
    return this.withOrganizationQuotaLock(
      params.organizationId,
      async (tx, usage) => {
        const keepTombstone = params.preserveUncertainTombstone === true;
        const claimed = await tx.documentStorageReservation.updateMany({
          where: {
            id: params.reservationId,
            organizationId: params.organizationId,
            ...(params.leaseOwnerToken
              ? { leaseOwnerToken: params.leaseOwnerToken }
              : {}),
            ...(params.recoveryClaimToken
              ? {
                  recoveryClaimToken: params.recoveryClaimToken,
                  recoveryClaimExpiresAt: { gt: now },
                }
              : {}),
            quotaCommitted: false,
            quotaReleased: false,
          },
          data: {
            status: params.markExpired
              ? 'EXPIRED'
              : params.failureReason
                ? 'FAILED'
                : 'RELEASED',
            quotaReleased: true,
            releasedAt: now,
            cleanupPending: keepTombstone,
            cleanupState: keepTombstone ? 'UNCERTAIN_LATE_WRITE' : 'CLEANED',
            lastCleanupAttemptAt: now,
            lastCleanupResult: (
              params.cleanupResult ??
              (keepTombstone ? 'QUOTA_RELEASED_IO_UNCERTAIN' : 'CLEANED')
            ).slice(0, 500),
            cleanupCompletedAt: keepTombstone ? null : now,
            cleanupRetryEligibleAt: keepTombstone ? now : null,
            failureReason: params.failureReason?.slice(0, 500) ?? null,
            leaseOwnerToken: null,
            leaseExpiresAt: null,
            recoveryClaimToken: null,
            recoveryClaimExpiresAt: null,
          },
        });

        if (claimed.count === 0) {
          return false;
        }

        const res = await tx.documentStorageReservation.findUnique({
          where: { id: params.reservationId },
          select: { reservedBytes: true },
        });
        if (!res || res.reservedBytes <= BigInt(0)) {
          return true;
        }

        const releaseAmt =
          usage.reservedBytes >= res.reservedBytes
            ? res.reservedBytes
            : usage.reservedBytes;

        await tx.documentStorageUsage.update({
          where: { organizationId: params.organizationId },
          data: {
            reservedBytes: usage.reservedBytes - releaseAmt,
          },
        });

        return true;
      },
      externalTx,
    );
  }

  async markVersionReservationFailedCleanupPending(params: {
    organizationId: string;
    reservationId: string;
    leaseOwnerToken?: string;
    recoveryClaimToken?: string;
    failureReason: string;
  }): Promise<void> {
    const now = new Date();
    await this.withOrganizationQuotaLock(params.organizationId, async (tx) => {
      await tx.documentStorageReservation.updateMany({
        where: {
          id: params.reservationId,
          organizationId: params.organizationId,
          ...(params.leaseOwnerToken
            ? { leaseOwnerToken: params.leaseOwnerToken }
            : {}),
          ...(params.recoveryClaimToken
            ? { recoveryClaimToken: params.recoveryClaimToken }
            : {}),
          quotaCommitted: false,
          quotaReleased: false,
        },
        data: {
          status: 'FAILED',
          cleanupPending: true,
          cleanupState: 'FAILED_RETRYABLE',
          lastCleanupAttemptAt: now,
          lastCleanupResult: params.failureReason.slice(0, 500),
          cleanupRetryEligibleAt: now,
          failureReason: params.failureReason.slice(0, 500),
          leaseOwnerToken: null,
          leaseExpiresAt: null,
          recoveryClaimToken: null,
          recoveryClaimExpiresAt: null,
        },
      });
    });
  }
}
