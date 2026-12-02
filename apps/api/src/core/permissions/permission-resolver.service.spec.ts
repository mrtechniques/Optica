import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { PermissionResolverService } from './permission-resolver.service';

describe('PermissionResolverService', () => {
  const orgId = '22222222-2222-4222-8222-222222222222';
  const userId = '11111111-1111-4111-8111-111111111111';
  const branchA = '33333333-3333-4333-8333-333333333333';

  it('aggregates multiple active roles and gates permissions when module is inactive', async () => {
    const prismaMock = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: userId,
          status: 'ACTIVE',
          deletedAt: null,
          isSuperAdmin: false,
        }),
      },
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          id: orgId,
          status: 'ACTIVE',
          deletedAt: null,
          subscription: {
            status: 'ACTIVE',
            plan: {
              includedModules: [
                OPTICA_MODULE_KEYS.AUTH,
                OPTICA_MODULE_KEYS.BRANCHES,
                OPTICA_MODULE_KEYS.SALES,
              ],
            },
          },
          moduleActivations: [
            { moduleKey: OPTICA_MODULE_KEYS.AUTH },
            { moduleKey: OPTICA_MODULE_KEYS.BRANCHES },
            // SALES is intentionally NOT activated here
          ],
        }),
      },
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      },
      organizationOwner: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      userBranch: {
        findMany: jest.fn().mockResolvedValue([{ branchId: branchA }]),
      },
      userRole: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ur-1',
            branchId: branchA,
            branch: { name: 'HQ' },
            role: {
              id: 'r-1',
              code: 'CASHIER',
              name: 'Cashier',
              scope: 'BRANCH',
              permissions: [
                { permissionKey: OPTICA_PERMISSIONS.BRANCHES_READ },
                { permissionKey: OPTICA_PERMISSIONS.SALES_WRITE },
              ],
            },
          },
          {
            id: 'ur-2',
            branchId: branchA,
            branch: { name: 'HQ' },
            role: {
              id: 'r-2',
              code: 'RECEPTIONIST',
              name: 'Receptionist',
              scope: 'BRANCH',
              permissions: [
                { permissionKey: OPTICA_PERMISSIONS.BRANCHES_SWITCH },
              ],
            },
          },
        ]),
      },
    };

    const service = new PermissionResolverService(prismaMock as never);
    const report = await service.resolveEffectivePermissions({
      organizationId: orgId,
      userId,
      branchId: branchA,
    });

    expect(report.effectivePermissions).toContain(
      OPTICA_PERMISSIONS.BRANCHES_READ,
    );
    expect(report.effectivePermissions).toContain(
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
    );
    expect(report.effectivePermissions).not.toContain(
      OPTICA_PERMISSIONS.SALES_WRITE,
    );
    expect(report.blockedByInactiveModule).toContain(
      OPTICA_PERMISSIONS.SALES_WRITE,
    );
  });

  it('returns empty permissions when membership is suspended', async () => {
    const prismaMock = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: userId,
          status: 'ACTIVE',
          deletedAt: null,
          isSuperAdmin: false,
        }),
      },
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          id: orgId,
          status: 'ACTIVE',
          deletedAt: null,
          subscription: null,
          moduleActivations: [],
        }),
      },
      organizationMembership: {
        findUnique: jest.fn().mockResolvedValue({ status: 'SUSPENDED' }),
      },
      organizationOwner: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      userBranch: {
        findMany: jest.fn().mockResolvedValue([{ branchId: branchA }]),
      },
    };

    const service = new PermissionResolverService(prismaMock as never);
    const report = await service.resolveEffectivePermissions({
      organizationId: orgId,
      userId,
      branchId: branchA,
    });

    expect(report.effectivePermissions).toEqual([]);
  });
});
