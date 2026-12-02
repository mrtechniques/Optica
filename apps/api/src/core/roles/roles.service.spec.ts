import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { PermissionsService } from '../permissions/permissions.service';
import { RolesService } from './roles.service';

describe('RolesService', () => {
  const orgId = '22222222-2222-4222-8222-222222222222';
  const ownerCtx: FullTenantContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    organizationId: orgId,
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
    permissions: [OPTICA_PERMISSIONS.ROLES_UPDATE],
    enabledModules: ['auth', 'roles', 'permissions'],
    subscriptionStatus: 'ACTIVE',
    planCode: 'STARTER',
    maxBranches: 3,
  };

  it('protects system OWNER role from modification', async () => {
    const prismaMock = {
      role: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'role-owner',
          organizationId: orgId,
          code: 'OWNER',
          scope: 'ORGANIZATION',
          isSystem: true,
          permissions: [],
        }),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new RolesService(
      prismaMock as never,
      new PermissionsService(),
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(
      service.updateRole(ownerCtx, 'role-owner', { name: 'Hacked' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks deleting custom role with active user assignments', async () => {
    const prismaMock = {
      role: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'role-cashier',
          organizationId: orgId,
          code: 'CASHIER',
          name: 'Cashier',
          scope: 'BRANCH',
          isSystem: false,
          permissions: [],
        }),
      },
      userRole: { count: jest.fn().mockResolvedValue(2) },
      organizationInvitation: { count: jest.fn().mockResolvedValue(0) },
      auditLog: { create: jest.fn() },
    };

    const service = new RolesService(
      prismaMock as never,
      new PermissionsService(),
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(service.deleteRole(ownerCtx, 'role-cashier')).rejects.toThrow(
      ConflictException,
    );
  });

  it('blocks deleting system roles', async () => {
    const prismaMock = {
      role: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'role-mgr',
          organizationId: orgId,
          code: 'MANAGER',
          scope: 'ORGANIZATION',
          isSystem: true,
          permissions: [],
        }),
      },
      auditLog: { create: jest.fn() },
    };

    const service = new RolesService(
      prismaMock as never,
      new PermissionsService(),
      new AuditService(
        prismaMock as never,
        StructuredLoggerService.withLevel('error'),
      ),
    );

    await expect(service.deleteRole(ownerCtx, 'role-mgr')).rejects.toThrow(
      BadRequestException,
    );
  });
});
