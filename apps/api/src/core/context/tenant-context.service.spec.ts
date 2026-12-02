import { ForbiddenException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { TenantContextService } from './tenant-context.service';

describe('TenantContextService', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const orgId = '22222222-2222-4222-8222-222222222222';
  const otherOrgId = '99999999-9999-4999-8999-999999999999';
  const branchA = '33333333-3333-4333-8333-333333333333';
  const branchB = '44444444-4444-4444-8444-444444444444';

  function createService(overrides: Record<string, unknown> = {}) {
    const prismaMock = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: userId,
          status: 'ACTIVE',
          deletedAt: null,
          isSuperAdmin: false,
        }),
      },
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          defaultBranchId: branchA,
        }),
        findFirst: jest.fn().mockResolvedValue({
          organizationId: orgId,
          defaultBranchId: branchA,
        }),
      },
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          id: orgId,
          name: 'VisionCare',
          slug: 'visioncare',
          status: 'ACTIVE',
          deletedAt: null,
          subscription: {
            status: 'ACTIVE',
            branchLimitOverride: null,
            plan: { code: 'STARTER', maxBranches: 3, includedModules: [] },
          },
          moduleActivations: [{ moduleKey: 'auth' }, { moduleKey: 'branches' }],
        }),
      },
      organizationOwner: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([
          { id: branchA, code: 'HQ', name: 'HQ', isHeadquarters: true },
          { id: branchB, code: 'B2', name: 'Branch 2', isHeadquarters: false },
        ]),
      },
      userBranch: {
        findMany: jest.fn().mockResolvedValue([
          {
            isManager: true,
            isDefault: true,
            branch: {
              id: branchA,
              code: 'HQ',
              name: 'HQ',
              isHeadquarters: true,
            },
          },
        ]),
      },
      userRole: {
        findMany: jest.fn().mockResolvedValue([
          {
            branchId: branchA,
            role: {
              id: '55555555-5555-4555-8555-555555555555',
              code: 'MANAGER',
              name: 'Branch Manager',
              permissions: [
                { permissionKey: OPTICA_PERMISSIONS.BRANCHES_READ },
                { permissionKey: OPTICA_PERMISSIONS.SALES_WRITE },
              ],
            },
          },
        ]),
      },
      auditLog: { create: jest.fn().mockResolvedValue(undefined) },
      ...overrides,
    };

    const auditService = new AuditService(
      prismaMock as never,
      StructuredLoggerService.withLevel('error'),
    );
    return new TenantContextService(prismaMock as never, auditService);
  }

  it('rejects cross-tenant organization access when user is not a member', async () => {
    const service = createService({
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    });

    await expect(
      service.resolveForRequest({
        authUser: { userId, email: 'user@visioncare.in', isSuperAdmin: false },
        requestedOrganizationId: otherOrgId,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects cross-branch access for manager not assigned to Branch B', async () => {
    const service = createService();

    await expect(
      service.resolveForRequest({
        authUser: {
          userId,
          email: 'manager@visioncare.in',
          isSuperAdmin: false,
        },
        requestedOrganizationId: orgId,
        requestedBranchId: branchB,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('grants organization owner access to all active branches', async () => {
    const service = createService({
      organizationOwner: {
        findUnique: jest.fn().mockResolvedValue({ id: 'owner-rec-1' }),
      },
    });

    const ctx = await service.resolveForRequest({
      authUser: { userId, email: 'owner@visioncare.in', isSuperAdmin: false },
      requestedOrganizationId: orgId,
      requestedBranchId: branchB,
    });

    expect(ctx?.isOwner).toBe(true);
    expect(ctx?.scopeMode).toBe('all_branches');
    expect(ctx?.authorizedBranchIds).toEqual([branchA, branchB]);
    expect(ctx?.activeBranchId).toBe(branchB);
  });

  it('resolves branch-specific permissions for assigned branch', async () => {
    const service = createService();

    const ctx = await service.resolveForRequest({
      authUser: {
        userId,
        email: 'manager@visioncare.in',
        isSuperAdmin: false,
      },
      requestedOrganizationId: orgId,
      requestedBranchId: branchA,
    });

    expect(ctx?.permissions).toContain(OPTICA_PERMISSIONS.BRANCHES_READ);
    expect(ctx?.permissions).toContain(OPTICA_PERMISSIONS.SALES_WRITE);
  });
});
