import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ALL_OPTICA_PERMISSIONS } from '@optica/shared';
import { uuidSchema } from '@optica/validators';
import {
  AuthenticatedUser,
  FullTenantContext,
} from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface ResolveContextInput {
  authUser: AuthenticatedUser;
  requestedOrganizationId?: string;
  requestedBranchId?: string;
  skipOrganizationCheck?: boolean;
  requireBranch?: boolean;
  requestId?: string;
  ipAddress?: string;
}

@Injectable()
export class TenantContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async resolveForRequest(
    input: ResolveContextInput,
  ): Promise<FullTenantContext | undefined> {
    const {
      authUser,
      requestedOrganizationId,
      requestedBranchId,
      skipOrganizationCheck = false,
      requireBranch = false,
    } = input;

    const user = await this.prisma.user.findUnique({
      where: { id: authUser.userId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        isSuperAdmin: true,
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is inactive or unavailable');
    }

    if (requestedOrganizationId !== undefined) {
      const parsedOrgId = uuidSchema.safeParse(requestedOrganizationId);
      if (!parsedOrgId.success) {
        throw new BadRequestException('Invalid X-Organization-Id header');
      }
    }

    if (requestedBranchId !== undefined) {
      const parsedBranchId = uuidSchema.safeParse(requestedBranchId);
      if (!parsedBranchId.success) {
        throw new BadRequestException('Invalid X-Branch-Id header');
      }
    }

    let organizationId = requestedOrganizationId;
    let membershipDefaultBranchId: string | null = null;

    if (organizationId) {
      if (!user.isSuperAdmin) {
        const membership = await this.prisma.organizationMembership.findUnique({
          where: {
            organizationId_userId: {
              organizationId,
              userId: user.id,
            },
          },
          select: { status: true, defaultBranchId: true },
        });

        if (!membership || membership.status !== 'ACTIVE') {
          await this.auditService.log({
            organizationId,
            actorUserId: user.id,
            action: 'TENANT_ACCESS_DENIED',
            entityType: 'Organization',
            entityId: organizationId,
            ipAddress: input.ipAddress,
            requestId: input.requestId,
          });
          throw new ForbiddenException(
            'Cross-tenant access denied or organization membership inactive',
          );
        }
        membershipDefaultBranchId = membership.defaultBranchId;
      }
    } else {
      const firstMembership =
        await this.prisma.organizationMembership.findFirst({
          where: {
            userId: user.id,
            status: 'ACTIVE',
            organization: {
              status: 'ACTIVE',
              deletedAt: null,
            },
          },
          orderBy: { createdAt: 'asc' },
          select: { organizationId: true, defaultBranchId: true },
        });

      if (!firstMembership) {
        if (skipOrganizationCheck) {
          return undefined;
        }
        throw new ForbiddenException(
          'No active organization membership found for user',
        );
      }

      organizationId = firstMembership.organizationId;
      membershipDefaultBranchId = firstMembership.defaultBranchId;
    }

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        slug: true,
        defaultBranchId: true,
        status: true,
        deletedAt: true,
        subscription: {
          select: {
            status: true,
            branchLimitOverride: true,
            plan: {
              select: {
                code: true,
                maxBranches: true,
                includedModules: true,
              },
            },
          },
        },
        moduleActivations: {
          where: { isEnabled: true },
          select: { moduleKey: true },
        },
      },
    });

    if (
      !organization ||
      organization.deletedAt !== null ||
      organization.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException('Organization is inactive or not found');
    }

    const ownerRecord = await this.prisma.organizationOwner.findUnique({
      where: {
        organizationId_userId: {
          organizationId: organization.id,
          userId: user.id,
        },
      },
      select: { id: true },
    });

    const isOwner = Boolean(ownerRecord);
    const hasAllBranchesAccess = user.isSuperAdmin || isOwner;

    let authorizedBranches: FullTenantContext['authorizedBranches'] = [];
    let defaultAssignedBranchId: string | null = null;

    if (hasAllBranchesAccess) {
      const allBranches = await this.prisma.branch.findMany({
        where: {
          organizationId: organization.id,
          isActive: true,
          deletedAt: null,
        },
        orderBy: [{ isHeadquarters: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          code: true,
          name: true,
          isHeadquarters: true,
        },
      });
      authorizedBranches = allBranches.map((branch) => ({
        ...branch,
        isManager: true,
      }));
    } else {
      const userBranches = await this.prisma.userBranch.findMany({
        where: {
          organizationId: organization.id,
          userId: user.id,
          branch: {
            isActive: true,
            deletedAt: null,
          },
        },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: {
          isManager: true,
          isDefault: true,
          branch: {
            select: {
              id: true,
              code: true,
              name: true,
              isHeadquarters: true,
            },
          },
        },
      });

      authorizedBranches = userBranches.map((ub) => ({
        id: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        isHeadquarters: ub.branch.isHeadquarters,
        isManager: ub.isManager,
      }));

      const defaultRecord = userBranches.find((ub) => ub.isDefault);
      defaultAssignedBranchId = defaultRecord?.branch.id ?? null;
    }

    let activeBranchId: string | null = null;
    let activeBranchName: string | null = null;

    if (requestedBranchId) {
      const matched = authorizedBranches.find(
        (branch) => branch.id === requestedBranchId,
      );
      if (!matched) {
        await this.auditService.log({
          organizationId: organization.id,
          branchId: null,
          actorUserId: user.id,
          action: 'BRANCH_ACCESS_DENIED',
          entityType: 'Branch',
          entityId: requestedBranchId,
          ipAddress: input.ipAddress,
          requestId: input.requestId,
        });
        throw new ForbiddenException('Access to the selected branch is denied');
      }
      activeBranchId = matched.id;
      activeBranchName = matched.name;
    } else if (requireBranch) {
      const candidateId =
        defaultAssignedBranchId ??
        membershipDefaultBranchId ??
        organization.defaultBranchId ??
        (authorizedBranches.length === 1 ? authorizedBranches[0].id : null);

      const matched = candidateId
        ? authorizedBranches.find((b) => b.id === candidateId)
        : undefined;

      if (!matched) {
        throw new BadRequestException(
          'Active branch selection (X-Branch-Id) is required',
        );
      }
      activeBranchId = matched.id;
      activeBranchName = matched.name;
    }

    const userRoles = await this.prisma.userRole.findMany({
      where: {
        organizationId: organization.id,
        userId: user.id,
        role: {
          isActive: true,
          deletedAt: null,
        },
        OR: [
          { branchId: null },
          ...(activeBranchId ? [{ branchId: activeBranchId }] : []),
        ],
      },
      select: {
        branchId: true,
        role: {
          select: {
            id: true,
            code: true,
            name: true,
            permissions: {
              select: { permissionKey: true },
            },
          },
        },
      },
    });

    const roles = userRoles.map((ur) => ({
      id: ur.role.id,
      code: ur.role.code,
      name: ur.role.name,
      branchId: ur.branchId,
    }));

    const permissions: string[] = hasAllBranchesAccess
      ? [...ALL_OPTICA_PERMISSIONS]
      : Array.from(
          new Set(
            userRoles.flatMap((ur) =>
              ur.role.permissions.map((p) => p.permissionKey),
            ),
          ),
        );

    const enabledModules = organization.moduleActivations.map(
      (ma) => ma.moduleKey,
    );

    const maxBranches =
      organization.subscription?.branchLimitOverride ??
      organization.subscription?.plan.maxBranches ??
      null;

    return {
      userId: user.id,
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      isSuperAdmin: user.isSuperAdmin,
      isOwner,
      scopeMode: hasAllBranchesAccess ? 'all_branches' : 'assigned_branches',
      activeBranchId,
      activeBranchName,
      authorizedBranchIds: authorizedBranches.map((b) => b.id),
      authorizedBranches,
      roles,
      permissions,
      enabledModules,
      subscriptionStatus: organization.subscription?.status ?? null,
      planCode: organization.subscription?.plan.code ?? null,
      maxBranches,
    };
  }
}
