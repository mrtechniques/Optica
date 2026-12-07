import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { OPTICA_MODULE_KEYS } from '@optica/shared';
import { PrismaService } from '../../database/prisma.service';
import {
  CreatePlatformModuleDto,
  ToggleOrgModuleEntitlementDto,
  UpdatePlatformModuleDto,
} from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

const MODULE_META: Record<
  string,
  { name: string; category: string; isCore: boolean; description: string }
> = {
  auth: {
    name: 'Authentication & Security',
    category: 'CORE',
    isCore: true,
    description: 'Core identity, JWT sessions, and security guardrails.',
  },
  organizations: {
    name: 'Organizations & Multi-Tenancy',
    category: 'CORE',
    isCore: true,
    description: 'Tenant profile, GSTIN, financial year, and isolation core.',
  },
  branches: {
    name: 'Branch Management',
    category: 'CORE',
    isCore: true,
    description: 'Multi-branch store and clinic locations.',
  },
  sales: {
    name: 'POS, Sales & GST Billing',
    category: 'RETAIL',
    isCore: true,
    description: 'Point of sale, GST invoicing, receipts, and returns.',
  },
  inventory: {
    name: 'Product Catalogue & Inventory',
    category: 'INVENTORY',
    isCore: true,
    description:
      'Frames, lenses, contact lenses, batches, and stock transfers.',
  },
  clinic: {
    name: 'Clinic & Eye Testing',
    category: 'CLINICAL',
    isCore: false,
    description:
      'Appointments, optometry queue, encounters, and prescriptions.',
  },
  spectacle_orders: {
    name: 'Spectacle Orders & Lab Management',
    category: 'OPERATIONS',
    isCore: false,
    description: 'Rx fitting jobs, outsourced labs, and delivery tracking.',
  },
  procurement: {
    name: 'Suppliers & Procurement',
    category: 'INVENTORY',
    isCore: false,
    description: 'Vendors, purchase orders, GRN, and purchase returns.',
  },
  accounting: {
    name: 'Accounting & Finance',
    category: 'FINANCE',
    isCore: false,
    description:
      'Double-entry vouchers, Tally ledgers, GST returns, P&L, Balance Sheet.',
  },
  notifications: {
    name: 'Notifications & Communication',
    category: 'ENGAGEMENT',
    isCore: false,
    description:
      'Email, SMS, WhatsApp, templates, reminders, and delivery logs.',
  },
  analytics: {
    name: 'Reports & Analytics',
    category: 'INTELLIGENCE',
    isCore: false,
    description:
      'Executive BI dashboards, custom reports, exports, and schedules.',
  },
};

