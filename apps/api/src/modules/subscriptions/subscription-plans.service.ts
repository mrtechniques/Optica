import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSubscriptionPlanDto,
  UpdateSubscriptionPlanDto,
} from './dto/subscriptions.dto';

const DEFAULT_PLANS = [
  {
    code: 'TRIAL',
    name: 'Free Trial',
    description: 'Time-limited evaluation plan for optical retail & clinics.',
    maxBranches: 1,
    maxUsers: 5,
    maxStorageMb: 512,
    monthlyTransactionLimit: 250,
    includedModules: [
      'auth',
      'organizations',
      'branches',
      'sales',
      'inventory',
      'documents',
    ],
    monthlyPrice: '0.00',
    annualPrice: '0.00',
    trialDays: 14,
    displayOrder: 1,
    isPublic: true,
    isCustom: false,
  },
  {
    code: 'STARTER',
    name: 'Starter Optical',
    description: 'Single-store optical POS, inventory, and customer CRM.',
    maxBranches: 1,
    maxUsers: 10,
    maxStorageMb: 2048,
    monthlyTransactionLimit: 2000,
    includedModules: [
      'auth',
      'organizations',
      'branches',
      'customers',
      'catalog',
      'inventory',
      'sales',
      'documents',
    ],
    monthlyPrice: '1499.00',
    annualPrice: '14990.00',
    trialDays: 14,
    displayOrder: 2,
    isPublic: true,
    isCustom: false,
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional Clinic + Retail',
    description:
      'Multi-branch optical retail, optometry clinic, lab & GST accounting.',
    maxBranches: 5,
    maxUsers: 40,
    maxStorageMb: 10240,
    monthlyTransactionLimit: 15000,
    includedModules: [
      'auth',
      'organizations',
      'branches',
      'customers',
      'catalog',
      'inventory',
      'sales',
      'clinic',
      'spectacle_orders',
      'procurement',
      'accounting',
      'notifications',
      'analytics',
      'documents',
    ],
    monthlyPrice: '3999.00',
    annualPrice: '39990.00',
    trialDays: 14,
    displayOrder: 3,
    isPublic: true,
    isCustom: false,
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise Chain',
    description:
      'High-volume optical chains with unlimited branches & priority support.',
    maxBranches: null,
    maxUsers: null,
    maxStorageMb: 102400,
    monthlyTransactionLimit: null,
    includedModules: [
      'auth',
      'organizations',
      'branches',
      'users',
      'roles',
      'permissions',
      'customers',
      'catalog',
      'inventory',
      'sales',
      'clinic',
      'spectacle_orders',
      'procurement',
      'accounting',
      'notifications',
      'analytics',
      'documents',
    ],
    monthlyPrice: '8999.00',
    annualPrice: '89990.00',
    trialDays: 14,
    displayOrder: 4,
    isPublic: true,
    isCustom: false,
  },
];

