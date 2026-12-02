import { ConflictException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerActivityService } from './customer-activity.service';
import { CustomerDuplicateService } from './customer-duplicate.service';
import { CustomerNumberService } from './customer-number.service';
import { CustomersService } from './customers.service';

const baseContext: FullTenantContext = {
  userId: 'user-1',
  organizationId: 'org-1',
  organizationName: 'ABC Opticals',
  organizationSlug: 'abc-opticals',
  isSuperAdmin: false,
  isOwner: false,
  scopeMode: 'assigned_branches',
  activeBranchId: 'branch-1',
  activeBranchName: 'Moodbidri',
  authorizedBranchIds: ['branch-1'],
  authorizedBranches: [
    {
      id: 'branch-1',
      code: 'MDB',
      name: 'Moodbidri',
      isHeadquarters: true,
      isManager: true,
    },
  ],
  roles: [],
  permissions: [OPTICA_PERMISSIONS.CUSTOMERS_READ],
  enabledModules: ['customers'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('CustomersService', () => {
  it('blocks duplicate creation only when blockIfDuplicate=true and confirmDuplicate is false', async () => {
    const duplicateService = {
      findPotentialDuplicates: jest.fn().mockResolvedValue({
        hasDuplicates: true,
        hasExactContactMatch: true,
        matches: [{ id: 'cust-existing', customerNumber: 'CUS-000001' }],
      }),
    } as unknown as CustomerDuplicateService;

    const service = new CustomersService(
      {} as PrismaService,
      {} as CustomerNumberService,
      duplicateService,
      {} as CustomerActivityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createCustomer(baseContext, {
        firstName: 'Mohammed',
        primaryPhone: '9876543210',
        blockIfDuplicate: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('hides internal notes when caller lacks customers.add_notes permission', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'cust-1',
      organizationId: 'org-1',
      customerNumber: 'CUS-000001',
      firstName: 'Mohammed',
      lastName: null,
      displayName: 'Mohammed',
      tagAssignments: [],
      contacts: [],
      addresses: [],
      consent: null,
      consentHistory: [],
      interactions: [],
    });

    const service = new CustomersService(
      { customer: { findFirst } } as unknown as PrismaService,
      {} as CustomerNumberService,
      {} as CustomerDuplicateService,
      {} as CustomerActivityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    const details = await service.getCustomerDetails(baseContext, 'cust-1');
    expect(details.canViewNotes).toBe(false);
    expect(details.notes).toEqual([]);
    expect(findFirst).toHaveBeenCalledTimes(1);
    const firstArg = (
      findFirst.mock.calls as Array<[{ include: { notes?: unknown } }]>
    )[0][0];
    expect(firstArg.include.notes).toBeUndefined();
  });
});
