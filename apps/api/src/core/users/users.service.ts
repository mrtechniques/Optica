import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PermissionResolverService } from '../permissions/permission-resolver.service';
import { PermissionsService } from '../permissions/permissions.service';
import {
  AssignUserRolesDto,
  ListUsersQueryDto,
  UpdateUserDto,
} from './dto/user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionsService: PermissionsService,
    private readonly permissionResolver: PermissionResolverService,
    private readonly auditService: AuditService,
  ) {}

  async listUsers(context: FullTenantContext, query: ListUsersQueryDto) {
    const search = query.search?.trim();

    const memberships = await this.prisma.organizationMembership.findMany({
      where: {
        organizationId: context.organizationId,
        ...(query.status
          ? { status: query.status }
          : { status: { not: 'REMOVED' } }),
        user: {
          deletedAt: null,
          ...(search
            ? {
                OR: [
                  { email: { contains: search, mode: 'insensitive' } },
                  { firstName: { contains: search, mode: 'insensitive' } },
                  { lastName: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
          ...(query.branchId
            ? {
                userBranches: {
                  some: {
                    organizationId: context.organizationId,
                    branchId: query.branchId,
                  },
                },
              }
            : {}),
          ...(query.roleId
            ? {
                userRoles: {
                  some: {
                    organizationId: context.organizationId,
                    roleId: query.roleId,
                  },
                },
              }
            : {}),
        },
      },
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            lastLoginAt: true,
            ownedOrganizations: {
              where: { organizationId: context.organizationId },
              select: { isPrimary: true },
            },
            userBranches: {
              where: { organizationId: context.organizationId },
              include: {
                branch: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    isActive: true,
                  },
                },
              },
            },
            userRoles: {
              where: {
                organizationId: context.organizationId,
                role: { deletedAt: null },
              },
              include: {
                branch: {
                  select: { id: true, code: true, name: true },
                },
                role: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    scope: true,
                    isActive: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      email: m.user.email,
      firstName: m.user.firstName,
      lastName: m.user.lastName,
      phone: m.user.phone,
      userStatus: m.user.status,
      membershipStatus: m.status,
      suspendedAt: m.suspendedAt,
      suspensionReason: m.suspensionReason,
      lastLoginAt: m.user.lastLoginAt,
      defaultBranchId: m.defaultBranchId,
      isOwner: m.user.ownedOrganizations.length > 0,
      isPrimaryOwner: m.user.ownedOrganizations[0]?.isPrimary ?? false,
      branches: m.user.userBranches.map((ub) => ({
        branchId: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        isActive: ub.branch.isActive,
        isManager: ub.isManager,
        isDefault: ub.isDefault,
      })),
      roles: m.user.userRoles.map((ur) => ({
        userRoleId: ur.id,
        roleId: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
        scope: ur.role.scope,
        isActive: ur.role.isActive,
        branchId: ur.branchId,
        branch: ur.branch,
      })),
    }));
  }

  async getUserDetails(context: FullTenantContext, targetUserId: string) {
    const membership = await this.assertOrgMembership(
      context.organizationId,
      targetUserId,
    );

    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        status: true,
        isSuperAdmin: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        ownedOrganizations: {
          where: { organizationId: context.organizationId },
          select: { isPrimary: true },
        },
        userBranches: {
          where: { organizationId: context.organizationId },
          include: {
            branch: {
              select: {
                id: true,
                code: true,
                name: true,
                branchType: true,
                isActive: true,
                isHeadquarters: true,
              },
            },
          },
        },
        userRoles: {
          where: {
            organizationId: context.organizationId,
            role: { deletedAt: null },
          },
          orderBy: { createdAt: 'asc' },
          include: {
            branch: { select: { id: true, code: true, name: true } },
            role: {
              include: {
                permissions: { select: { permissionKey: true } },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const [effective, auditHistory] = await Promise.all([
      this.permissionResolver.resolveEffectivePermissions({
        organizationId: context.organizationId,
        userId: targetUserId,
        branchId: context.activeBranchId,
      }),
      this.prisma.auditLog.findMany({
        where: {
          organizationId: context.organizationId,
          OR: [{ actorUserId: targetUserId }, { entityId: targetUserId }],
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          branchId: true,
          actorUserId: true,
          metadata: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        status: user.status,
        emailVerified: Boolean(user.emailVerifiedAt),
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
      membership: {
        id: membership.id,
        status: membership.status,
        defaultBranchId: membership.defaultBranchId,
        joinedAt: membership.joinedAt,
        suspendedAt: membership.suspendedAt,
        suspensionReason: membership.suspensionReason,
      },
      isOwner: user.ownedOrganizations.length > 0,
      isPrimaryOwner: user.ownedOrganizations[0]?.isPrimary ?? false,
      branches: user.userBranches.map((ub) => ({
        branchId: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        branchType: ub.branch.branchType,
        isActive: ub.branch.isActive,
        isHeadquarters: ub.branch.isHeadquarters,
        isManager: ub.isManager,
        isDefault: ub.isDefault,
      })),
      roles: user.userRoles.map((ur) => ({
        userRoleId: ur.id,
        roleId: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
        scope: ur.role.scope,
        isSystem: ur.role.isSystem,
        isActive: ur.role.isActive,
        branchId: ur.branchId,
        branch: ur.branch,
        permissionCount: ur.role.permissions.length,
        assignedAt: ur.createdAt,
      })),
      effectivePermissions: effective,
      auditHistory,
    };
  }

  async updateUser(
    context: FullTenantContext,
    targetUserId: string,
    dto: UpdateUserDto,
  ) {
    await this.assertOrgMembership(context.organizationId, targetUserId);
    await this.assertCanManageTargetUser(context, targetUserId);

    if (dto.defaultBranchId) {
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: dto.defaultBranchId,
          organizationId: context.organizationId,
          isActive: true,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException(
          'Default branch must be an active branch in this organization',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (
        dto.firstName !== undefined ||
        dto.lastName !== undefined ||
        dto.phone !== undefined
      ) {
        await tx.user.update({
          where: { id: targetUserId },
          data: {
            ...(dto.firstName !== undefined
              ? { firstName: dto.firstName.trim() }
              : {}),
            ...(dto.lastName !== undefined
              ? { lastName: dto.lastName.trim() }
              : {}),
            ...(dto.phone !== undefined
              ? { phone: dto.phone?.trim() || null }
              : {}),
          },
        });
      }

      if (dto.defaultBranchId !== undefined) {
        await tx.organizationMembership.update({
          where: {
            organizationId_userId: {
              organizationId: context.organizationId,
              userId: targetUserId,
            },
          },
          data: { defaultBranchId: dto.defaultBranchId },
        });
      }
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'User',
      entityId: targetUserId,
      metadata: {
        updatedFields: Object.keys(dto).filter(
          (k) => dto[k as keyof UpdateUserDto] !== undefined,
        ),
      },
    });

    return this.getUserDetails(context, targetUserId);
  }

  async assignUserRoles(
    context: FullTenantContext,
    targetUserId: string,
    dto: AssignUserRolesDto,
  ) {
    if (
      targetUserId === context.userId &&
      !context.isOwner &&
      !context.isSuperAdmin
    ) {
      throw new ForbiddenException(
        'Self-escalation denied: you cannot modify your own role assignments',
      );
    }

    await this.assertOrgMembership(context.organizationId, targetUserId);
    await this.assertCanManageTargetUser(context, targetUserId);

    const targetIsOwner = await this.isOrganizationOwner(
      context.organizationId,
      targetUserId,
    );

    const roleIds = Array.from(new Set(dto.assignments.map((a) => a.roleId)));
    const roles = await this.prisma.role.findMany({
      where: {
        id: { in: roleIds },
        organizationId: context.organizationId,
        isActive: true,
        deletedAt: null,
      },
      include: {
        permissions: { select: { permissionKey: true } },
      },
    });

    const roleMap = new Map(roles.map((r) => [r.id, r]));

    for (const item of dto.assignments) {
      const role = roleMap.get(item.roleId);
      if (!role) {
        throw new BadRequestException(
          'One or more roles are invalid, inactive, or belong to another organization',
        );
      }

      if (role.code === 'OWNER' && !context.isOwner && !context.isSuperAdmin) {
        throw new ForbiddenException(
          'Only organization owners may assign the OWNER role',
        );
      }

      const rolePerms = role.permissions.map((p) => p.permissionKey);
      this.permissionsService.assertWithinDelegationScope(context, rolePerms);

      if (role.scope === 'BRANCH') {
        if (!item.branchId) {
          throw new BadRequestException(
            `Branch-scoped role "${role.name}" requires a target branchId`,
          );
        }

        if (
          !context.isOwner &&
          !context.isSuperAdmin &&
          !context.authorizedBranchIds.includes(item.branchId)
        ) {
          throw new ForbiddenException(
            'Cannot assign roles for a branch outside your authorized scope',
          );
        }

        const branch = await this.prisma.branch.findFirst({
          where: {
            id: item.branchId,
            organizationId: context.organizationId,
            isActive: true,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!branch) {
          throw new BadRequestException(
            'Target branch is inactive or does not belong to this organization',
          );
        }

        if (!targetIsOwner) {
          const branchAccess = await this.prisma.userBranch.findUnique({
            where: {
              organizationId_userId_branchId: {
                organizationId: context.organizationId,
                userId: targetUserId,
                branchId: item.branchId,
              },
            },
            select: { id: true },
          });
          if (!branchAccess) {
            throw new BadRequestException(
              'Employee must be assigned to the target branch before assigning a branch-specific role',
            );
          }
        }
      } else {
        if (
          !context.isOwner &&
          !context.isSuperAdmin &&
          context.scopeMode !== 'all_branches'
        ) {
          throw new ForbiddenException(
            'Branch-scoped managers cannot assign organization-wide roles',
          );
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.assignments) {
        const role = roleMap.get(item.roleId)!;
        const resolvedBranchId =
          role.scope === 'BRANCH' ? (item.branchId ?? null) : null;

        const existing = await tx.userRole.findFirst({
          where: {
            organizationId: context.organizationId,
            userId: targetUserId,
            roleId: role.id,
            branchId: resolvedBranchId,
          },
          select: { id: true },
        });

        if (!existing) {
          await tx.userRole.create({
            data: {
              organizationId: context.organizationId,
              userId: targetUserId,
              roleId: role.id,
              branchId: resolvedBranchId,
              assignedById: context.userId,
            },
          });
        }
      }
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'ROLE_ASSIGNED',
      entityType: 'User',
      entityId: targetUserId,
      metadata: {
        assignments: dto.assignments.map((a) => ({
          roleId: a.roleId,
          branchId: a.branchId ?? null,
        })),
      },
    });

    return this.getUserDetails(context, targetUserId);
  }

  async removeUserRole(
    context: FullTenantContext,
    targetUserId: string,
    userRoleId: string,
  ) {
    if (
      targetUserId === context.userId &&
      !context.isOwner &&
      !context.isSuperAdmin
    ) {
      throw new ForbiddenException(
        'You cannot modify your own role assignments',
      );
    }

    await this.assertCanManageTargetUser(context, targetUserId);

    const assignment = await this.prisma.userRole.findFirst({
      where: {
        id: userRoleId,
        organizationId: context.organizationId,
        userId: targetUserId,
      },
      include: {
        role: { select: { id: true, code: true, name: true, scope: true } },
      },
    });

    if (!assignment) {
      throw new NotFoundException('Role assignment not found');
    }

    if (assignment.role.code === 'OWNER') {
      const targetIsOwner = await this.isOrganizationOwner(
        context.organizationId,
        targetUserId,
      );
      if (targetIsOwner) {
        throw new ForbiddenException(
          'Cannot remove OWNER role from an organization owner',
        );
      }
    }

    if (
      assignment.branchId &&
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(assignment.branchId)
    ) {
      throw new ForbiddenException(
        'Cannot remove a role assignment outside your authorized branch scope',
      );
    }

    await this.prisma.userRole.delete({
      where: { id: assignment.id },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: assignment.branchId ?? context.activeBranchId,
      actorUserId: context.userId,
      action: 'ROLE_REMOVED',
      entityType: 'User',
      entityId: targetUserId,
      metadata: {
        roleId: assignment.role.id,
        roleCode: assignment.role.code,
        branchId: assignment.branchId,
      },
    });

    return this.getUserDetails(context, targetUserId);
  }

  async getEffectivePermissions(
    context: FullTenantContext,
    targetUserId: string,
    branchId?: string,
  ) {
    await this.assertOrgMembership(context.organizationId, targetUserId);

    return this.permissionResolver.resolveEffectivePermissions({
      organizationId: context.organizationId,
      userId: targetUserId,
      branchId: branchId ?? context.activeBranchId,
    });
  }

  async suspendUser(
    context: FullTenantContext,
    targetUserId: string,
    reason: string,
  ) {
    if (targetUserId === context.userId) {
      throw new BadRequestException('You cannot suspend your own account');
    }

    await this.assertOrgMembership(context.organizationId, targetUserId);
    if (await this.isOrganizationOwner(context.organizationId, targetUserId)) {
      throw new ForbiddenException(
        'Organization owners cannot be suspended through employee controls',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.organizationMembership.update({
        where: {
          organizationId_userId: {
            organizationId: context.organizationId,
            userId: targetUserId,
          },
        },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspendedById: context.userId,
          suspensionReason: reason.trim(),
        },
      });

      await this.revokeOrgUserSessions(
        tx,
        context.organizationId,
        targetUserId,
        'employee_suspended',
      );
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'EMPLOYEE_SUSPENDED',
      entityType: 'User',
      entityId: targetUserId,
      metadata: { reason: reason.trim() },
    });

    return this.getUserDetails(context, targetUserId);
  }

  async reactivateUser(context: FullTenantContext, targetUserId: string) {
    const membership = await this.assertOrgMembership(
      context.organizationId,
      targetUserId,
      true,
    );

    if (membership.status === 'ACTIVE') {
      return this.getUserDetails(context, targetUserId);
    }

    await this.prisma.organizationMembership.update({
      where: {
        organizationId_userId: {
          organizationId: context.organizationId,
          userId: targetUserId,
        },
      },
      data: {
        status: 'ACTIVE',
        suspendedAt: null,
        suspendedById: null,
        suspensionReason: null,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'EMPLOYEE_REACTIVATED',
      entityType: 'User',
      entityId: targetUserId,
    });

    return this.getUserDetails(context, targetUserId);
  }

  async deactivateUser(context: FullTenantContext, targetUserId: string) {
    if (targetUserId === context.userId) {
      throw new BadRequestException(
        'You cannot deactivate your own membership',
      );
    }

    await this.assertOrgMembership(context.organizationId, targetUserId);
    if (await this.isOrganizationOwner(context.organizationId, targetUserId)) {
      throw new ForbiddenException(
        'Organization owners cannot be deactivated through employee controls',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.organizationMembership.update({
        where: {
          organizationId_userId: {
            organizationId: context.organizationId,
            userId: targetUserId,
          },
        },
        data: {
          status: 'REMOVED',
          suspendedAt: new Date(),
          suspendedById: context.userId,
          suspensionReason: 'membership_deactivated',
        },
      });

      await tx.branch.updateMany({
        where: {
          organizationId: context.organizationId,
          managerId: targetUserId,
        },
        data: { managerId: null },
      });

      await this.revokeOrgUserSessions(
        tx,
        context.organizationId,
        targetUserId,
        'membership_deactivated',
      );
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'EMPLOYEE_DEACTIVATED',
      entityType: 'User',
      entityId: targetUserId,
    });

    return { deactivated: true, userId: targetUserId };
  }

  private async revokeOrgUserSessions(
    tx: Pick<PrismaService, 'organizationMembership' | 'userSession'>,
    organizationId: string,
    userId: string,
    reason: string,
  ) {
    const remainingActiveMemberships = await tx.organizationMembership.count({
      where: {
        userId,
        organizationId: { not: organizationId },
        status: 'ACTIVE',
      },
    });

    await tx.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(remainingActiveMemberships > 0
          ? {
              OR: [
                { activeOrganizationId: organizationId },
                { activeOrganizationId: null },
              ],
            }
          : {}),
      },
      data: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    });
  }

  private async assertOrgMembership(
    organizationId: string,
    userId: string,
    includeRemoved = false,
  ) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
    });

    if (!membership || (!includeRemoved && membership.status === 'REMOVED')) {
      throw new ForbiddenException(
        'Target user does not belong to active organization',
      );
    }

    return membership;
  }

  private async isOrganizationOwner(organizationId: string, userId: string) {
    const owner = await this.prisma.organizationOwner.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { id: true },
    });
    return Boolean(owner);
  }

  private async assertCanManageTargetUser(
    context: FullTenantContext,
    targetUserId: string,
  ) {
    if (context.isOwner || context.isSuperAdmin) {
      return;
    }

    const targetIsOwner = await this.isOrganizationOwner(
      context.organizationId,
      targetUserId,
    );
    if (targetIsOwner) {
      throw new ForbiddenException(
        'Non-owners cannot modify organization owner accounts or permissions',
      );
    }
  }
}
