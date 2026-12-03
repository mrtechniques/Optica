import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import { InventoryMovementService } from './inventory-movement.service';
import { InventoryService } from './inventory.service';
import { StockTransferService } from './stock-transfer.service';

const branch1Context: FullTenantContext = {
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
    OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE,
    OPTICA_PERMISSIONS.INVENTORY_TRANSFER_RECEIVE,
  ],
  enabledModules: ['inventory'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('StockTransferService', () => {
  it('rejects creating a transfer from a branch to the exact same branch', async () => {
    const service = new StockTransferService(
      {} as PrismaService,
      {} as CatalogSequenceService,
      {} as InventoryService,
      {} as InventoryMovementService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createTransfer(branch1Context, {
        sourceBranchId: 'branch-1',
        destinationBranchId: 'branch-1',
        items: [{ variantId: 'var-1', requestedQuantity: '2' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects transfer creation when source or destination branch is inactive', async () => {
    const prisma = {
      branch: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ id: 'branch-1', isActive: true })
          .mockResolvedValueOnce({ id: 'branch-2', isActive: false }),
      },
    } as unknown as PrismaService;

    const service = new StockTransferService(
      prisma,
      {} as CatalogSequenceService,
      {} as InventoryService,
      {} as InventoryMovementService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createTransfer(branch1Context, {
        sourceBranchId: 'branch-1',
        destinationBranchId: 'branch-2',
        items: [{ variantId: 'var-1', requestedQuantity: '2' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate receipt on an already RECEIVED transfer', async () => {
    const ownerCtx: FullTenantContext = {
      ...branch1Context,
      isOwner: true,
      authorizedBranchIds: ['branch-1', 'branch-2'],
    };

    const prisma = {
      stockTransfer: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'trf-1',
          organizationId: 'org-1',
          sourceBranchId: 'branch-1',
          destinationBranchId: 'branch-2',
          status: 'RECEIVED',
          sourceBranch: {
            id: 'branch-1',
            code: 'B1',
            name: 'B1',
            isActive: true,
          },
          destinationBranch: {
            id: 'branch-2',
            code: 'B2',
            name: 'B2',
            isActive: true,
          },
          items: [],
        }),
      },
    } as unknown as PrismaService;

    const service = new StockTransferService(
      prisma,
      {} as CatalogSequenceService,
      {} as InventoryService,
      {} as InventoryMovementService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.receiveTransfer(ownerCtx, 'trf-1', {
        items: [{ itemId: 'item-1', receivedQuantity: '1' }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks receiving a transfer by a user not assigned to the destination branch', async () => {
    const prisma = {
      stockTransfer: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'trf-1',
          organizationId: 'org-1',
          sourceBranchId: 'branch-1',
          destinationBranchId: 'branch-2',
          status: 'DISPATCHED',
          sourceBranch: {
            id: 'branch-1',
            code: 'B1',
            name: 'B1',
            isActive: true,
          },
          destinationBranch: {
            id: 'branch-2',
            code: 'B2',
            name: 'B2',
            isActive: true,
          },
          items: [],
        }),
      },
    } as unknown as PrismaService;

    const service = new StockTransferService(
      prisma,
      {} as CatalogSequenceService,
      {} as InventoryService,
      {} as InventoryMovementService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.receiveTransfer(branch1Context, 'trf-1', {
        items: [{ itemId: 'item-1', receivedQuantity: '1' }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
