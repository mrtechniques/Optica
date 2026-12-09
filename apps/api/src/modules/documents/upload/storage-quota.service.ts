import {
  BadRequestException,
  Injectable,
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

  async reconcileUsage(organizationId: string) {
    const updated = await this.withOrganizationQuotaLock(
      organizationId,
      async (tx) => {
        const [
          logicalDocsCount,
          versionAgg,
          archivedVersionAgg,
          outstandingSessions,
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
        ]);

        const usedBytes = BigInt(versionAgg._sum.fileSizeBytes ?? 0);
        const reservedBytes = BigInt(
          outstandingSessions._sum.reservedBytes ?? 0,
        );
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
}
