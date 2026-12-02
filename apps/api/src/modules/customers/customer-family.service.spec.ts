import { BadRequestException, ConflictException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerActivityService } from './customer-activity.service';
import { CustomerFamilyService } from './customer-family.service';
import { CustomerNumberService } from './customer-number.service';

const baseContext: FullTenantContext = {
  userId: 'user-1',
  organizationId: 'org-1',
  organizationName: 'ABC Opticals',
  organizationSlug: 'abc-opticals',
  isSuperAdmin: false,
  isOwner: true,
  scopeMode: 'all_branches',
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

describe('CustomerFamilyService', () => {
  it('rejects self-relationships and requires description for OTHER relationshipType', async () => {
    const service = new CustomerFamilyService(
      {} as PrismaService,
      {} as CustomerNumberService,
      {} as CustomerActivityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.linkExistingFamilyMember(baseContext, 'cust-1', {
        relatedCustomerId: 'cust-1',
        relationshipType: 'SON',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.linkExistingFamilyMember(baseContext, 'cust-1', {
        relatedCustomerId: 'cust-2',
        relationshipType: 'OTHER',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate bidirectional relationships', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'cust-1',
        status: 'ACTIVE',
        primaryAccountHolder: null,
        _count: { accountDependents: 0 },
      })
      .mockResolvedValueOnce({
        id: 'cust-2',
        status: 'ACTIVE',
        primaryAccountHolder: null,
        _count: { accountDependents: 0 },
      });

    const relFindFirst = jest
      .fn()
      .mockResolvedValueOnce({ id: 'rel-existing' });

    const prisma = {
      customer: { findFirst },
      customerRelationship: { findFirst: relFindFirst },
    } as unknown as PrismaService;

    const service = new CustomerFamilyService(
      prisma,
      {} as CustomerNumberService,
      {} as CustomerActivityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.linkExistingFamilyMember(baseContext, 'cust-1', {
        relatedCustomerId: 'cust-2',
        relationshipType: 'FATHER',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents assigning a nested/circular primary account holder', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'cust-child',
        status: 'ACTIVE',
        primaryAccountHolder: null,
        _count: { accountDependents: 0 },
      })
      .mockResolvedValueOnce({
        id: 'cust-dependent-holder',
        displayName: 'Dependent Holder',
        status: 'ACTIVE',
        primaryAccountHolderId: 'cust-top',
      });

    const prisma = {
      customer: { findFirst },
    } as unknown as PrismaService;

    const service = new CustomerFamilyService(
      prisma,
      {} as CustomerNumberService,
      {} as CustomerActivityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.updatePrimaryAccountHolder(baseContext, 'cust-child', {
        primaryAccountHolderId: 'cust-dependent-holder',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
