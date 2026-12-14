import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  OrganizationStatusActionDto,
  ProvisionOrganizationDto,
  QueryPlatformOrganizationsDto,
  UpdateOrganizationPlatformDto,
} from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

@Injectable()
export class PlatformOrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly authService: PlatformAuthService,
  ) {}

  async list(query: QueryPlatformOrganizationsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.OrganizationWhereInput = {};

    if (query.status) {
      where.status = query.status as OrganizationStatus;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { legalName: { contains: term, mode: 'insensitive' } },
        { slug: { contains: term, mode: 'insensitive' } },
        { gstin: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              branches: true,
              memberships: true,
              salesInvoices: true,
              patients: true,
              moduleEntitlements: true,
            },
          },
        },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      items: items.map((org) => ({
        id: org.id,
        name: org.name,
        legalName: org.legalName,
        slug: org.slug,
        gstin: org.gstin,
        status: org.status,
        suspendedAt: org.suspendedAt,
        suspendedReason: org.suspendedReason,
        createdAt: org.createdAt,
        counts: {
          branches: org._count.branches,
          users: org._count.memberships,
          invoices: org._count.salesInvoices,
          patients: org._count.patients,
          entitlements: org._count.moduleEntitlements,
        },
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getById(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        branches: {
          orderBy: [{ isHeadquarters: 'desc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            code: true,
            isHeadquarters: true,
            isActive: true,
            city: true,
            state: true,
            createdAt: true,
          },
        },
        moduleActivations: {
          select: {
            id: true,
            moduleKey: true,
            isEnabled: true,
            updatedAt: true,
          },
        },
        moduleEntitlements: {
          include: {
            module: {
              select: {
                moduleKey: true,
                name: true,
                category: true,
                isCore: true,
              },
            },
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        _count: {
          select: {
            memberships: true,
            customers: true,
            patients: true,
            salesInvoices: true,
            appointments: true,
            spectacleOrders: true,
          },
        },
      },
    });

    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }

    return org;
  }

  async provision(
    dto: ProvisionOrganizationDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const slugBase = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const slug = `${slugBase || 'org'}-${Date.now().toString(36)}`;
    const ownerEmail = dto.ownerEmail.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: ownerEmail },
    });
    if (existingUser) {
      throw new ConflictException(
        `A tenant user with email ${ownerEmail} already exists`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          legalName: dto.legalName.trim(),
          slug,
          gstin: dto.gstin?.trim() ?? null,
          status: 'ACTIVE',
        },
      });

      const branch = await tx.branch.create({
        data: {
          organizationId: org.id,
          name: dto.primaryBranchName?.trim() || 'Main Branch',
          code: dto.primaryBranchCode?.trim().toUpperCase() || 'MAIN',
          isHeadquarters: true,
          isActive: true,
        },
      });

      const nameParts = dto.ownerFullName.trim().split(/\s+/);
      const firstName = nameParts[0] || 'Owner';
      const lastName = nameParts.slice(1).join(' ') || 'User';

      const ownerUser = await tx.user.create({
        data: {
          email: ownerEmail,
          firstName,
          lastName,
          phone: dto.ownerPhone?.trim() ?? null,
          passwordHash: this.authService.hashPassword(dto.ownerPassword),
          status: 'ACTIVE',
          isSuperAdmin: false,
        },
      });

      const ownerRole = await tx.role.create({
        data: {
          organizationId: org.id,
          name: 'OWNER',
          code: 'OWNER',
          description: 'Organization Owner (Provisioned by Platform)',
          isSystem: true,
        },
      });

      await tx.organizationMembership.create({
        data: {
          organizationId: org.id,
          userId: ownerUser.id,
          defaultBranchId: branch.id,
          status: 'ACTIVE',
          joinedAt: new Date(),
        },
      });

      await tx.organizationOwner.create({
        data: {
          organizationId: org.id,
          userId: ownerUser.id,
          isPrimary: true,
        },
      });

      await tx.userRole.create({
        data: {
          organizationId: org.id,
          userId: ownerUser.id,
          roleId: ownerRole.id,
        },
      });

      const moduleKeys = dto.enabledModules?.length
        ? dto.enabledModules
        : [
            'auth',
            'organizations',
            'branches',
            'sales',
            'inventory',
            'accounting',
            'documents',
          ];

      for (const moduleKey of moduleKeys) {
        await tx.moduleActivation.create({
          data: {
            organizationId: org.id,
            moduleKey,
            isEnabled: true,
          },
        });
      }

      await tx.organizationStatusHistory.create({
        data: {
          organizationId: org.id,
          previousStatus: 'NEW',
          newStatus: 'ACTIVE',
          reason: 'Provisioned by Platform Administrator',
          changedById: actor.id,
          changedByEmail: actor.email,
        },
      });

      return {
        org,
        branch,
        ownerUser: { id: ownerUser.id, email: ownerUser.email },
      };
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ORG_PROVISIONED',
      resourceType: 'Organization',
      resourceId: result.org.id,
      organizationId: result.org.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        name: result.org.name,
        ownerEmail: result.ownerUser.email,
      },
    });

    return result;
  }

  async update(
    organizationId: string,
    dto: UpdateOrganizationPlatformDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const existing = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.legalName !== undefined
          ? { legalName: dto.legalName.trim() }
          : {}),
        ...(dto.gstin !== undefined ? { gstin: dto.gstin.trim() || null } : {}),
        ...(dto.platformNotes !== undefined
          ? { platformNotes: dto.platformNotes }
          : {}),
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ORG_UPDATED',
      resourceType: 'Organization',
      resourceId: organizationId,
      organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: dto as unknown as Record<string, unknown>,
    });

    return updated;
  }

  async suspend(
    organizationId: string,
    dto: OrganizationStatusActionDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }
    if (org.status === 'SUSPENDED') {
      throw new BadRequestException('Organization is already suspended');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.organization.update({
        where: { id: organizationId },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspendedReason: dto.reason.trim(),
        },
      });

      await tx.organizationStatusHistory.create({
        data: {
          organizationId,
          previousStatus: org.status,
          newStatus: 'SUSPENDED',
          reason: dto.reason.trim(),
          changedById: actor.id,
          changedByEmail: actor.email,
        },
      });

      return saved;
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ORG_SUSPENDED',
      resourceType: 'Organization',
      resourceId: organizationId,
      organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        previousStatus: org.status,
        reason: dto.reason.trim(),
      },
    });

    return updated;
  }

  async reactivate(
    organizationId: string,
    dto: OrganizationStatusActionDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }
    if (org.status === 'ACTIVE') {
      throw new BadRequestException('Organization is already active');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.organization.update({
        where: { id: organizationId },
        data: {
          status: 'ACTIVE',
          suspendedAt: null,
          suspendedReason: null,
        },
      });

      await tx.organizationStatusHistory.create({
        data: {
          organizationId,
          previousStatus: org.status,
          newStatus: 'ACTIVE',
          reason: dto.reason.trim(),
          changedById: actor.id,
          changedByEmail: actor.email,
        },
      });

      return saved;
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ORG_REACTIVATED',
      resourceType: 'Organization',
      resourceId: organizationId,
      organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        previousStatus: org.status,
        reason: dto.reason.trim(),
      },
    });

    return updated;
  }

  async getStatusHistory(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, status: true },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }

    const history = await this.prisma.organizationStatusHistory.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return { organization: org, history };
  }
}
