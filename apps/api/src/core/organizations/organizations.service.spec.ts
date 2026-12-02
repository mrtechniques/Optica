import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from '../audit/audit.service';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  const orgId = '22222222-2222-4222-8222-222222222222';
  const userId = '11111111-1111-4111-8111-111111111111';

  const ownerContext: FullTenantContext = {
    userId,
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
    permissions: [],
    enabledModules: ['auth', 'organizations', 'branches'],
    subscriptionStatus: 'ACTIVE',
    planCode: 'STARTER',
    maxBranches: 3,
  };

  function createService(overrides: Record<string, unknown> = {}) {
    const prismaMock = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({
          id: orgId,
          code: 'VC-01',
          name: 'VisionCare',
          slug: 'visioncare',
          isGstRegistered: false,
          gstin: null,
          status: 'ACTIVE',
          countryCode: 'IN',
          currencyCode: 'INR',
          timezone: 'Asia/Kolkata',
          financialYearStartMonth: 4,
          defaultBranchId: null,
          defaultBranch: null,
          subscription: null,
          moduleActivations: [{ moduleKey: 'auth' }],
        }),
        update: jest.fn().mockResolvedValue({ id: orgId }),
      },
      branch: {
        count: jest.fn().mockResolvedValue(2),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      organizationMembership: {
        count: jest.fn().mockResolvedValue(4),
      },
      auditLog: { create: jest.fn().mockResolvedValue(undefined) },
      ...overrides,
    };

    const audit = new AuditService(
      prismaMock as never,
      StructuredLoggerService.withLevel('error'),
    );
    return new OrganizationsService(prismaMock as never, audit);
  }

  it('rejects non-owner organization profile updates', async () => {
    const service = createService();
    await expect(
      service.updateCurrentOrganization(
        { ...ownerContext, isOwner: false },
        { name: 'Attempted Rename' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires valid GSTIN when isGstRegistered is enabled', async () => {
    const service = createService();
    await expect(
      service.updateCurrentOrganization(ownerContext, {
        isGstRegistered: true,
        gstin: null,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows updating non-GST organization without GSTIN', async () => {
    const service = createService();
    const res = await service.updateCurrentOrganization(ownerContext, {
      name: 'VisionCare Non-GST',
      isGstRegistered: false,
    });
    expect(res.organization.id).toBe(orgId);
    expect(res.summary.totalEmployees).toBe(4);
  });
});
