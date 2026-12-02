import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AssignEmployeeBranchesDto } from './dto/employee-branch.dto';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listEmployees(context: FullTenantContext) {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: {
        organizationId: context.organizationId,
        status: { not: 'REMOVED' },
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
              where: { organizationId: context.organizationId },
              include: {
                role: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
      },
    });

    return memberships.map((m) => ({
      userId: m.user.id,
      email: m.user.email,
      firstName: m.user.firstName,
      lastName: m.user.lastName,
      phone: m.user.phone,
      status: m.user.status,
      membershipStatus: m.status,
      defaultBranchId: m.defaultBranchId,
      isOwner: m.user.ownedOrganizations.length > 0,
      branches: m.user.userBranches.map((ub) => ({
        branchId: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        isActive: ub.branch.isActive,
        isManager: ub.isManager,
        isDefault: ub.isDefault,
      })),
      roles: m.user.userRoles.map((ur) => ({
        id: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
        branchId: ur.branchId,
      })),
    }));
  }

  async getEmployeeBranches(context: FullTenantContext, userId: string) {
    const membership = await this.assertOrgMember(
      context.organizationId,
      userId,
    );

    const ownerRecord = await this.prisma.organizationOwner.findUnique({
      where: {
        organizationId_userId: {
          organizationId: context.organizationId,
          userId,
        },
      },
      select: { id: true },
    });

    const assignments = await this.prisma.userBranch.findMany({
      where: {
        organizationId: context.organizationId,
        userId,
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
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
    });

    return {
      userId,
      organizationId: context.organizationId,
      isOwner: Boolean(ownerRecord),
      defaultBranchId: membership.defaultBranchId,
      branches: assignments.map((a) => ({
        branchId: a.branch.id,
        code: a.branch.code,
        name: a.branch.name,
        branchType: a.branch.branchType,
        isActive: a.branch.isActive,
        isHeadquarters: a.branch.isHeadquarters,
        isManager: a.isManager,
        isDefault: a.isDefault,
      })),
    };
  }

  async assignEmployeeBranches(
    context: FullTenantContext,
    userId: string,
    dto: AssignEmployeeBranchesDto,
  ) {
    await this.assertOrgMember(context.organizationId, userId);

    const uniqueBranchIds = Array.from(new Set(dto.branchIds));

    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      uniqueBranchIds.some((id) => !context.authorizedBranchIds.includes(id))
    ) {
      throw new ForbiddenException(
        'Cannot assign employee to branches outside your authorized scope',
      );
    }

    const validBranches = await this.prisma.branch.findMany({
      where: {
        id: { in: uniqueBranchIds },
        organizationId: context.organizationId,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (validBranches.length !== uniqueBranchIds.length) {
      throw new BadRequestException(
        'One or more target branches are invalid, inactive, or belong to another organization',
      );
    }

    if (dto.defaultBranchId && !uniqueBranchIds.includes(dto.defaultBranchId)) {
      throw new BadRequestException(
        'defaultBranchId must be included in branchIds',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (dto.defaultBranchId) {
        await tx.userBranch.updateMany({
          where: {
            organizationId: context.organizationId,
            userId,
          },
          data: { isDefault: false },
        });
      }

      for (const branchId of uniqueBranchIds) {
        const isDefault = dto.defaultBranchId
          ? branchId === dto.defaultBranchId
          : false;
        await tx.userBranch.upsert({
          where: {
            organizationId_userId_branchId: {
              organizationId: context.organizationId,
              userId,
              branchId,
            },
          },
          update: {
            ...(dto.isManager !== undefined
              ? { isManager: dto.isManager }
              : {}),
            ...(dto.defaultBranchId ? { isDefault } : {}),
          },
          create: {
            organizationId: context.organizationId,
            userId,
            branchId,
            isManager: dto.isManager ?? false,
            isDefault,
            assignedById: context.userId,
          },
        });
      }

      if (dto.defaultBranchId) {
        await tx.organizationMembership.update({
          where: {
            organizationId_userId: {
              organizationId: context.organizationId,
              userId,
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
      action: 'EMPLOYEE_BRANCHES_ASSIGNED',
      entityType: 'User',
      entityId: userId,
      metadata: {
        branchIds: uniqueBranchIds,
        isManager: dto.isManager ?? false,
      },
    });

    return this.getEmployeeBranches(context, userId);
  }

  async removeEmployeeBranch(
    context: FullTenantContext,
    userId: string,
    branchId: string,
  ) {
    await this.assertOrgMember(context.organizationId, userId);

    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException(
        'Cannot remove employee from a branch outside your authorized scope',
      );
    }

    const assignment = await this.prisma.userBranch.findUnique({
      where: {
        organizationId_userId_branchId: {
          organizationId: context.organizationId,
          userId,
          branchId,
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException(
        'Employee branch assignment not found in this organization',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userBranch.delete({
        where: { id: assignment.id },
      });

      await tx.branch.updateMany({
        where: {
          id: branchId,
          organizationId: context.organizationId,
          managerId: userId,
        },
        data: { managerId: null },
      });

      await tx.organizationMembership.updateMany({
        where: {
          organizationId: context.organizationId,
          userId,
          defaultBranchId: branchId,
        },
        data: { defaultBranchId: null },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'EMPLOYEE_BRANCH_REMOVED',
      entityType: 'User',
      entityId: userId,
      metadata: { branchId },
    });

    return this.getEmployeeBranches(context, userId);
  }

  private async assertOrgMember(organizationId: string, userId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
    });

    if (!membership || membership.status === 'REMOVED') {
      throw new ForbiddenException(
        'Target user does not belong to the active organization',
      );
    }

    return membership;
  }
}
