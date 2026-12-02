import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { BranchesService } from './branches.service';

describe('BranchesService', () => {
  const branchA = '33333333-3333-4333-8333-333333333333';
  const baseContext: FullTenantContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    organizationName: 'VisionCare',
    organizationSlug: 'visioncare',
    isSuperAdmin: false,
    isOwner: true,
    scopeMode: 'all_branches',
    activeBranchId: null,
    activeBranchName: null,
    authorizedBranchIds: [branchA],
    authorizedBranches: [],
    roles: [],
    permissions: [],
    enabledModules: ['auth', 'branches'],
    subscriptionStatus: 'ACTIVE',
    planCode: 'STARTER',
    maxBranches: 3,
  };

  it('rejects branch creation when subscription maxBranches is reached', async () => {
    const prismaMock = {
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          branchLimitOverride: null,
          plan: { maxBranches: 3 },
        }),
      },
      branch: {
        count: jest.fn().mockResolvedValue(3),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new BranchesService(
      prismaMock as never,
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.createBranch(baseContext, {
        code: 'B4',
        name: 'Branch 4',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows unlimited branch creation when plan maxBranches is null', async () => {
    const txBranchCreate = jest.fn().mockResolvedValue({
      id: '66666666-6666-4666-8666-666666666666',
      code: 'B10',
      name: 'Branch 10',
      branchType: 'RETAIL_AND_CLINIC',
      managerId: null,
    });

    const prismaMock = {
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          branchLimitOverride: null,
          plan: { maxBranches: null },
        }),
      },
      branch: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(
        (fn: (tx: { branch: { create: typeof txBranchCreate } }) => unknown) =>
          fn({ branch: { create: txBranchCreate } }),
      ),
      auditLog: { create: jest.fn().mockResolvedValue(undefined) },
    };

    const service = new BranchesService(
      prismaMock as never,
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    const created = await service.createBranch(baseContext, {
      code: 'b10',
      name: 'Branch 10',
    });

    expect(created.code).toBe('B10');
  });

  it('prevents deactivating the organization default branch', async () => {
    const prismaMock = {
      branch: {
        findFirst: jest.fn().mockResolvedValue({
          id: branchA,
          organizationId: baseContext.organizationId,
          code: 'HQ',
          isActive: true,
        }),
      },
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          defaultBranchId: branchA,
        }),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new BranchesService(
      prismaMock as never,
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.updateBranchStatus(baseContext, branchA, false),
    ).rejects.toThrow(BadRequestException);
  });
});