@Injectable()
export class PlatformModulesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
  ) {}

  async onModuleInit() {
    await this.ensureDefaultCatalogue();
  }

  async ensureDefaultCatalogue() {
    const keys = Object.values(OPTICA_MODULE_KEYS);
    for (let index = 0; index < keys.length; index += 1) {
      const moduleKey = keys[index];
      const meta = MODULE_META[moduleKey] ?? {
        name: moduleKey
          .split('_')
          .map(
            (part) =>
              part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
          )
          .join(' '),
        category: 'OPERATIONS',
        isCore:
          moduleKey === OPTICA_MODULE_KEYS.AUTH ||
          moduleKey === OPTICA_MODULE_KEYS.ORGANIZATIONS,
        description: `OPTICA ${moduleKey} capability module.`,
      };
      await this.prisma.platformModule.upsert({
        where: { moduleKey },
        update: {},
        create: {
          moduleKey,
          name: meta.name,
          category: meta.category,
          isCore: meta.isCore,
          description: meta.description,
          isActiveGlobally: true,
          defaultEnabled: true,
          sortOrder: index + 1,
        },
      });
    }
  }

  async listModules() {
    const modules = await this.prisma.platformModule.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: { entitlements: true },
        },
      },
    });

    const activationCounts = await this.prisma.moduleActivation.groupBy({
      by: ['moduleKey', 'isEnabled'],
      _count: { _all: true },
    });

    const countMap = new Map<string, { enabled: number; disabled: number }>();
    for (const row of activationCounts) {
      const current = countMap.get(row.moduleKey) ?? {
        enabled: 0,
        disabled: 0,
      };
      if (row.isEnabled) {
        current.enabled += row._count._all;
      } else {
        current.disabled += row._count._all;
      }
      countMap.set(row.moduleKey, current);
    }

    return modules.map((mod) => ({
      ...mod,
      tenantActivationStats: countMap.get(mod.moduleKey) ?? {
        enabled: 0,
        disabled: 0,
      },
    }));
  }

  async createModule(
    dto: CreatePlatformModuleDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const moduleKey = dto.moduleKey.trim().toLowerCase();
    const existing = await this.prisma.platformModule.findUnique({
      where: { moduleKey },
    });
    if (existing) {
      throw new ConflictException(`Module key ${moduleKey} already exists`);
    }

    const created = await this.prisma.platformModule.create({
      data: {
        moduleKey,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        category: dto.category?.trim().toUpperCase() || 'OPERATIONS',
        isCore: dto.isCore ?? false,
        defaultEnabled: dto.defaultEnabled ?? true,
        sortOrder: dto.sortOrder ?? 100,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_MODULE_CREATED',
      resourceType: 'PlatformModule',
      resourceId: created.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { moduleKey: created.moduleKey },
    });

    return created;
  }

  async updateModule(
    id: string,
    dto: UpdatePlatformModuleDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const existing = await this.prisma.platformModule.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Platform module ${id} not found`);
    }
    if (existing.isCore && dto.isActiveGlobally === false) {
      throw new BadRequestException(
        'Core platform modules cannot be globally disabled',
      );
    }

    const updated = await this.prisma.platformModule.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.category !== undefined
          ? { category: dto.category.trim().toUpperCase() }
          : {}),
        ...(dto.isActiveGlobally !== undefined
          ? { isActiveGlobally: dto.isActiveGlobally }
          : {}),
        ...(dto.defaultEnabled !== undefined
          ? { defaultEnabled: dto.defaultEnabled }
          : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_MODULE_UPDATED',
      resourceType: 'PlatformModule',
      resourceId: id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { moduleKey: updated.moduleKey, changes: dto },
    });

    return updated;
  }

  async getModuleOrganizations(id: string) {
    const mod = await this.prisma.platformModule.findUnique({
      where: { id },
    });
    if (!mod) {
      throw new NotFoundException(`Platform module ${id} not found`);
    }

    const [activations, entitlements] = await Promise.all([
      this.prisma.moduleActivation.findMany({
        where: { moduleKey: mod.moduleKey },
        include: {
          organization: {
            select: { id: true, name: true, status: true },
          },
        },
      }),
      this.prisma.organizationModuleEntitlement.findMany({
        where: { moduleKey: mod.moduleKey },
        include: {
          organization: {
            select: { id: true, name: true, status: true },
          },
        },
      }),
    ]);

    return { module: mod, activations, entitlements };
  }

  async getOrganizationModules(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, status: true },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }

    const [catalogue, activations, entitlements] = await Promise.all([
      this.prisma.platformModule.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.moduleActivation.findMany({
        where: { organizationId },
      }),
      this.prisma.organizationModuleEntitlement.findMany({
        where: { organizationId },
      }),
    ]);

    const activationMap = new Map(activations.map((a) => [a.moduleKey, a]));
    const entitlementMap = new Map(entitlements.map((e) => [e.moduleKey, e]));

    const modules = catalogue.map((mod) => {
      const activation = activationMap.get(mod.moduleKey);
      const entitlement = entitlementMap.get(mod.moduleKey);
      return {
        moduleId: mod.id,
        moduleKey: mod.moduleKey,
        name: mod.name,
        category: mod.category,
        description: mod.description,
        isCore: mod.isCore,
        isActiveGlobally: mod.isActiveGlobally,
        isEnabled: activation?.isEnabled ?? entitlement?.isEnabled ?? false,
        entitlementStatus: entitlement
          ? entitlement.isEnabled
            ? 'GRANTED'
            : 'REVOKED'
          : 'INHERITED',
        notes: entitlement?.notes ?? null,
        updatedAt:
          activation?.updatedAt ?? entitlement?.updatedAt ?? mod.updatedAt,
      };
    });

    return { organization: org, modules };
  }

  async setOrganizationModuleEntitlement(
    organizationId: string,
    dto: ToggleOrgModuleEntitlementDto,
    enable: boolean,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }

    const moduleKey = dto.moduleKey.trim().toLowerCase();
    const mod = await this.prisma.platformModule.findUnique({
      where: { moduleKey },
    });
    if (!mod) {
      throw new NotFoundException(`Platform module ${moduleKey} not found`);
    }

    if (mod.isCore && !enable) {
      throw new BadRequestException(
        `Core module ${moduleKey} cannot be revoked from an organization`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const entitlement = await tx.organizationModuleEntitlement.upsert({
        where: {
          organizationId_moduleKey: { organizationId, moduleKey },
        },
        update: {
          isEnabled: enable,
          notes: dto.notes?.trim() ?? null,
          grantedById: actor.id,
          grantedAt: enable ? new Date() : undefined,
          revokedAt: enable ? null : new Date(),
        },
        create: {
          organizationId,
          moduleId: mod.id,
          moduleKey,
          isEnabled: enable,
          source: 'PLATFORM_OVERRIDE',
          notes: dto.notes?.trim() ?? null,
          grantedById: actor.id,
          revokedAt: enable ? null : new Date(),
        },
      });

      const activation = await tx.moduleActivation.upsert({
        where: {
          organizationId_moduleKey: { organizationId, moduleKey },
        },
        update: {
          isEnabled: enable,
        },
        create: {
          organizationId,
          moduleKey,
          isEnabled: enable,
        },
      });

      return { entitlement, activation };
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: enable
        ? 'PLATFORM_ORG_MODULE_GRANTED'
        : 'PLATFORM_ORG_MODULE_REVOKED',
      resourceType: 'OrganizationModuleEntitlement',
      resourceId: result.entitlement.id,
      organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { moduleKey, isEnabled: enable, notes: dto.notes ?? null },
    });

    return result;
  }
}