@Injectable()
export class SubscriptionPlansService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureDefaultPlans();
  }

  async ensureDefaultPlans() {
    for (const plan of DEFAULT_PLANS) {
      const existing = await this.prisma.subscriptionPlan.findUnique({
        where: { code: plan.code },
      });
      if (!existing) {
        const created = await this.prisma.subscriptionPlan.create({
          data: {
            code: plan.code,
            name: plan.name,
            description: plan.description,
            maxBranches: plan.maxBranches,
            maxUsers: plan.maxUsers,
            maxStorageMb: plan.maxStorageMb,
            monthlyTransactionLimit: plan.monthlyTransactionLimit,
            includedModules: plan.includedModules,
            monthlyPrice: new Prisma.Decimal(plan.monthlyPrice),
            annualPrice: new Prisma.Decimal(plan.annualPrice),
            trialDays: plan.trialDays,
            displayOrder: plan.displayOrder,
            isPublic: plan.isPublic,
            isCustom: plan.isCustom,
            isActive: true,
          },
        });
        await this.createVersionSnapshot(created.id, created, null);
      }
    }
  }

  private async createVersionSnapshot(
    planId: string,
    plan: {
      name: string;
      monthlyPrice: Prisma.Decimal;
      annualPrice: Prisma.Decimal;
      currencyCode: string;
      maxBranches: number | null;
      maxUsers: number | null;
      maxStorageMb: number | null;
      monthlyTransactionLimit: number | null;
      includedModules: string[];
      features: unknown;
    },
    actorId: string | null,
  ) {
    const latest = await this.prisma.subscriptionPlanVersion.findFirst({
      where: { planId },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });
    const nextVersion = (latest?.versionNumber ?? 0) + 1;

    return this.prisma.subscriptionPlanVersion.create({
      data: {
        planId,
        versionNumber: nextVersion,
        name: plan.name,
        monthlyPrice: plan.monthlyPrice,
        annualPrice: plan.annualPrice,
        currencyCode: plan.currencyCode,
        maxBranches: plan.maxBranches,
        maxUsers: plan.maxUsers,
        maxStorageMb: plan.maxStorageMb,
        monthlyTransactionLimit: plan.monthlyTransactionLimit,
        includedModules: plan.includedModules,
        features: plan.features
          ? (plan.features as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        createdById: actorId,
      },
    });
  }

  async listPublicPlans() {
    return this.prisma.subscriptionPlan.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: [{ displayOrder: 'asc' }, { monthlyPrice: 'asc' }],
    });
  }

  async listAllPlans() {
    return this.prisma.subscriptionPlan.findMany({
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        _count: { select: { subscriptions: true, versions: true } },
      },
    });
  }

  async getPlanById(id: string) {
    const plan = await this.prisma.subscriptionPlan.findUnique({
      where: { id },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 10 },
        _count: { select: { subscriptions: true } },
      },
    });
    if (!plan) {
      throw new NotFoundException(`Subscription plan ${id} not found`);
    }
    return plan;
  }

  async createPlan(dto: CreateSubscriptionPlanDto, actorId: string) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { code },
    });
    if (existing) {
      throw new ConflictException(
        `Subscription plan code ${code} already exists`,
      );
    }

    const created = await this.prisma.subscriptionPlan.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        maxBranches: dto.maxBranches ?? null,
        maxUsers: dto.maxUsers ?? null,
        maxStorageMb: dto.maxStorageMb ?? null,
        monthlyTransactionLimit: dto.monthlyTransactionLimit ?? null,
        includedModules: dto.includedModules,
        monthlyPrice: new Prisma.Decimal(dto.monthlyPrice.toFixed(2)),
        annualPrice: new Prisma.Decimal(dto.annualPrice.toFixed(2)),
        currencyCode: dto.currencyCode?.trim().toUpperCase() || 'INR',
        trialDays: dto.trialDays ?? 14,
        displayOrder: dto.displayOrder ?? 10,
        isPublic: dto.isPublic ?? true,
        isCustom: dto.isCustom ?? false,
        features: dto.features
          ? (dto.features as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });

    const version = await this.createVersionSnapshot(
      created.id,
      created,
      actorId,
    );
    return { plan: created, latestVersion: version };
  }

  async updatePlan(
    id: string,
    dto: UpdateSubscriptionPlanDto,
    actorId: string,
  ) {
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Subscription plan ${id} not found`);
    }

    const updated = await this.prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.maxBranches !== undefined
          ? { maxBranches: dto.maxBranches }
          : {}),
        ...(dto.maxUsers !== undefined ? { maxUsers: dto.maxUsers } : {}),
        ...(dto.maxStorageMb !== undefined
          ? { maxStorageMb: dto.maxStorageMb }
          : {}),
        ...(dto.monthlyTransactionLimit !== undefined
          ? { monthlyTransactionLimit: dto.monthlyTransactionLimit }
          : {}),
        ...(dto.includedModules !== undefined
          ? { includedModules: dto.includedModules }
          : {}),
        ...(dto.monthlyPrice !== undefined
          ? { monthlyPrice: new Prisma.Decimal(dto.monthlyPrice.toFixed(2)) }
          : {}),
        ...(dto.annualPrice !== undefined
          ? { annualPrice: new Prisma.Decimal(dto.annualPrice.toFixed(2)) }
          : {}),
        ...(dto.trialDays !== undefined ? { trialDays: dto.trialDays } : {}),
        ...(dto.displayOrder !== undefined
          ? { displayOrder: dto.displayOrder }
          : {}),
        ...(dto.isPublic !== undefined ? { isPublic: dto.isPublic } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.features !== undefined
          ? { features: dto.features as Prisma.InputJsonValue }
          : {}),
      },
    });

    const version = await this.createVersionSnapshot(
      updated.id,
      updated,
      actorId,
    );
    return { plan: updated, latestVersion: version };
  }
}
