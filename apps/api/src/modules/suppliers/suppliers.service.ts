import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import {
  CreateSupplierDocumentDto,
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
  UpdateSupplierStatusDto,
} from './dto/suppliers.dto';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: CatalogSequenceService,
    private readonly auditService: AuditService,
  ) {}

  private toOptionalDecimal(
    value: string | undefined | null,
    fieldName: string,
  ): Prisma.Decimal | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    const dec = new Prisma.Decimal(value);
    if (dec.isNegative()) {
      throw new BadRequestException(`${fieldName} cannot be negative`);
    }
    return dec;
  }

  async ensureSupplierInOrg(organizationId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: {
        id: supplierId,
        organizationId,
        deletedAt: null,
      },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
    return supplier;
  }

  async listSuppliers(
    context: FullTenantContext,
    query: ListSuppliersQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'desc';
    const rawQ = query.q?.trim();

    const where: Prisma.SupplierWhereInput = {
      organizationId: context.organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierType ? { supplierType: query.supplierType } : {}),
      ...(rawQ
        ? {
            OR: [
              { supplierName: { contains: rawQ, mode: 'insensitive' } },
              { supplierCode: { contains: rawQ, mode: 'insensitive' } },
              { legalName: { contains: rawQ, mode: 'insensitive' } },
              { primaryContactName: { contains: rawQ, mode: 'insensitive' } },
              { email: { contains: rawQ, mode: 'insensitive' } },
              { phone: { contains: rawQ, mode: 'insensitive' } },
              { gstin: { contains: rawQ, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, suppliers, invoiceAgg] = await Promise.all([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ [sortBy]: sortOrder }, { createdAt: 'desc' }],
        include: {
          _count: {
            select: {
              contacts: true,
              addresses: true,
              productMappings: true,
              purchaseOrders: true,
              goodsReceivedNotes: true,
              supplierInvoices: true,
            },
          },
        },
      }),
      this.prisma.supplierInvoice.groupBy({
        by: ['supplierId'],
        where: {
          organizationId: context.organizationId,
          status: { in: ['RECORDED', 'VERIFIED', 'DISPUTED'] },
        },
        _sum: { grandTotal: true },
        _count: { id: true },
      }),
    ]);

    const invoiceMap = new Map(
      invoiceAgg.map((row) => [
        row.supplierId,
        {
          recordedInvoiceTotal: (row._sum.grandTotal ?? new Prisma.Decimal(0))
            .plus(0)
            .toFixed(2),
          recordedInvoiceCount: row._count.id,
        },
      ]),
    );

    const items = suppliers.map((s) => ({
      ...s,
      outstandingSummary: invoiceMap.get(s.id) ?? {
        recordedInvoiceTotal: '0.00',
        recordedInvoiceCount: 0,
      },
    }));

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

  async getSupplierSummary(context: FullTenantContext) {
    const [total, active, inactive, blocked, pendingPoCount] =
      await Promise.all([
        this.prisma.supplier.count({
          where: { organizationId: context.organizationId, deletedAt: null },
        }),
        this.prisma.supplier.count({
          where: {
            organizationId: context.organizationId,
            status: 'ACTIVE',
            deletedAt: null,
          },
        }),
        this.prisma.supplier.count({
          where: {
            organizationId: context.organizationId,
            status: 'INACTIVE',
            deletedAt: null,
          },
        }),
        this.prisma.supplier.count({
          where: {
            organizationId: context.organizationId,
            status: 'BLOCKED',
            deletedAt: null,
          },
        }),
        this.prisma.purchaseOrder.count({
          where: {
            organizationId: context.organizationId,
            status: {
              in: ['PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED'],
            },
            deletedAt: null,
          },
        }),
      ]);

    return {
      totalSuppliers: total,
      activeSuppliers: active,
      inactiveSuppliers: inactive,
      blockedSuppliers: blocked,
      openPurchaseOrders: pendingPoCount,
    };
  }

  async getSupplierDetails(context: FullTenantContext, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: {
        id: supplierId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        contacts: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
        productMappings: {
          orderBy: [{ isPreferred: 'desc' }, { createdAt: 'asc' }],
          include: {
            product: {
              select: {
                id: true,
                productCode: true,
                name: true,
                productType: true,
                inventoryUnit: true,
                hsnCode: true,
              },
            },
            productVariant: {
              select: {
                id: true,
                sku: true,
                variantName: true,
                purchaseCost: true,
                sellingPrice: true,
              },
            },
          },
        },
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const branchScope =
      context.isOwner || context.isSuperAdmin
        ? {}
        : { branchId: { in: context.authorizedBranchIds } };

    const [purchaseOrders, goodsReceivedNotes, supplierInvoices, invoiceSum] =
      await Promise.all([
        this.prisma.purchaseOrder.findMany({
          where: {
            organizationId: context.organizationId,
            supplierId,
            deletedAt: null,
            ...branchScope,
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { branch: { select: { id: true, code: true, name: true } } },
        }),
        this.prisma.goodsReceivedNote.findMany({
          where: {
            organizationId: context.organizationId,
            supplierId,
            ...branchScope,
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
          },
        }),
        this.prisma.supplierInvoice.findMany({
          where: {
            organizationId: context.organizationId,
            supplierId,
            ...branchScope,
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { branch: { select: { id: true, code: true, name: true } } },
        }),
        this.prisma.supplierInvoice.aggregate({
          where: {
            organizationId: context.organizationId,
            supplierId,
            status: { in: ['RECORDED', 'VERIFIED', 'DISPUTED'] },
            ...branchScope,
          },
          _sum: { grandTotal: true },
          _count: { id: true },
        }),
      ]);

    return {
      ...supplier,
      purchaseOrders,
      goodsReceivedNotes,
      supplierInvoices,
      outstandingSummary: {
        recordedInvoiceTotal: (
          invoiceSum._sum.grandTotal ?? new Prisma.Decimal(0)
        ).toFixed(2),
        recordedInvoiceCount: invoiceSum._count.id,
      },
    };
  }

  async createSupplier(
    context: FullTenantContext,
    dto: CreateSupplierDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const explicitCode = dto.supplierCode?.trim().toUpperCase();
    if (explicitCode) {
      const dupCode = await this.prisma.supplier.findUnique({
        where: {
          organizationId_supplierCode: {
            organizationId: context.organizationId,
            supplierCode: explicitCode,
          },
        },
      });
      if (dupCode) {
        throw new ConflictException(
          `Supplier code "${explicitCode}" already exists in this organization`,
        );
      }
    }

    const normalizedGstin = dto.gstin?.trim().toUpperCase() || null;
    if (normalizedGstin && !dto.allowDuplicateGstin) {
      const dupGstin = await this.prisma.supplier.findFirst({
        where: {
          organizationId: context.organizationId,
          gstin: normalizedGstin,
          deletedAt: null,
        },
        select: { id: true, supplierCode: true, supplierName: true },
      });
      if (dupGstin) {
        throw new ConflictException(
          `Supplier "${dupGstin.supplierName}" (${dupGstin.supplierCode}) already uses GSTIN ${normalizedGstin}`,
        );
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const supplierCode =
        explicitCode ||
        (await this.sequenceService.allocateNext(
          context.organizationId,
          'SUPPLIER',
          'SUP',
          tx,
        ));

      return tx.supplier.create({
        data: {
          organizationId: context.organizationId,
          supplierCode,
          supplierName: dto.supplierName.trim(),
          legalName: dto.legalName?.trim() || null,
          displayName: dto.displayName?.trim() || null,
          supplierType: dto.supplierType ?? 'DISTRIBUTOR',
          primaryContactName: dto.primaryContactName?.trim() || null,
          email: dto.email?.trim().toLowerCase() || null,
          phone: dto.phone?.trim() || null,
          alternatePhone: dto.alternatePhone?.trim() || null,
          website: dto.website?.trim() || null,
          gstin: normalizedGstin,
          pan: dto.pan?.trim().toUpperCase() || null,
          businessRegistrationNumber:
            dto.businessRegistrationNumber?.trim() || null,
          billingAddress: dto.billingAddress?.trim() || null,
          shippingAddress: dto.shippingAddress?.trim() || null,
          city: dto.city?.trim() || null,
          state: dto.state?.trim() || null,
          stateCode: dto.stateCode?.trim() || null,
          pincode: dto.pincode?.trim() || null,
          country: dto.country?.trim() || 'India',
          paymentTermsDays: dto.paymentTermsDays ?? 30,
          creditLimit: this.toOptionalDecimal(dto.creditLimit, 'creditLimit'),
          openingBalance:
            this.toOptionalDecimal(dto.openingBalance, 'openingBalance') ??
            new Prisma.Decimal('0.00'),
          notes: dto.notes?.trim() || null,
          status: 'ACTIVE',
          createdById: context.userId,
          updatedById: context.userId,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: created.id,
      metadata: {
        supplierCode: created.supplierCode,
        supplierName: created.supplierName,
        gstin: created.gstin,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return created;
  }

  async updateSupplier(
    context: FullTenantContext,
    supplierId: string,
    dto: UpdateSupplierDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const existing = await this.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const normalizedGstin =
      dto.gstin !== undefined
        ? dto.gstin?.trim().toUpperCase() || null
        : undefined;

    if (
      normalizedGstin &&
      normalizedGstin !== existing.gstin &&
      !dto.allowDuplicateGstin
    ) {
      const dupGstin = await this.prisma.supplier.findFirst({
        where: {
          organizationId: context.organizationId,
          gstin: normalizedGstin,
          id: { not: supplierId },
          deletedAt: null,
        },
        select: { id: true, supplierCode: true, supplierName: true },
      });
      if (dupGstin) {
        throw new ConflictException(
          `Supplier "${dupGstin.supplierName}" (${dupGstin.supplierCode}) already uses GSTIN ${normalizedGstin}`,
        );
      }
    }

    const updated = await this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        ...(dto.supplierName !== undefined
          ? { supplierName: dto.supplierName.trim() }
          : {}),
        ...(dto.legalName !== undefined
          ? { legalName: dto.legalName?.trim() || null }
          : {}),
        ...(dto.displayName !== undefined
          ? { displayName: dto.displayName?.trim() || null }
          : {}),
        ...(dto.supplierType !== undefined
          ? { supplierType: dto.supplierType }
          : {}),
        ...(dto.primaryContactName !== undefined
          ? { primaryContactName: dto.primaryContactName?.trim() || null }
          : {}),
        ...(dto.email !== undefined
          ? { email: dto.email?.trim().toLowerCase() || null }
          : {}),
        ...(dto.phone !== undefined
          ? { phone: dto.phone?.trim() || null }
          : {}),
        ...(dto.alternatePhone !== undefined
          ? { alternatePhone: dto.alternatePhone?.trim() || null }
          : {}),
        ...(dto.website !== undefined
          ? { website: dto.website?.trim() || null }
          : {}),
        ...(normalizedGstin !== undefined ? { gstin: normalizedGstin } : {}),
        ...(dto.pan !== undefined
          ? { pan: dto.pan?.trim().toUpperCase() || null }
          : {}),
        ...(dto.businessRegistrationNumber !== undefined
          ? {
              businessRegistrationNumber:
                dto.businessRegistrationNumber?.trim() || null,
            }
          : {}),
        ...(dto.billingAddress !== undefined
          ? { billingAddress: dto.billingAddress?.trim() || null }
          : {}),
        ...(dto.shippingAddress !== undefined
          ? { shippingAddress: dto.shippingAddress?.trim() || null }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city?.trim() || null } : {}),
        ...(dto.state !== undefined
          ? { state: dto.state?.trim() || null }
          : {}),
        ...(dto.stateCode !== undefined
          ? { stateCode: dto.stateCode?.trim() || null }
          : {}),
        ...(dto.pincode !== undefined
          ? { pincode: dto.pincode?.trim() || null }
          : {}),
        ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
        ...(dto.paymentTermsDays !== undefined
          ? { paymentTermsDays: dto.paymentTermsDays }
          : {}),
        ...(dto.creditLimit !== undefined
          ? {
              creditLimit: this.toOptionalDecimal(
                dto.creditLimit,
                'creditLimit',
              ),
            }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
        updatedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_UPDATED',
      entityType: 'Supplier',
      entityId: supplierId,
      metadata: { supplierCode: updated.supplierCode },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }

  async updateSupplierStatus(
    context: FullTenantContext,
    supplierId: string,
    dto: UpdateSupplierStatusDto,
  ) {
    const existing = await this.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    if (
      dto.status === 'BLOCKED' &&
      (!dto.reason || dto.reason.trim().length < 2)
    ) {
      throw new BadRequestException(
        'A reason is required when blocking a supplier',
      );
    }

    const updated = await this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        status: dto.status,
        blockedReason: dto.status === 'BLOCKED' ? dto.reason!.trim() : null,
        blockedAt: dto.status === 'BLOCKED' ? new Date() : null,
        blockedById: dto.status === 'BLOCKED' ? context.userId : null,
        updatedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_STATUS_CHANGED',
      entityType: 'Supplier',
      entityId: supplierId,
      metadata: {
        previousStatus: existing.status,
        newStatus: dto.status,
        reason: dto.reason ?? null,
      },
    });

    return updated;
  }

  async deleteSupplier(context: FullTenantContext, supplierId: string) {
    const existing = await this.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const [poCount, grnCount, returnCount, invoiceCount] = await Promise.all([
      this.prisma.purchaseOrder.count({
        where: { organizationId: context.organizationId, supplierId },
      }),
      this.prisma.goodsReceivedNote.count({
        where: { organizationId: context.organizationId, supplierId },
      }),
      this.prisma.purchaseReturn.count({
        where: { organizationId: context.organizationId, supplierId },
      }),
      this.prisma.supplierInvoice.count({
        where: { organizationId: context.organizationId, supplierId },
      }),
    ]);

    if (poCount + grnCount + returnCount + invoiceCount > 0) {
      throw new ConflictException(
        'Cannot delete supplier because procurement transactions exist; deactivate or block instead',
      );
    }

    await this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        deletedAt: new Date(),
        status: 'INACTIVE',
        updatedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'SUPPLIER_DELETED',
      entityType: 'Supplier',
      entityId: supplierId,
      metadata: { supplierCode: existing.supplierCode },
    });

    return { id: supplierId, deleted: true };
  }

  async addDocument(
    context: FullTenantContext,
    supplierId: string,
    dto: CreateSupplierDocumentDto,
  ) {
    await this.ensureSupplierInOrg(context.organizationId, supplierId);
    return this.prisma.supplierDocument.create({
      data: {
        organizationId: context.organizationId,
        supplierId,
        title: dto.title.trim(),
        documentType: dto.documentType.trim().toUpperCase(),
        documentReference: dto.documentReference.trim(),
        externalUrl: dto.externalUrl?.trim() || null,
        notes: dto.notes?.trim() || null,
        uploadedById: context.userId,
      },
    });
  }

  async getPurchaseHistory(context: FullTenantContext, supplierId: string) {
    await this.ensureSupplierInOrg(context.organizationId, supplierId);
    const branchScope =
      context.isOwner || context.isSuperAdmin
        ? {}
        : { branchId: { in: context.authorizedBranchIds } };

    const [orders, grns, returns, invoices] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: {
          organizationId: context.organizationId,
          supplierId,
          deletedAt: null,
          ...branchScope,
        },
        orderBy: { orderDate: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true, goodsReceivedNotes: true } },
        },
      }),
      this.prisma.goodsReceivedNote.findMany({
        where: {
          organizationId: context.organizationId,
          supplierId,
          ...branchScope,
        },
        orderBy: { receivedDate: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
        },
      }),
      this.prisma.purchaseReturn.findMany({
        where: {
          organizationId: context.organizationId,
          supplierId,
          ...branchScope,
        },
        orderBy: { returnDate: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.supplierInvoice.findMany({
        where: {
          organizationId: context.organizationId,
          supplierId,
          ...branchScope,
        },
        orderBy: { invoiceDate: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);

    return {
      purchaseOrders: orders,
      goodsReceivedNotes: grns,
      purchaseReturns: returns,
      supplierInvoices: invoices,
    };
  }
}
