import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ALL_OPTICA_PERMISSIONS,
  OPTICA_MODULE_KEYS,
  PERMISSION_MODULE_MAP,
} from '@optica/shared';
import { PrismaService } from '../../database/prisma.service';

export interface EffectivePermissionRoleSource {
  userRoleId: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  scope: 'ORGANIZATION' | 'BRANCH';
  branchId: string | null;
  branchName: string | null;
  permissions: string[];
}

export interface EffectivePermissionsReport {
  userId: string;
  organizationId: string;
  branchId: string | null;
  membershipStatus: string;
  organizationStatus: string;
  subscriptionStatus: string | null;
  isOwner: boolean;
  isSuperAdmin: boolean;
  authorizedBranchIds: string[];
  enabledModules: string[];
  effectivePermissions: string[];
  roleSources: EffectivePermissionRoleSource[];
  blockedByInactiveModule: string[];
}

const CORE_ALWAYS_AVAILABLE_MODULES = new Set<string>([
  OPTICA_MODULE_KEYS.AUTH,
  OPTICA_MODULE_KEYS.ORGANIZATIONS,
  OPTICA_MODULE_KEYS.BRANCHES,
  OPTICA_MODULE_KEYS.USERS,
  OPTICA_MODULE_KEYS.ROLES,
  OPTICA_MODULE_KEYS.PERMISSIONS,
  OPTICA_MODULE_KEYS.SUBSCRIPTIONS,
  OPTICA_MODULE_KEYS.AUDIT,
]);

@Injectable()
export class PermissionResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveEffectivePermissions(input: {
    organizationId: string;
    userId: string;
    branchId?: string | null;
  }): Promise<EffectivePermissionsReport> {
    const { organizationId, userId, branchId = null } = input;

    const [user, organization, membership, ownerRecord] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, status: true, deletedAt: true, isSuperAdmin: true },
      }),
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          subscription: {
            select: {
              status: true,
              plan: { select: { includedModules: true } },
            },
          },
          moduleActivations: {
            where: { isEnabled: true },
            select: { moduleKey: true },
          },
        },
      }),
      this.prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
        select: { status: true },
      }),
      this.prisma.organizationOwner.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
        select: { id: true },
      }),
    ]);

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User not found');
    }
    if (!organization || organization.deletedAt !== null) {
      throw new NotFoundException('Organization not found');
    }
    if (!membership || membership.status === 'REMOVED') {
      throw new ForbiddenException('User does not belong to this organization');
    }

    const isOwner = Boolean(ownerRecord);
    const subscriptionStatus = organization.subscription?.status ?? null;
    const enabledModules = organization.moduleActivations.map(
      (m) => m.moduleKey,
    );
    const enabledModuleSet = new Set(enabledModules);
    const planModules = organization.subscription?.plan.includedModules ?? [];
    const planModuleSet =
      planModules.length > 0 ? new Set(planModules) : undefined;

    let authorizedBranchIds: string[] = [];
    if (isOwner || user.isSuperAdmin) {
      const branches = await this.prisma.branch.findMany({
        where: { organizationId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      authorizedBranchIds = branches.map((b) => b.id);
    } else {
      const userBranches = await this.prisma.userBranch.findMany({
        where: {
          organizationId,
          userId,
          branch: { isActive: true, deletedAt: null },
        },
        select: { branchId: true },
      });
      authorizedBranchIds = userBranches.map((ub) => ub.branchId);
    }

    if (branchId && !authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException(
        'User is not authorized for the requested branch',
      );
    }

    const isEligible =
      user.status === 'ACTIVE' &&
      organization.status === 'ACTIVE' &&
      membership.status === 'ACTIVE' &&
      (!subscriptionStatus ||
        subscriptionStatus === 'ACTIVE' ||
        subscriptionStatus === 'TRIAL' ||
        subscriptionStatus === 'GRACE_PERIOD');

    if (!isEligible) {
      return {
        userId,
        organizationId,
        branchId,
        membershipStatus: membership.status,
        organizationStatus: organization.status,
        subscriptionStatus,
        isOwner,
        isSuperAdmin: user.isSuperAdmin,
        authorizedBranchIds,
        enabledModules,
        effectivePermissions: [],
        roleSources: [],
        blockedByInactiveModule: [],
      };
    }

    const userRoles = await this.prisma.userRole.findMany({
      where: {
        organizationId,
        userId,
        role: { isActive: true, deletedAt: null },
        OR: [{ branchId: null }, ...(branchId ? [{ branchId }] : [])],
      },
      include: {
        branch: { select: { name: true } },
        role: {
          include: {
            permissions: { select: { permissionKey: true } },
          },
        },
      },
    });

    const roleSources: EffectivePermissionRoleSource[] = userRoles.map(
      (ur) => ({
        userRoleId: ur.id,
        roleId: ur.role.id,
        roleCode: ur.role.code,
        roleName: ur.role.name,
        scope: ur.role.scope,
        branchId: ur.branchId,
        branchName: ur.branch?.name ?? null,
        permissions: ur.role.permissions.map((p) => p.permissionKey),
      }),
    );

    const rawPermissions =
      isOwner || user.isSuperAdmin
        ? [...ALL_OPTICA_PERMISSIONS]
        : Array.from(
            new Set(roleSources.flatMap((source) => source.permissions)),
          );

    const effectivePermissions: string[] = [];
    const blockedByInactiveModule: string[] = [];

    for (const perm of rawPermissions) {
      const ownerModule = PERMISSION_MODULE_MAP[perm];
      if (!ownerModule || user.isSuperAdmin) {
        effectivePermissions.push(perm);
        continue;
      }

      const isModuleEnabled =
        enabledModuleSet.has(ownerModule) ||
        CORE_ALWAYS_AVAILABLE_MODULES.has(ownerModule);
      const isIncludedInPlan =
        !planModuleSet ||
        planModuleSet.has(ownerModule) ||
        CORE_ALWAYS_AVAILABLE_MODULES.has(ownerModule);

      if (isModuleEnabled && isIncludedInPlan) {
        effectivePermissions.push(perm);
      } else {
        blockedByInactiveModule.push(perm);
      }
    }

    return {
      userId,
      organizationId,
      branchId,
      membershipStatus: membership.status,
      organizationStatus: organization.status,
      subscriptionStatus,
      isOwner,
      isSuperAdmin: user.isSuperAdmin,
      authorizedBranchIds,
      enabledModules,
      effectivePermissions,
      roleSources,
      blockedByInactiveModule,
    };
  }
}
