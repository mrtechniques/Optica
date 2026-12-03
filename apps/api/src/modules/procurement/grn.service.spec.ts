import { BadRequestException, ConflictException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import { GrnService } from './grn.service';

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
    OPTICA_PERMISSIONS.PROCUREMENT_CREATE_GRN,
    OPTICA_PERMISSIONS.PROCUREMENT_ACCEPT_GRN,
  ],
  enabledModules: ['purchases', 'inventory'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('GrnService', () => {
  it('blocks GRN creation when the Purchase Order is still in DRAFT or PENDING_APPROVAL', async () => {
    const prisma = {
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          status: 'PENDING_APPROVAL',
          items: [],
        }),
      },
    } as unknown as PrismaService;

    const service = new GrnService(
      prisma,
      {} as CatalogSequenceService,
      { applyStockMutation: jest.fn() },
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createGrn(baseContext, {
        purchaseOrderId: 'po-1',
        items: [
          {
            purchaseOrderItemId: 'po-item-1',
            receivedQuantity: '5',
            acceptedQuantity: '5',
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects over-receipt above remaining deliverable PO quantity', async () => {
    const prisma = {
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          status: 'PARTIALLY_RECEIVED',
          items: [
            {
              id: 'po-item-1',
              orderedQuantity: '10',
              receivedQuantity: '8',
              cancelledQuantity: '0',
              unitPrice: '500.00',
              product: {
                id: 'prod-1',
                name: 'Frame',
                requiresBatchTracking: false,
                requiresExpiryTracking: false,
              },
            },
          ],
        }),
      },
      goodsReceivedNoteItem: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const service = new GrnService(
      prisma,
      {} as CatalogSequenceService,
      { applyStockMutation: jest.fn() },
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.createGrn(baseContext, {
        purchaseOrderId: 'po-1',
        items: [
          {
            purchaseOrderItemId: 'po-item-1',
            receivedQuantity: '3',
            acceptedQuantity: '3',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('does not re-post stock when acceptGrn is retried with a matching idempotencyKey', async () => {
    const applyStockMutation = jest.fn();
    const existingGrn = {
      id: 'grn-1',
      organizationId: 'org-1',
      branchId: 'branch-1',
      status: 'ACCEPTED',
      idempotencyKey: 'idem-123',
      items: [],
    };

    const prisma = {
      goodsReceivedNote: {
        findFirst: jest.fn().mockResolvedValue(existingGrn),
      },
    } as unknown as PrismaService;

    const service = new GrnService(
      prisma,
      {} as CatalogSequenceService,
      { applyStockMutation },
      { log: jest.fn() } as unknown as AuditService,
    );

    const res = await service.acceptGrn(baseContext, 'grn-1', {
      idempotencyKey: 'idem-123',
    });
    expect(res.id).toBe('grn-1');
    expect(applyStockMutation).not.toHaveBeenCalled();
  });

  it('throws ConflictException when attempting to accept an already-accepted GRN without matching idempotencyKey', async () => {
    const prisma = {
      goodsReceivedNote: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'grn-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          status: 'ACCEPTED',
          idempotencyKey: null,
        }),
      },
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $queryRaw: jest
            .fn()
            .mockResolvedValue([
              { id: 'grn-1', status: 'ACCEPTED', idempotency_key: null },
            ]),
        }),
      ),
    } as unknown as PrismaService;

    const service = new GrnService(
      prisma,
      {} as CatalogSequenceService,
      { applyStockMutation: jest.fn() },
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(service.acceptGrn(baseContext, 'grn-1', {})).rejects.toThrow(
      ConflictException,
    );
  });
});
