import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSupplierInvoiceDto,
  DisputeSupplierInvoiceDto,
  ListSupplierInvoicesQueryDto,
  UpdateSupplierInvoiceDto,
} from './dto/procurement.dto';

const DEC_ZERO = new Prisma.Decimal('0.00');

@Injectable()
export class SupplierInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private resolveBranchScope(
    context: FullTenantContext,
    requestedBranchId?: string,
  ): string[] | undefined {
    const canAll = context.isOwner || context.isSuperAdmin;
    if (requestedBranchId) {
      if (!canAll && !context.authorizedBranchIds.includes(requestedBranchId)) {
        throw new ForbiddenException('Access to requested branch is denied');
      }
      return [requestedBranchId];
    }
    return canAll ? undefined : context.authorizedBranchIds;
  }

  private assertBranchPermitted(context: FullTenantContext, branchId: string) {
    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException('Access to invoice branch is denied');
    }
  }

  private toDec(
    val: string | undefined,
    fieldName: string,
    defaultVal = DEC_ZERO,
  ): Prisma.Decimal {
    if (val === undefined || val === '') return defaultVal;
    const dec = new Prisma.Decimal(val);
    if (dec.isNegative()) {
      throw new BadRequestException(`${fieldName} cannot be negative`);
    }
    return dec.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  async listInvoices(
    context: FullTenantContext,
    query: ListSupplierInvoicesQueryDto,
  ) {
    const scopedBranches = this.resolveBranchScope(context, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.SupplierInvoiceWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.accountingExportStatus
        ? { accountingExportStatus: query.accountingExportStatus }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.supplierInvoice.count({ where }),
      this.prisma.supplierInvoice.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { invoiceDate: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: {
              id: true,
              supplierCode: true,
              supplierName: true,
              gstin: true,
            },
          },
          purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
          grn: { select: { id: true, grnNumber: true } },
        },
      }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getInvoiceDetails(context: FullTenantContext, invoiceId: string) {
    const inv = await this.prisma.supplierInvoice.findFirst({
      where: { id: invoiceId, organizationId: context.organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: true,
        purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
        grn: { select: { id: true, grnNumber: true } },
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        verifiedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
    if (!inv) {
      throw new NotFoundException('Supplier invoice record not found');
    }
    this.assertBranchPermitted(context, inv.branchId);
    return inv;
  }

  async createInvoice(
    context: FullTenantContext,
    dto: CreateSupplierInvoiceDto,
  ) {
    const branchId = dto.branchId ?? context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('branchId or X-Branch-Id is required');
    }
    this.assertBranchPermitted(context, branchId);

    const [branch, supplier] = await Promise.all([
      this.prisma.branch.findFirst({
        where: {
          id: branchId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
      this.prisma.supplier.findFirst({
        where: {
          id: dto.supplierId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
    ]);

    if (!branch || !branch.isActive) {
      throw new BadRequestException('Branch is invalid or inactive');
    }
    if (!supplier) {
      throw new NotFoundException('Supplier not found in organization');
    }

    const invoiceNum = dto.supplierInvoiceNumber.trim();
    const dup = await this.prisma.supplierInvoice.findUnique({
      where: {
        organizationId_supplierId_supplierInvoiceNumber: {
          organizationId: context.organizationId,
          supplierId: supplier.id,
          supplierInvoiceNumber: invoiceNum,
        },
      },
    });
    if (dup) {
      throw new ConflictException(
        `Invoice number "${invoiceNum}" is already recorded for this supplier`,
      );
    }

    if (dto.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findFirst({
        where: {
          id: dto.purchaseOrderId,
          organizationId: context.organizationId,
          supplierId: supplier.id,
          deletedAt: null,
        },
      });
      if (!po) {
        throw new NotFoundException(
          'Referenced purchase order not found for supplier in organization',
        );
      }
    }

    if (dto.grnId) {
      const grn = await this.prisma.goodsReceivedNote.findFirst({
        where: {
          id: dto.grnId,
          organizationId: context.organizationId,
          supplierId: supplier.id,
        },
      });
      if (!grn) {
        throw new NotFoundException(
          'Referenced GRN not found for supplier in organization',
        );
      }
    }

    const taxableAmount = this.toDec(dto.taxableAmount, 'taxableAmount');
    const cgstAmount = this.toDec(dto.cgstAmount, 'cgstAmount');
    const sgstAmount = this.toDec(dto.sgstAmount, 'sgstAmount');
    const igstAmount = this.toDec(dto.igstAmount, 'igstAmount');
    const splitTax = cgstAmount.plus(sgstAmount).plus(igstAmount);
    const taxAmount =
      dto.taxAmount !== undefined
        ? this.toDec(dto.taxAmount, 'taxAmount')
        : splitTax;
    const discountAmount = this.toDec(dto.discountAmount, 'discountAmount');
    const grandTotal = this.toDec(dto.grandTotal, 'grandTotal');

    const created = await this.prisma.supplierInvoice.create({
      data: {
        organizationId: context.organizationId,
        branchId,
        supplierId: supplier.id,
        purchaseOrderId: dto.purchaseOrderId ?? null,
        grnId: dto.grnId ?? null,
        supplierInvoiceNumber: invoiceNum,
        invoiceDate: new Date(dto.invoiceDate),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        taxableAmount,
        taxAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        discountAmount,
        grandTotal,
        currency: dto.currency?.trim().toUpperCase() || 'INR',
        status: 'RECORDED',
        accountingExportStatus: 'NOT_EXPORTED',
        documentReference: dto.documentReference?.trim() || null,
        notes: dto.notes?.trim() || null,
        createdById: context.userId,
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: {
          select: { id: true, supplierCode: true, supplierName: true },
        },
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_INVOICE_RECORDED',
      entityType: 'SupplierInvoice',
      entityId: created.id,
      metadata: {
        supplierInvoiceNumber: invoiceNum,
        supplierId: supplier.id,
        grandTotal: grandTotal.toFixed(2),
      },
    });

    return created;
  }

  async updateInvoice(
    context: FullTenantContext,
    invoiceId: string,
    dto: UpdateSupplierInvoiceDto,
  ) {
    const existing = await this.getInvoiceDetails(context, invoiceId);
    if (existing.status === 'VERIFIED') {
      throw new ConflictException(
        'Verified supplier invoice cannot be edited directly',
      );
    }

    return this.prisma.supplierInvoice.update({
      where: { id: existing.id },
      data: {
        ...(dto.dueDate !== undefined
          ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null }
          : {}),
        ...(dto.documentReference !== undefined
          ? { documentReference: dto.documentReference?.trim() || null }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
      },
    });
  }

  async verifyInvoice(context: FullTenantContext, invoiceId: string) {
    const existing = await this.getInvoiceDetails(context, invoiceId);
    if (existing.status !== 'RECORDED' && existing.status !== 'DISPUTED') {
      throw new ConflictException(
        `Invoice in status "${existing.status}" cannot be verified`,
      );
    }

    const updated = await this.prisma.supplierInvoice.update({
      where: { id: existing.id },
      data: {
        status: 'VERIFIED',
        accountingExportStatus: 'READY_FOR_POSTING',
        verifiedById: context.userId,
        verifiedAt: new Date(),
        disputeReason: null,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: existing.branchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_INVOICE_VERIFIED',
      entityType: 'SupplierInvoice',
      entityId: existing.id,
      metadata: {
        supplierInvoiceNumber: existing.supplierInvoiceNumber,
        accountingExportStatus: 'READY_FOR_POSTING',
      },
    });

    return updated;
  }

  async disputeInvoice(
    context: FullTenantContext,
    invoiceId: string,
    dto: DisputeSupplierInvoiceDto,
  ) {
    const existing = await this.getInvoiceDetails(context, invoiceId);
    if (existing.status === 'CANCELLED') {
      throw new ConflictException('Cancelled invoice cannot be disputed');
    }

    const updated = await this.prisma.supplierInvoice.update({
      where: { id: existing.id },
      data: {
        status: 'DISPUTED',
        accountingExportStatus: 'NOT_EXPORTED',
        disputeReason: dto.reason.trim(),
        disputedAt: new Date(),
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: existing.branchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_INVOICE_DISPUTED',
      entityType: 'SupplierInvoice',
      entityId: existing.id,
      metadata: { reason: dto.reason.trim() },
    });

    return updated;
  }

  /**
   * Read-only integration contract for future Accounting & Finance module.
   * Exposes verified supplier invoice payables with full PO/GRN/Tax traceability
   * without creating journal entries or duplicate ledgers inside Procurement.
   */
  async getAccountingIntegrationFeed(
    context: FullTenantContext,
    branchId?: string,
  ) {
    const scopedBranches = this.resolveBranchScope(context, branchId);
    const verifiedInvoices = await this.prisma.supplierInvoice.findMany({
      where: {
        organizationId: context.organizationId,
        status: 'VERIFIED',
        ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      },
      orderBy: { verifiedAt: 'desc' },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: {
          select: {
            id: true,
            supplierCode: true,
            supplierName: true,
            gstin: true,
            pan: true,
            paymentTermsDays: true,
            stateCode: true,
          },
        },
        purchaseOrder: {
          select: {
            id: true,
            purchaseOrderNumber: true,
            grandTotal: true,
          },
        },
        grn: {
          select: {
            id: true,
            grnNumber: true,
            receivedDate: true,
            status: true,
          },
        },
      },
    });

    return {
      contractVersion: '1.0',
      note: 'Read-only verified vendor payables handoff for Accounting & Finance module',
      items: verifiedInvoices.map((inv) => ({
        invoiceId: inv.id,
        supplierInvoiceNumber: inv.supplierInvoiceNumber,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        accountingExportStatus: inv.accountingExportStatus,
        accountingReferenceId: inv.accountingReferenceId,
        branch: inv.branch,
        supplier: inv.supplier,
        purchaseOrder: inv.purchaseOrder,
        grn: inv.grn,
        taxBreakdown: {
          taxableAmount: inv.taxableAmount,
          cgstAmount: inv.cgstAmount,
          sgstAmount: inv.sgstAmount,
          igstAmount: inv.igstAmount,
          taxAmount: inv.taxAmount,
          discountAmount: inv.discountAmount,
          grandTotal: inv.grandTotal,
          currency: inv.currency,
        },
      })),
    };
  }
}
