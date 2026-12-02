import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { EmployeesService } from './employees.service';

describe('EmployeesService', () => {
  const orgId = '22222222-2222-4222-8222-222222222222';
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const targetUserId = '77777777-7777-4777-8777-777777777777';
  const branchA = '33333333-3333-4333-8333-333333333333';
  const branchB = '44444444-4444-4444-8444-444444444444';

  const ownerContext: FullTenantContext = {
    userId: ownerId,
    organizationId: orgId,
    organizationName: 'VisionCare',
    organizationSlug: 'visioncare',
    isSuperAdmin: false,
    isOwner: true,
    scopeMode: 'all_branches',
    activeBranchId: branchA,
    activeBranchName: 'HQ',
    authorizedBranchIds: [branchA, branchB],
    authorizedBranches: [],
    roles: [],
    permissions: [],
    enabledModules: ['auth', 'branches', 'users'],
    subscriptionStatus: 'ACTIVE',
    planCode: 'STARTER',
    maxBranches: 3,
  };

  it('rejects assigning branches to a user outside the organization', async () => {
    const prismaMock = {
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new EmployeesService(
      prismaMock as never,
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.assignEmployeeBranches(ownerContext, targetUserId, {
        branchIds: [branchA],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects assigning cross-tenant or inactive branches', async () => {
    const prismaMock = {
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'mem-1',
          status: 'ACTIVE',
          defaultBranchId: null,
        }),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([{ id: branchA }]),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new EmployeesService(
      prismaMock as never,
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.assignEmployeeBranches(ownerContext, targetUserId, {
        branchIds: [branchA, branchB],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
