import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from './catalog-sequence.service';
import { ProductsService } from './products.service';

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
  permissions: [
    OPTICA_PERMISSIONS.PRODUCTS_READ,
    OPTICA_PERMISSIONS.PRODUCTS_CREATE,
    OPTICA_PERMISSIONS.PRODUCTS_MANAGE_PRICES,
  ],
  enabledModules: ['catalog'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('ProductsService', () => {
  it('rejects negative sellingPrice / purchaseCost decimals during product creation', async () => {
    const prisma = {
      productVariant: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn({})),
    } as unknown as PrismaService;
    const sequenceService = {
      allocateNext: jest.fn().mockResolvedValue('PRD-000001'),
    } as unknown as CatalogSequenceService;

    const service = new ProductsService(prisma, sequenceService, {
      log: jest.fn(),
    } as unknown as AuditService);

    await expect(
      service.createProduct(baseContext, {
        name: 'Test Frame',
        productType: 'SPECTACLE_FRAME',
        variants: [
          {
            sku: 'TEST-NEG-01',
            variantName: 'Black',
            purchaseCost: '-100.00',
            sellingPrice: '1500.00',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid optical specifications for SPECTACLE_FRAME before persisting', async () => {
    const service = new ProductsService(
      {} as PrismaService,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createProduct(baseContext, {
        name: 'Invalid Frame Specs',
        productType: 'SPECTACLE_FRAME',
        specifications: {
          unknownOpticalKey: 'INVALID_FIELD',
          bridgeWidthMm: -5,
        },
        variants: [
          {
            variantName: 'Gold',
            purchaseCost: '500.00',
            sellingPrice: '1500.00',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate SKU when adding a variant inside the same organization', async () => {
    const prisma = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'prod-1',
          organizationId: 'org-1',
          deletedAt: null,
        }),
      },
      productVariant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'var-existing',
          sku: 'RB-3025-GLD',
        }),
      },
    } as unknown as PrismaService;

    const service = new ProductsService(
      prisma,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.addProductVariant(baseContext, 'prod-1', {
        sku: 'RB-3025-GLD',
        variantName: 'Gold 58',
        purchaseCost: '1000.00',
        sellingPrice: '2500.00',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('forbids setting branch price override on an unauthorized branch', async () => {
    const prisma = {
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'var-1',
          organizationId: 'org-1',
          sku: 'SKU-1',
        }),
      },
    } as unknown as PrismaService;

    const service = new ProductsService(
      prisma,
      {} as CatalogSequenceService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.setBranchPriceOverride(baseContext, 'var-1', {
        branchId: 'branch-unauthorized',
        sellingPrice: '1999.00',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
