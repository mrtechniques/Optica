import { ConflictException, ForbiddenException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { PurchaseOrderApprovalService } from './purchase-order-approval.service';

const creatorContext: FullTenantContext = {
  userId: 'user-creator',
  organizationId: 'org-1',
  organizationName: 'Optica Vision',
  organizationSlug: 'optica-vision',
  isSuperAdmin: false,
  isOwner: false,
  scopeMode: 'assigned_branches',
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
  permissions: [OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_PO],
  enabledModules: ['purchases'],
  subscriptionStatus: 'ACTIVE',
  planCode: 'STARTER',
  maxBranches: 3,
};

describe('PurchaseOrderApprovalService', () => {
  it('enforces organization policy blocking creator self-approval when allowPoSelfApproval=false', async () => {
    const prisma = {
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          status: 'PENDING_APPROVAL',
          requestedById: 'user-creator',
          items: [{ id: 'item-1' }],
          organization: { allowPoSelfApproval: false },
        }),
      },
    } as unknown as PrismaService;

    const service = new PurchaseOrderApprovalService(prisma, {
      log: jest.fn(),
    } as unknown as AuditService);

    await expect(service.approve(creatorContext, 'po-1', {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('permits creator self-approval when allowPoSelfApproval=true', async () => {
    const poUpdate = jest.fn().mockResolvedValue({
      id: 'po-1',
      status: 'APPROVED',
      purchaseOrderNumber: 'PO-000001',
    });
    const historyCreate = jest.fn().mockResolvedValue({ id: 'hist-1' });
    const prisma = {
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          purchaseOrderNumber: 'PO-000001',
          status: 'PENDING_APPROVAL',
          requestedById: 'user-creator',
          items: [{ id: 'item-1' }],
          organization: { allowPoSelfApproval: true },
        }),
      },
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          purchaseOrder: { update: poUpdate },
          purchaseOrderApprovalHistory: { create: historyCreate },
        }),
      ),
    } as unknown as PrismaService;

    const service = new PurchaseOrderApprovalService(prisma, {
      log: jest.fn(),
    } as unknown as AuditService);

    const res = await service.approve(creatorContext, 'po-1', {
      remarks: 'Approved under owner policy',
    });
    expect(res.status).toBe('APPROVED');
    expect(historyCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects cancelling a PO after goods have already been accepted', async () => {
    const prisma = {
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          organizationId: 'org-1',
          branchId: 'branch-1',
          status: 'APPROVED',
          items: [{ id: 'item-1', receivedQuantity: '2' }],
          organization: { allowPoSelfApproval: false },
        }),
      },
    } as unknown as PrismaService;

    const service = new PurchaseOrderApprovalService(prisma, {
      log: jest.fn(),
    } as unknown as AuditService);

    await expect(
      service.cancel(creatorContext, 'po-1', { reason: 'Too late' }),
    ).rejects.toThrow(ConflictException);
  });
});
