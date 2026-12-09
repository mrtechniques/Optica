import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SubscriptionLimitsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUsageSummary(organizationId: string) {
    const [
      subscription,
      activeBranchesCount,
      activeUsersCount,
      monthlyInvoicesCount,
      storageUsage,
    ] = await Promise.all([
      this.prisma.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      }),
      this.prisma.branch.count({
        where: { organizationId, isActive: true, deletedAt: null },
      }),
      this.prisma.organizationMembership.count({
        where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } },
      }),
      this.prisma.salesInvoice.count({
        where: {
          organizationId,
          createdAt: {
            gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          },
        },
      }),
      this.prisma.documentStorageUsage.findUnique({
        where: { organizationId },
        select: { usedBytes: true },
      }),
    ]);

    const usedBytes = BigInt(storageUsage?.usedBytes ?? 0);
    const oneMb = BigInt(1024 * 1024);
    const storageUsedMb =
      usedBytes <= BigInt(0)
        ? 0
        : Math.max(1, Number((usedBytes + oneMb - BigInt(1)) / oneMb));

    const maxBranches =
      subscription?.branchLimitOverride ??
      subscription?.plan.maxBranches ??
      null;
    const maxUsers =
      subscription?.userLimitOverride ?? subscription?.plan.maxUsers ?? null;
    const maxStorageMb = subscription?.plan.maxStorageMb ?? null;
    const monthlyTransactionLimit =
      subscription?.plan.monthlyTransactionLimit ?? null;

    return {
      organizationId,
      subscriptionStatus: subscription?.status ?? null,
      planCode: subscription?.plan.code ?? null,
      limits: {
        maxBranches,
        maxUsers,
        maxStorageMb,
        monthlyTransactionLimit,
      },
      usage: {
        activeBranchesCount,
        activeUsersCount,
        monthlyInvoicesCount,
        storageUsedMb,
      },
      warnings: {
        branchesExceeded:
          maxBranches !== null && activeBranchesCount > maxBranches,
        usersExceeded: maxUsers !== null && activeUsersCount > maxUsers,
      },
    };
  }

  async assertCanCreateBranch(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<void> {
    const subscription = await tx.subscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    });

    if (
      subscription &&
      !['ACTIVE', 'TRIAL', 'GRACE_PERIOD'].includes(subscription.status)
    ) {
      throw new ForbiddenException(
        'Active, Trial, or Grace-period subscription required to create branches',
      );
    }

    const limit =
      subscription?.branchLimitOverride ??
      subscription?.plan.maxBranches ??
      null;
    if (limit === null) return;

    const currentCount = await tx.branch.count({
      where: { organizationId, deletedAt: null },
    });
    if (currentCount >= limit) {
      throw new ForbiddenException(
        `Branch limit (${limit}) reached for your current subscription plan. Upgrade required.`,
      );
    }
  }

  async assertCanAddUser(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<void> {
    const subscription = await tx.subscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    });

    if (
      subscription &&
      !['ACTIVE', 'TRIAL', 'GRACE_PERIOD'].includes(subscription.status)
    ) {
      throw new ForbiddenException(
        'Active, Trial, or Grace-period subscription required to invite or add staff',
      );
    }

    const limit =
      subscription?.userLimitOverride ?? subscription?.plan.maxUsers ?? null;
    if (limit === null) return;

    const currentCount = await tx.organizationMembership.count({
      where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } },
    });
    if (currentCount >= limit) {
      throw new ForbiddenException(
        `User limit (${limit}) reached for your current subscription plan. Upgrade required.`,
      );
    }
  }

  /**
   * Synchronize ModuleActivation from Plan includedModules while respecting
   * PlatformModule.isActiveGlobally and OrganizationModuleEntitlement overrides.
   * Never deletes tenant data.
   */
  async syncPlanModuleEntitlements(
    tx: Prisma.TransactionClient,
    organizationId: string,
    includedModules: string[],
  ): Promise<void> {
    const [platformModules, orgOverrides] = await Promise.all([
      tx.platformModule.findMany(),
      tx.organizationModuleEntitlement.findMany({ where: { organizationId } }),
    ]);

    const overrideMap = new Map(orgOverrides.map((o) => [o.moduleKey, o]));
    const globallyDisabled = new Set(
      platformModules
        .filter((m) => !m.isActiveGlobally)
        .map((m) => m.moduleKey),
    );
    const coreModules = new Set(
      platformModules.filter((m) => m.isCore).map((m) => m.moduleKey),
    );

    const includedSet = new Set(includedModules);

    for (const moduleKey of includedSet) {
      if (globallyDisabled.has(moduleKey)) continue;
      const override = overrideMap.get(moduleKey);
      if (override && !override.isEnabled) continue;

      await tx.moduleActivation.upsert({
        where: { organizationId_moduleKey: { organizationId, moduleKey } },
        update: { isEnabled: true },
        create: {
          organizationId,
          moduleKey,
          isEnabled: true,
          enabledAt: new Date(),
        },
      });
    }

    const existingActivations = await tx.moduleActivation.findMany({
      where: { organizationId, isEnabled: true },
    });

    for (const act of existingActivations) {
      if (coreModules.has(act.moduleKey)) continue;
      const override = overrideMap.get(act.moduleKey);
      if (override && override.isEnabled) continue;
      if (!includedSet.has(act.moduleKey)) {
        await tx.moduleActivation.update({
          where: { id: act.id },
          data: { isEnabled: false },
        });
      }
    }
  }
}
