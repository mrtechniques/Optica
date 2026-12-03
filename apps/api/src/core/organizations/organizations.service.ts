import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GSTIN_REGEX } from '@optica/validators';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

function normalizeOptionalString(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getCurrentOrganization(context: FullTenantContext) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: context.organizationId,
        deletedAt: null,
      },
      include: {
        defaultBranch: {
          select: {
            id: true,
            code: true,
            name: true,
            isActive: true,
          },
        },
        subscription: {
          include: {
            plan: true,
          },
        },
        moduleActivations: {
          where: { isEnabled: true },
          orderBy: { moduleKey: 'asc' },
          select: {
            moduleKey: true,
            enabledAt: true,
          },
        },
      },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const [totalBranches, activeBranches, totalEmployees] = await Promise.all([
      this.prisma.branch.count({
        where: { organizationId: context.organizationId, deletedAt: null },
      }),
      this.prisma.branch.count({
        where: {
          organizationId: context.organizationId,
          isActive: true,
          deletedAt: null,
        },
      }),
      this.prisma.organizationMembership.count({
        where: {
          organizationId: context.organizationId,
          status: 'ACTIVE',
        },
      }),
    ]);

    const maxBranches =
      organization.subscription?.branchLimitOverride ??
      organization.subscription?.plan.maxBranches ??
      null;

    return {
      organization: {
        id: organization.id,
        code: organization.code,
        name: organization.name,
        slug: organization.slug,
        legalName: organization.legalName,
        businessType: organization.businessType,
        contactEmail: organization.contactEmail,
        contactPhone: organization.contactPhone,
        website: organization.website,
        addressLine1: organization.addressLine1,
        addressLine2: organization.addressLine2,
        city: organization.city,
        state: organization.state,
        postalCode: organization.postalCode,
        isGstRegistered: organization.isGstRegistered,
        gstin: organization.gstin,
        pan: organization.pan,
        registrationNumber: organization.registrationNumber,
        logoUrl: organization.logoUrl,
        defaultBranchId: organization.defaultBranchId,
        defaultBranch: organization.defaultBranch,
        countryCode: organization.countryCode,
        currencyCode: organization.currencyCode,
        timezone: organization.timezone,
        financialYearStartMonth: organization.financialYearStartMonth,
        allowPoSelfApproval: organization.allowPoSelfApproval,
        status: organization.status,
        createdAt: organization.createdAt,
        updatedAt: organization.updatedAt,
      },
      summary: {
        totalBranches,
        activeBranches,
        inactiveBranches: totalBranches - activeBranches,
        totalEmployees,
        maxBranches,
        remainingBranches:
          maxBranches === null
            ? null
            : Math.max(0, maxBranches - totalBranches),
      },
      subscription: organization.subscription
        ? {
            id: organization.subscription.id,
            status: organization.subscription.status,
            billingCycle: organization.subscription.billingCycle,
            branchLimitOverride: organization.subscription.branchLimitOverride,
            startsAt: organization.subscription.startsAt,
            endsAt: organization.subscription.endsAt,
            trialEndsAt: organization.subscription.trialEndsAt,
            plan: {
              id: organization.subscription.plan.id,
              code: organization.subscription.plan.code,
              name: organization.subscription.plan.name,
              maxBranches: organization.subscription.plan.maxBranches,
              maxUsers: organization.subscription.plan.maxUsers,
              includedModules: organization.subscription.plan.includedModules,
              monthlyPrice:
                organization.subscription.plan.monthlyPrice.toString(),
              annualPrice:
                organization.subscription.plan.annualPrice.toString(),
              currencyCode: organization.subscription.plan.currencyCode,
            },
          }
        : null,
      enabledModules: organization.moduleActivations.map((m) => m.moduleKey),
    };
  }

  async updateCurrentOrganization(
    context: FullTenantContext,
    dto: UpdateOrganizationDto,
  ) {
    if (!context.isOwner && !context.isSuperAdmin) {
      throw new ForbiddenException(
        'Only organization owners or platform administrators may update organization profile',
      );
    }

    const existing = await this.prisma.organization.findFirst({
      where: { id: context.organizationId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException('Organization not found');
    }

    const nextIsGstRegistered =
      dto.isGstRegistered !== undefined
        ? dto.isGstRegistered
        : existing.isGstRegistered;

    const normalizedGstin =
      dto.gstin !== undefined
        ? (normalizeOptionalString(dto.gstin)?.toUpperCase() ?? null)
        : existing.gstin;

    if (nextIsGstRegistered) {
      if (!normalizedGstin || !GSTIN_REGEX.test(normalizedGstin)) {
        throw new BadRequestException(
          'A valid 15-character GSTIN is required when GST registration is enabled',
        );
      }
    }

    const normalizedCode =
      dto.code !== undefined
        ? (normalizeOptionalString(dto.code)?.toUpperCase() ?? null)
        : undefined;

    if (normalizedCode) {
      const codeCollision = await this.prisma.organization.findFirst({
        where: {
          code: normalizedCode,
          id: { not: context.organizationId },
        },
        select: { id: true },
      });
      if (codeCollision) {
        throw new ConflictException(
          `Organization code "${normalizedCode}" is already in use`,
        );
      }
    }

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
          'Default branch must be an active branch belonging to this organization',
        );
      }
    }

    const data: Prisma.OrganizationUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.legalName !== undefined
        ? { legalName: normalizeOptionalString(dto.legalName) }
        : {}),
      ...(normalizedCode !== undefined ? { code: normalizedCode } : {}),
      ...(dto.businessType !== undefined
        ? { businessType: normalizeOptionalString(dto.businessType) }
        : {}),
      ...(dto.contactEmail !== undefined
        ? {
            contactEmail:
              normalizeOptionalString(dto.contactEmail)?.toLowerCase() ?? null,
          }
        : {}),
      ...(dto.contactPhone !== undefined
        ? { contactPhone: normalizeOptionalString(dto.contactPhone) }
        : {}),
      ...(dto.website !== undefined
        ? { website: normalizeOptionalString(dto.website) }
        : {}),
      ...(dto.addressLine1 !== undefined
        ? { addressLine1: normalizeOptionalString(dto.addressLine1) }
        : {}),
      ...(dto.addressLine2 !== undefined
        ? { addressLine2: normalizeOptionalString(dto.addressLine2) }
        : {}),
      ...(dto.city !== undefined
        ? { city: normalizeOptionalString(dto.city) }
        : {}),
      ...(dto.state !== undefined
        ? { state: normalizeOptionalString(dto.state) }
        : {}),
      ...(dto.postalCode !== undefined
        ? { postalCode: normalizeOptionalString(dto.postalCode) }
        : {}),
      ...(dto.countryCode !== undefined
        ? { countryCode: dto.countryCode.trim().toUpperCase() }
        : {}),
      ...(dto.currencyCode !== undefined
        ? { currencyCode: dto.currencyCode.trim().toUpperCase() }
        : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone.trim() } : {}),
      ...(dto.financialYearStartMonth !== undefined
        ? { financialYearStartMonth: dto.financialYearStartMonth }
        : {}),
      ...(dto.allowPoSelfApproval !== undefined
        ? { allowPoSelfApproval: dto.allowPoSelfApproval }
        : {}),
      ...(dto.isGstRegistered !== undefined
        ? { isGstRegistered: dto.isGstRegistered }
        : {}),
      ...(dto.gstin !== undefined || dto.isGstRegistered === false
        ? {
            gstin:
              dto.isGstRegistered === false && dto.gstin === undefined
                ? null
                : normalizedGstin,
          }
        : {}),
      ...(dto.pan !== undefined
        ? { pan: normalizeOptionalString(dto.pan)?.toUpperCase() ?? null }
        : {}),
      ...(dto.registrationNumber !== undefined
        ? {
            registrationNumber: normalizeOptionalString(dto.registrationNumber),
          }
        : {}),
      ...(dto.logoUrl !== undefined
        ? { logoUrl: normalizeOptionalString(dto.logoUrl) }
        : {}),
      ...(dto.defaultBranchId !== undefined
        ? {
            defaultBranch: dto.defaultBranchId
              ? { connect: { id: dto.defaultBranchId } }
              : { disconnect: true },
          }
        : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    };

    const updated = await this.prisma.organization.update({
      where: { id: context.organizationId },
      data,
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'ORGANIZATION_UPDATED',
      entityType: 'Organization',
      entityId: updated.id,
      metadata: {
        updatedFields: Object.keys(dto).filter(
          (key) => dto[key as keyof UpdateOrganizationDto] !== undefined,
        ),
      },
    });

    return this.getCurrentOrganization(context);
  }

  async getOrganizationBranches(context: FullTenantContext) {
    const canSeeAll = context.isOwner || context.isSuperAdmin;

    const branches = await this.prisma.branch.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        ...(canSeeAll ? {} : { id: { in: context.authorizedBranchIds } }),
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
      maxBranches: context.maxBranches,
      branches: branches.map((b) => ({
        ...b,
        employeeCount: b._count.userBranches,
        _count: undefined,
      })),
    };
  }

  async getOrganizationMembers(context: FullTenantContext) {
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
                role: {
                  select: { id: true, code: true, name: true },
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
        id: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
        branchId: ur.branchId,
      })),
    }));
  }
}
