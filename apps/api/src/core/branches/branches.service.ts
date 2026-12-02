import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateBranchDto } from './dto/create-branch.dto';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  listAuthorizedBranches(context: FullTenantContext) {
    return {
      organizationId: context.organizationId,
      scopeMode: context.scopeMode,
      maxBranches: context.maxBranches,
      branches: context.authorizedBranches,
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

    const branch = await this.prisma.branch.create({
      data: {
        organizationId: context.organizationId,
        code: normalizedCode,
        name: dto.name.trim(),
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim().toLowerCase() || null,
        addressLine1: dto.addressLine1?.trim() || null,
        city: dto.city?.trim() || null,
        state: dto.state?.trim() || null,
        postalCode: dto.postalCode?.trim() || null,
        gstin: dto.gstin?.trim().toUpperCase() || null,
        isHeadquarters: dto.isHeadquarters ?? false,
        isActive: true,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: branch.id,
      actorUserId: context.userId,
      action: 'BRANCH_CREATED',
      entityType: 'Branch',
      entityId: branch.id,
      metadata: { code: branch.code, name: branch.name },
    });

    return branch;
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
}
