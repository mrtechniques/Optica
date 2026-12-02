import { ForbiddenException } from '@nestjs/common';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../audit/audit.service';
import { BranchesService } from './branches.service';

describe('BranchesService', () => {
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
    authorizedBranchIds: [],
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
        create: jest.fn().mockResolvedValue({
          id: '66666666-6666-4666-8666-666666666666',
          code: 'B10',
          name: 'Branch 10',
        }),
      },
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
});
