import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  ApprovalRemarksDto,
  CancelPurchaseOrderDto,
  RejectPurchaseOrderDto,
} from './dto/procurement.dto';

@Injectable()
export class PurchaseOrderApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private assertBranchPermitted(context: FullTenantContext, branchId: string) {
    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException(
        'Purchase order belongs to an unauthorized branch',
      );
    }
  }

  private async ensureOrderInOrg(organizationId: string, id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        items: true,
        organization: { select: { allowPoSelfApproval: true } },
      },
    });
    if (!po) {
      throw new NotFoundException('Purchase order not found');
    }
    return po;
  }

  async submit(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: ApprovalRemarksDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    if (po.status !== 'DRAFT') {
      throw new ConflictException(
        `Purchase order in status "${po.status}" cannot be submitted`,
      );
    }
    if (po.items.length === 0) {
      throw new ConflictException(
        'Cannot submit a purchase order without line items',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: 'PENDING_APPROVAL' },
      });
      await tx.purchaseOrderApprovalHistory.create({
        data: {
          organizationId: context.organizationId,
          purchaseOrderId: po.id,
          action: 'SUBMITTED',
          previousStatus: po.status,
          newStatus: 'PENDING_APPROVAL',
          performedById: context.userId,
          remarks: dto.remarks?.trim() || null,
        },
      });
      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: po.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_SUBMITTED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: { purchaseOrderNumber: po.purchaseOrderNumber },
    });

    return updated;
  }

  async approve(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: ApprovalRemarksDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    if (po.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        `Only PENDING_APPROVAL purchase orders can be approved (current: ${po.status})`,
      );
    }

    if (
      !po.organization.allowPoSelfApproval &&
      po.requestedById === context.userId
    ) {
      throw new ForbiddenException(
        'Self-approval of purchase orders is prohibited by organization policy',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: 'APPROVED',
          approvedById: context.userId,
          approvedAt: new Date(),
        },
      });
      await tx.purchaseOrderApprovalHistory.create({
        data: {
          organizationId: context.organizationId,
          purchaseOrderId: po.id,
          action: 'APPROVED',
          previousStatus: po.status,
          newStatus: 'APPROVED',
          performedById: context.userId,
          remarks: dto.remarks?.trim() || null,
        },
      });
      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: po.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_APPROVED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: { purchaseOrderNumber: po.purchaseOrderNumber },
    });

    return updated;
  }

  async reject(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: RejectPurchaseOrderDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    if (po.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        `Only PENDING_APPROVAL purchase orders can be rejected (current: ${po.status})`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: 'REJECTED',
          rejectedById: context.userId,
          rejectedAt: new Date(),
          rejectionReason: dto.reason.trim(),
        },
      });
      await tx.purchaseOrderApprovalHistory.create({
        data: {
          organizationId: context.organizationId,
          purchaseOrderId: po.id,
          action: 'REJECTED',
          previousStatus: po.status,
          newStatus: 'REJECTED',
          performedById: context.userId,
          remarks: dto.reason.trim(),
        },
      });
      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: po.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_REJECTED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: {
        purchaseOrderNumber: po.purchaseOrderNumber,
        reason: dto.reason.trim(),
      },
    });

    return updated;
  }

  async reopen(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: ApprovalRemarksDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    const hasReceipts = po.items.some((i) => Number(i.receivedQuantity) > 0);
    if (hasReceipts || (po.status !== 'REJECTED' && po.status !== 'APPROVED')) {
      throw new ConflictException(
        'Only REJECTED or unreceived APPROVED purchase orders can be reopened as a controlled revision',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: 'DRAFT',
          revisionNumber: po.revisionNumber + 1,
          approvedById: null,
          approvedAt: null,
          rejectedById: null,
          rejectedAt: null,
          rejectionReason: null,
        },
      });
      await tx.purchaseOrderApprovalHistory.create({
        data: {
          organizationId: context.organizationId,
          purchaseOrderId: po.id,
          action: 'REOPENED',
          previousStatus: po.status,
          newStatus: 'DRAFT',
          performedById: context.userId,
          remarks: dto.remarks?.trim() || `Revision ${po.revisionNumber + 1}`,
        },
      });
      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: po.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_REOPENED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: { revisionNumber: updated.revisionNumber },
    });

    return updated;
  }

  async cancel(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: CancelPurchaseOrderDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    const hasReceipts = po.items.some((i) => Number(i.receivedQuantity) > 0);
    if (hasReceipts) {
      throw new ConflictException(
        'Cannot cancel a purchase order that already has accepted goods receipts',
      );
    }

    if (
      po.status !== 'DRAFT' &&
      po.status !== 'PENDING_APPROVAL' &&
      po.status !== 'APPROVED'
    ) {
      throw new ConflictException(
        `Purchase order in status "${po.status}" cannot be cancelled`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: 'CANCELLED',
          rejectionReason: dto.reason.trim(),
        },
      });
      await tx.purchaseOrderApprovalHistory.create({
        data: {
          organizationId: context.organizationId,
          purchaseOrderId: po.id,
          action: 'CANCELLED',
          previousStatus: po.status,
          newStatus: 'CANCELLED',
          performedById: context.userId,
          remarks: dto.reason.trim(),
        },
      });
      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: po.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_CANCELLED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: {
        purchaseOrderNumber: po.purchaseOrderNumber,
        reason: dto.reason.trim(),
      },
    });

    return updated;
  }

  async close(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: ApprovalRemarksDto,
  ) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    if (po.status !== 'FULLY_RECEIVED' && po.status !== 'PARTIALLY_RECEIVED') {
      throw new ConflictException(
        `Only RECEIVED or PARTIALLY_RECEIVED purchase orders can be closed (current: ${po.status})`,
      );
    }

    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        ...(dto.remarks?.trim()
          ? {
              internalNotes: po.internalNotes
                ? `${po.internalNotes}\nClosed: ${dto.remarks.trim()}`
                : `Closed: ${dto.remarks.trim()}`,
            }
          : {}),
      },
    });
  }

  async getHistory(context: FullTenantContext, purchaseOrderId: string) {
    const po = await this.ensureOrderInOrg(
      context.organizationId,
      purchaseOrderId,
    );
    this.assertBranchPermitted(context, po.branchId);

    return this.prisma.purchaseOrderApprovalHistory.findMany({
      where: { organizationId: context.organizationId, purchaseOrderId },
      orderBy: { createdAt: 'asc' },
      include: {
        performedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
  }
}
