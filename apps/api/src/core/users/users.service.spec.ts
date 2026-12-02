import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { PermissionResolverService } from '../permissions/permission-resolver.service';
import { PermissionsService } from '../permissions/permissions.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const orgId = '22222222-2222-4222-8222-222222222222';
  const actorId = '11111111-1111-4111-8111-111111111111';
  const targetId = '77777777-7777-4777-8777-777777777777';
  const branchA = '33333333-3333-4333-8333-333333333333';

  const managerCtx: FullTenantContext = {
    userId: actorId,
    organizationId: orgId,
    organizationName: 'VisionCare',
    organizationSlug: 'visioncare',
    isSuperAdmin: false,
    isOwner: false,
    scopeMode: 'assigned_branches',
    activeBranchId: branchA,
    activeBranchName: 'HQ',
    authorizedBranchIds: [branchA],
    authorizedBranches: [],
    roles: [],
    permissions: [
      OPTICA_PERMISSIONS.USERS_READ,
      OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES,
      OPTICA_PERMISSIONS.SALES_READ,
    ],
    enabledModules: ['auth', 'users', 'roles'],
    subscriptionStatus: 'ACTIVE',
    planCode: 'STARTER',
    maxBranches: 3,
  };

  it('prevents non-owners from self-escalating their own roles', async () => {
    const prismaMock = { auditLog: { create: jest.fn() } };
    const service = new UsersService(
      prismaMock as never,
      new PermissionsService(),
      new PermissionResolverService(prismaMock as never),
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.assignUserRoles(managerCtx, actorId, {
        assignments: [{ roleId: 'role-1', branchId: branchA }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires branch assignment before assigning a branch-scoped role', async () => {
    const prismaMock = {
      organizationMembership: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'mem-1', status: 'ACTIVE' }),
      },
      organizationOwner: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      role: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'role-cashier',
            code: 'CASHIER',
            name: 'Cashier',
            scope: 'BRANCH',
            permissions: [{ permissionKey: OPTICA_PERMISSIONS.SALES_READ }],
          },
        ]),
      },
      branch: {
        findFirst: jest.fn().mockResolvedValue({ id: branchA }),
      },
      userBranch: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new UsersService(
      prismaMock as never,
      new PermissionsService(),
      new PermissionResolverService(prismaMock as never),
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.assignUserRoles(managerCtx, targetId, {
        assignments: [{ roleId: 'role-cashier', branchId: branchA }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
