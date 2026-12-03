import { ConflictException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import { SuppliersService } from './suppliers.service';

const baseContext: FullTenantContext = {
  userId: 'user-1',
  organizationId: 'org-1',
  organizationName: 'Optica Vision',
  organizationSlug: 'optica-vision',
  isSuperAdmin: false,
  isOwner: true,
  scopeMode: 'all_branches',
  activeBranchId: 'branch-1',
  activeBranchName: 'HQ',
  authorizedBranchIds: ['branch-1'],
  authorizedBranches: [
    {
      id: 'branch-1',
      code: 'HQ',
      name: 'HQ',
      isHeadquarters: true,
      isManager: true,
    },
  ],
  roles: [],
  permissions: [
    OPTICA_PERMISSIONS.SUPPLIERS_CREATE,
    OPTICA_PERMISSIONS.SUPPLIERS_DELETE,
  ],
  enabledModules: ['suppliers', 'purchases'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('SuppliersService', () => {
  it('rejects duplicate supplierCode within the same organization', async () => {
    const prisma = {
      supplier: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sup-1',
          supplierCode: 'SUP-000001',
        }),
      },
    } as unknown as PrismaService;

    const service = new SuppliersService(
      prisma,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createSupplier(baseContext, {
        supplierCode: 'SUP-000001',
        supplierName: 'Luxottica India',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects duplicate GSTIN unless allowDuplicateGstin is explicitly true', async () => {
    const prisma = {
      supplier: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({
          id: 'sup-1',
          supplierCode: 'SUP-000001',
          supplierName: 'Existing Vendor',
        }),
      },
    } as unknown as PrismaService;

    const service = new SuppliersService(
      prisma,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createSupplier(baseContext, {
        supplierName: 'Duplicate Tax Entity',
        gstin: '29ABCDE1234F1Z5',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks deletion when procurement transactions reference the supplier', async () => {
    const prisma = {
      supplier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sup-1',
          organizationId: 'org-1',
          supplierCode: 'SUP-000001',
          deletedAt: null,
        }),
      },
      purchaseOrder: { count: jest.fn().mockResolvedValue(1) },
      goodsReceivedNote: { count: jest.fn().mockResolvedValue(0) },
      purchaseReturn: { count: jest.fn().mockResolvedValue(0) },
      supplierInvoice: { count: jest.fn().mockResolvedValue(0) },
    } as unknown as PrismaService;

    const service = new SuppliersService(
      prisma,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(service.deleteSupplier(baseContext, 'sup-1')).rejects.toThrow(
      ConflictException,
    );
  });
});
