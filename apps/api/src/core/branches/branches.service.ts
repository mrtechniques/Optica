import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';

function normalizeOptional(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listAuthorizedBranches(
    context: FullTenantContext,
    includeInactive = false,
  ) {
    const canSeeAll = context.isOwner || context.isSuperAdmin;

    const branches = await this.prisma.branch.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        ...(canSeeAll
          ? includeInactive
            ? {}
            : { isActive: true }
          : {
              id: { in: context.authorizedBranchIds },
              isActive: true,
            }),
      },
      orderBy: [{ isHeadquarters: 'desc' }, { createdAt: 'asc' }],
      include: {
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: { userBranches: true },
        },
      },
    });

    return {
      organizationId: context.organizationId,
      scopeMode: context.scopeMode,
      maxBranches: context.maxBranches,
      branches: branches.map((b) => ({
        ...b,
        employeeCount: b._count.userBranches,
        _count: undefined,
      })),
    };
  }

  async createBranch(context: FullTenantContext, dto: CreateBranchDto) {
    const normalizedCode = dto.code.trim().toUpperCase();

    const subscription = await this.prisma.subscription.findUnique({
      where: { organizationId: context.organizationId },
      include: { plan: true },
    });

    if (
      subscription &&
      subscription.status !== 'ACTIVE' &&
      subscription.status !== 'TRIAL'
    ) {
      throw new ForbiddenException(
        'Active subscription required to create branches',
      );
    }

    const effectiveBranchLimit =
      subscription?.branchLimitOverride ??
      subscription?.plan.maxBranches ??
      null;

    if (effectiveBranchLimit !== null) {
      const currentBranchCount = await this.prisma.branch.count({
        where: {
          organizationId: context.organizationId,
          deletedAt: null,
        },
      });

      if (currentBranchCount >= effectiveBranchLimit) {
        throw new ForbiddenException(
          `Branch limit (${effectiveBranchLimit}) reached for current subscription plan`,
        );
      }
    }

    const duplicate = await this.prisma.branch.findUnique({
      where: {
        organizationId_code: {
          organizationId: context.organizationId,
          code: normalizedCode,
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `Branch code "${normalizedCode}" already exists in this organization`,
      );
    }

    if (dto.managerId) {
      await this.assertActiveOrgMember(context.organizationId, dto.managerId);
    }

    const branch = await this.prisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          organizationId: context.organizationId,
          code: normalizedCode,
          name: dto.name.trim(),
          branchType: dto.branchType ?? 'RETAIL_AND_CLINIC',
          contactPerson: normalizeOptional(dto.contactPerson) ?? null,
          phone: normalizeOptional(dto.phone) ?? null,
          email: normalizeOptional(dto.email)?.toLowerCase() ?? null,
          addressLine1: normalizeOptional(dto.addressLine1) ?? null,
          addressLine2: normalizeOptional(dto.addressLine2) ?? null,
          city: normalizeOptional(dto.city) ?? null,
          state: normalizeOptional(dto.state) ?? null,
          postalCode: normalizeOptional(dto.postalCode) ?? null,
          gstin: normalizeOptional(dto.gstin)?.toUpperCase() ?? null,
          openingDate: dto.openingDate ? new Date(dto.openingDate) : null,
          managerId: dto.managerId ?? null,
          isHeadquarters: dto.isHeadquarters ?? false,
          isActive: true,
        },
      });

      if (dto.managerId) {
        await tx.userBranch.upsert({
          where: {
            organizationId_userId_branchId: {
              organizationId: context.organizationId,
              userId: dto.managerId,
              branchId: created.id,
            },
          },
          update: { isManager: true },
          create: {
            organizationId: context.organizationId,
            userId: dto.managerId,
            branchId: created.id,
            isManager: true,
            assignedById: context.userId,
          },
        });
      }

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: branch.id,
      actorUserId: context.userId,
      action: 'BRANCH_CREATED',
      entityType: 'Branch',
      entityId: branch.id,
      metadata: {
        code: branch.code,
        name: branch.name,
        branchType: branch.branchType,
        managerId: branch.managerId,
      },
    });

    return branch;
  }

  async getBranchDetails(context: FullTenantContext, branchId: string) {
    const branch = await this.findAccessibleBranchOrThrow(context, branchId);

    const [organization, assignedCount] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: context.organizationId },
        select: { defaultBranchId: true },
      }),
      this.prisma.userBranch.count({
        where: {
          organizationId: context.organizationId,
          branchId: branch.id,
        },
      }),
    ]);

    return {
      ...branch,
      isDefault: organization?.defaultBranchId === branch.id,
      employeeCount: assignedCount,
    };
  }

  async updateBranch(
    context: FullTenantContext,
    branchId: string,
    dto: UpdateBranchDto,
  ) {
    const existing = await this.findAccessibleBranchOrThrow(context, branchId);

    const normalizedCode =
      dto.code !== undefined ? dto.code.trim().toUpperCase() : undefined;

    if (normalizedCode && normalizedCode !== existing.code) {
      const collision = await this.prisma.branch.findFirst({
        where: {
          organizationId: context.organizationId,
          code: normalizedCode,
          id: { not: branchId },
        },
        select: { id: true },
      });
      if (collision) {
        throw new ConflictException(
          `Branch code "${normalizedCode}" already exists in this organization`,
        );
      }
    }

    if (dto.setAsDefault && !existing.isActive) {
      throw new BadRequestException(
        'Cannot set an inactive branch as the organization default branch',
      );
    }

    const data: Prisma.BranchUpdateInput = {
      ...(normalizedCode !== undefined ? { code: normalizedCode } : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.branchType !== undefined ? { branchType: dto.branchType } : {}),
      ...(dto.contactPerson !== undefined
        ? { contactPerson: normalizeOptional(dto.contactPerson) }
        : {}),
      ...(dto.phone !== undefined
        ? { phone: normalizeOptional(dto.phone) }
        : {}),
      ...(dto.email !== undefined
        ? { email: normalizeOptional(dto.email)?.toLowerCase() ?? null }
        : {}),
      ...(dto.addressLine1 !== undefined
        ? { addressLine1: normalizeOptional(dto.addressLine1) }
        : {}),
      ...(dto.addressLine2 !== undefined
        ? { addressLine2: normalizeOptional(dto.addressLine2) }
        : {}),
      ...(dto.city !== undefined ? { city: normalizeOptional(dto.city) } : {}),
      ...(dto.state !== undefined
        ? { state: normalizeOptional(dto.state) }
        : {}),
      ...(dto.postalCode !== undefined
        ? { postalCode: normalizeOptional(dto.postalCode) }
        : {}),
      ...(dto.gstin !== undefined
        ? { gstin: normalizeOptional(dto.gstin)?.toUpperCase() ?? null }
        : {}),
      ...(dto.openingDate !== undefined
        ? {
            openingDate: dto.openingDate ? new Date(dto.openingDate) : null,
          }
        : {}),
      ...(dto.isHeadquarters !== undefined
        ? { isHeadquarters: dto.isHeadquarters }
        : {}),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.update({
        where: { id: branchId },
        data,
      });

      if (dto.setAsDefault) {
        await tx.organization.update({
          where: { id: context.organizationId },
          data: { defaultBranchId: branch.id },
        });
      }

      return branch;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: updated.id,
      actorUserId: context.userId,
      action: 'BRANCH_UPDATED',
      entityType: 'Branch',
      entityId: updated.id,
      metadata: {
        updatedFields: Object.keys(dto).filter(
          (key) => dto[key as keyof UpdateBranchDto] !== undefined,
        ),
      },
    });

    return this.getBranchDetails(context, updated.id);
  }

  async updateBranchStatus(
    context: FullTenantContext,
    branchId: string,
    isActive: boolean,
  ) {
    const existing = await this.findAccessibleBranchOrThrow(context, branchId);

    if (!isActive) {
      const organization = await this.prisma.organization.findUnique({
        where: { id: context.organizationId },
        select: { defaultBranchId: true },
      });

      if (organization?.defaultBranchId === existing.id) {
        throw new BadRequestException(
          'Cannot deactivate the organization default branch. Set another branch as default first.',
        );
      }

      const otherActiveCount = await this.prisma.branch.count({
        where: {
          organizationId: context.organizationId,
          id: { not: existing.id },
          isActive: true,
          deletedAt: null,
        },
      });

      if (otherActiveCount === 0) {
        throw new BadRequestException(
          'Cannot deactivate the last active branch in the organization',
        );
      }
    }

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: { isActive },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: updated.id,
      actorUserId: context.userId,
      action: isActive ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
      entityType: 'Branch',
      entityId: updated.id,
      metadata: { code: updated.code, isActive },
    });

    return updated;
  }

  async assignBranchManager(
    context: FullTenantContext,
    branchId: string,
    managerUserId: string,
  ) {
    const existing = await this.findAccessibleBranchOrThrow(context, branchId);
    await this.assertActiveOrgMember(context.organizationId, managerUserId);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (existing.managerId && existing.managerId !== managerUserId) {
        await tx.userBranch.updateMany({
          where: {
            organizationId: context.organizationId,
            branchId,
            userId: existing.managerId,
          },
          data: { isManager: false },
        });
      }

      await tx.userBranch.upsert({
        where: {
          organizationId_userId_branchId: {
            organizationId: context.organizationId,
            userId: managerUserId,
            branchId,
          },
        },
        update: { isManager: true },
        create: {
          organizationId: context.organizationId,
          userId: managerUserId,
          branchId,
          isManager: true,
          assignedById: context.userId,
        },
      });

      return tx.branch.update({
        where: { id: branchId },
        data: { managerId: managerUserId },
        include: {
          manager: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'BRANCH_MANAGER_ASSIGNED',
      entityType: 'Branch',
      entityId: branchId,
      metadata: {
        previousManagerId: existing.managerId,
        newManagerId: managerUserId,
      },
    });

    return updated;
  }

  async getBranchEmployees(context: FullTenantContext, branchId: string) {
    await this.findAccessibleBranchOrThrow(context, branchId);

    const assignments = await this.prisma.userBranch.findMany({
      where: {
        organizationId: context.organizationId,
        branchId,
      },
      orderBy: [{ isManager: 'desc' }, { createdAt: 'asc' }],
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            userRoles: {
              where: {
                organizationId: context.organizationId,
                OR: [{ branchId: null }, { branchId }],
              },
              include: {
                role: {
                  select: { id: true, code: true, name: true },
                },
              },
            },
          },
        },
      },
    });

    return assignments.map((a) => ({
      userId: a.user.id,
      email: a.user.email,
      firstName: a.user.firstName,
      lastName: a.user.lastName,
      phone: a.user.phone,
      status: a.user.status,
      isManager: a.isManager,
      isDefault: a.isDefault,
      assignedAt: a.createdAt,
      roles: a.user.userRoles.map((ur) => ({
        id: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
        branchId: ur.branchId,
      })),
    }));
  }

  async getBranchContext(context: FullTenantContext, branchId: string) {
    if (context.activeBranchId !== branchId) {
      throw new ForbiddenException(
        'Requested branch does not match active branch context',
      );
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: context.organizationId,
        isActive: true,
        deletedAt: null,
      },
    });

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    return {
      branch,
      scopeMode: context.scopeMode,
      roles: context.roles,
      permissions: context.permissions,
    };
  }

  private async findAccessibleBranchOrThrow(
    context: FullTenantContext,
    branchId: string,
  ) {
    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    if (!branch) {
      throw new ForbiddenException(
        'Branch not found in active organization or access denied',
      );
    }

    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branch.id)
    ) {
      throw new ForbiddenException('Access to the requested branch is denied');
    }

    return branch;
  }

  private async assertActiveOrgMember(organizationId: string, userId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      include: {
        user: {
          select: { id: true, status: true, deletedAt: true },
        },
      },
    });

    if (
      !membership ||
      membership.status !== 'ACTIVE' ||
      membership.user.deletedAt !== null ||
      membership.user.status !== 'ACTIVE'
    ) {
      throw new BadRequestException(
        'Target user is not an active member of this organization',
      );
    }
  }
}
