import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { StructuredLoggerService } from '../logger/structured-logger.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  FullTenantContext,
  SecurityRequestContext,
} from '../decorators/security.decorators';
import { BranchContextGuard } from './branch-context.guard';
import { ModuleActivationGuard } from './module-activation.guard';
import { PermissionsGuard } from './permissions.guard';

function createHttpContext(
  req: Partial<SecurityRequestContext>,
): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

const baseTenantContext: FullTenantContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  organizationId: '22222222-2222-4222-8222-222222222222',
  organizationName: 'VisionCare',
  organizationSlug: 'visioncare',
  isSuperAdmin: false,
  isOwner: false,
  scopeMode: 'assigned_branches',
  activeBranchId: '33333333-3333-4333-8333-333333333333',
  activeBranchName: 'HQ',
  authorizedBranchIds: ['33333333-3333-4333-8333-333333333333'],
  authorizedBranches: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      code: 'HQ',
      name: 'HQ',
      isHeadquarters: true,
      isManager: false,
    },
  ],
  roles: [],
  permissions: [OPTICA_PERMISSIONS.BRANCHES_READ],
  enabledModules: [OPTICA_MODULE_KEYS.AUTH, OPTICA_MODULE_KEYS.BRANCHES],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('Security Guards', () => {
  it('BranchContextGuard rejects missing activeBranchId when @RequireBranch is set', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true),
    } as unknown as Reflector;

    const guard = new BranchContextGuard(reflector);
    const ctx = createHttpContext({
      tenantContext: { ...baseTenantContext, activeBranchId: null },
    });

    expect(() => guard.canActivate(ctx)).toThrow(BadRequestException);
  });

  it('ModuleActivationGuard rejects disabled modules for non-super-admins', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(OPTICA_MODULE_KEYS.SALES),
    } as unknown as Reflector;

    const guard = new ModuleActivationGuard(reflector);
    const ctx = createHttpContext({
      authUser: {
        userId: baseTenantContext.userId,
        email: 'staff@visioncare.in',
        isSuperAdmin: false,
      },
      tenantContext: baseTenantContext,
    });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('PermissionsGuard rejects missing permissions and permits owners', async () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([OPTICA_PERMISSIONS.BRANCHES_CREATE]),
    } as unknown as Reflector;

    const auditService = new AuditService(
      {
        auditLog: { create: jest.fn().mockResolvedValue(undefined) },
      } as never,
      StructuredLoggerService.withLevel('error'),
    );

    const guard = new PermissionsGuard(reflector, auditService);

    await expect(
      guard.canActivate(
        createHttpContext({
          authUser: {
            userId: baseTenantContext.userId,
            email: 'staff@visioncare.in',
            isSuperAdmin: false,
          },
          tenantContext: baseTenantContext,
          headers: {},
        }),
      ),
    ).rejects.toThrow(ForbiddenException);

    const reflectorOwner = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([OPTICA_PERMISSIONS.BRANCHES_CREATE]),
    } as unknown as Reflector;
    const ownerGuard = new PermissionsGuard(reflectorOwner, auditService);

    await expect(
      ownerGuard.canActivate(
        createHttpContext({
          authUser: {
            userId: baseTenantContext.userId,
            email: 'owner@visioncare.in',
            isSuperAdmin: false,
          },
          tenantContext: { ...baseTenantContext, isOwner: true },
          headers: {},
        }),
      ),
    ).resolves.toBe(true);
  });
});
