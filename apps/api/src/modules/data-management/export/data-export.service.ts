import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataExportCategory, DataExportFormat, Prisma } from '@prisma/client';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FullTenantContext } from '../../../common/decorators/security.decorators';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { DocumentStorageService } from '../../documents/storage/storage.service';
import { EXPORT_EXPIRY_HOURS, MAX_EXPORT_ROWS } from '../data-management.types';
import type {
  CreateExportJobDto,
  ListJobsQueryDto,
} from '../dto/data-management.dto';
import {
  ExportColumn,
  generateCsvBuffer,
  generateJsonBuffer,
  generatePdfBuffer,
  generateXlsxBuffer,
} from '../formatters/export-formatter.util';

const CATEGORY_PERMISSIONS: Record<DataExportCategory, string[]> = {
  CUSTOMERS: [OPTICA_PERMISSIONS.CUSTOMERS_READ],
  PRODUCTS_INVENTORY: [OPTICA_PERMISSIONS.PRODUCTS_READ],
  SUPPLIERS: [OPTICA_PERMISSIONS.SUPPLIERS_VIEW],
  SALES: [OPTICA_PERMISSIONS.SALES_READ],
  PROCUREMENT: [OPTICA_PERMISSIONS.PROCUREMENT_VIEW],
  ACCOUNTING: [
    OPTICA_PERMISSIONS.ACCOUNTING_READ,
    OPTICA_PERMISSIONS.ACCOUNTING_VIEW_DASHBOARD,
  ],
  CLINIC: [OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL],
  SPECTACLE_ORDERS: [
    OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW,
    OPTICA_PERMISSIONS.ORDERS_READ,
  ],
  REPORTS_ANALYTICS: [
    OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD,
    OPTICA_PERMISSIONS.REPORTS_READ,
  ],
  LOYALTY: [OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW],
  DOCUMENTS_METADATA: [OPTICA_PERMISSIONS.DOCUMENTS_VIEW],
};

@Injectable()
export class DataExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: DocumentStorageService,
    private readonly auditService: AuditService,
  ) {}

  private assertCategoryPermission(
    context: FullTenantContext,
    category: DataExportCategory,
  ): void {
    if (context.isOwner || context.isSuperAdmin) return;
    const requiredAny = CATEGORY_PERMISSIONS[category] ?? [];
    const allowed = requiredAny.some((perm) =>
      context.permissions.includes(perm),
    );
    if (!allowed) {
      throw new ForbiddenException(
        `Missing domain permission required to export ${category}`,
      );
    }
  }

  private resolveEffectiveBranchId(
    context: FullTenantContext,
    requestedBranchId?: string,
  ): string | null {
    if (requestedBranchId) {
      if (
        !context.isOwner &&
        !context.isSuperAdmin &&
        context.authorizedBranches.length > 0 &&
        !context.authorizedBranches.some((b) => b.id === requestedBranchId)
      ) {
        throw new ForbiddenException(
          'You do not have access to the requested branch',
        );
      }
      return requestedBranchId;
    }
    return context.activeBranchId ?? null;
  }

  private buildDateRange(
    filters?: Record<string, unknown>,
  ): { gte?: Date; lte?: Date } | undefined {
    const out: { gte?: Date; lte?: Date } = {};
    if (typeof filters?.dateFrom === 'string' && filters.dateFrom) {
      const d = new Date(filters.dateFrom);
      if (!Number.isNaN(d.getTime())) out.gte = d;
    }
    if (typeof filters?.dateTo === 'string' && filters.dateTo) {
      const d = new Date(filters.dateTo);
      if (!Number.isNaN(d.getTime())) out.lte = d;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  private async queryCategoryDataset(
    context: FullTenantContext,
    category: DataExportCategory,
    branchId: string | null,
    filters?: Record<string, unknown>,
  ): Promise<{
    columns: ExportColumn[];
    rows: Array<Record<string, unknown>>;
  }> {
    const orgId = context.organizationId;
    const dateRange = this.buildDateRange(filters);
    const statusFilter =
      typeof filters?.status === 'string' && filters.status
        ? filters.status
        : undefined;

    switch (category) {
      case 'CUSTOMERS': {
        const items = await this.prisma.customer.findMany({
          where: {
            organizationId: orgId,
            ...(branchId ? { createdBranchId: branchId } : {}),
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { createdAt: dateRange } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_ROWS,
          select: {
            id: true,
            customerNumber: true,
            displayName: true,
            primaryPhone: true,
            email: true,
            category: true,
            status: true,
            createdAt: true,
          },
        });
        return {
          columns: [
            { key: 'id', label: 'Customer ID' },
            { key: 'customerNumber', label: 'Customer Code' },
            { key: 'displayName', label: 'Name' },
            { key: 'primaryPhone', label: 'Phone' },
            { key: 'email', label: 'Email' },
            { key: 'category', label: 'Category' },
            { key: 'status', label: 'Status' },
            { key: 'createdAt', label: 'Registered At' },
          ],
          rows: items.map((c) => ({ ...c })),
        };
      }

      case 'PRODUCTS_INVENTORY': {
        const items = await this.prisma.productVariant.findMany({
          where: {
            organizationId: orgId,
            product: {
              ...(statusFilter
                ? { isActive: statusFilter.toUpperCase() === 'ACTIVE' }
                : {}),
              ...(typeof filters?.categoryId === 'string' && filters.categoryId
                ? { categoryId: filters.categoryId }
                : {}),
            },
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_ROWS,
          include: {
            product: {
              include: { category: true, brand: true },
            },
            inventories: {
              where: { ...(branchId ? { branchId } : {}) },
              include: { branch: { select: { code: true } } },
            },
          },
        });
        return {
          columns: [
            { key: 'productId', label: 'Product ID' },
            { key: 'sku', label: 'SKU' },
            { key: 'barcode', label: 'Barcode' },
            { key: 'productName', label: 'Product Name' },
            { key: 'productType', label: 'Product Type' },
            { key: 'category', label: 'Category' },
            { key: 'brand', label: 'Brand' },
            { key: 'model', label: 'Model' },
            { key: 'costPrice', label: 'Cost Price' },
            { key: 'sellingPrice', label: 'Selling Price' },
            { key: 'gstRate', label: 'GST %' },
            { key: 'stockQty', label: 'Stock Qty' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((v) => ({
            productId: v.productId,
            sku: v.sku,
            barcode: v.barcode ?? '',
            productName: v.product.name,
            productType: v.product.productType,
            category: v.product.category?.name ?? '',
            brand: v.product.brand?.name ?? '',
            model: v.product.modelName ?? v.product.modelNumber ?? '',
            costPrice: String(v.purchaseCost ?? 0),
            sellingPrice: String(v.sellingPrice ?? 0),
            gstRate: String(v.product.gstRate ?? ''),
            stockQty: v.inventories.reduce(
              (s, st) => s + Number(st.quantityOnHand ?? 0),
              0,
            ),
            status: v.product.isActive ? 'ACTIVE' : 'INACTIVE',
          })),
        };
      }

      case 'SUPPLIERS': {
        const items = await this.prisma.supplier.findMany({
          where: {
            organizationId: orgId,
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { createdAt: dateRange } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'supplierCode', label: 'Supplier Code' },
            { key: 'supplierName', label: 'Name' },
            { key: 'phone', label: 'Phone' },
            { key: 'email', label: 'Email' },
            { key: 'gstin', label: 'GSTIN' },
            { key: 'city', label: 'City' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((s) => ({
            supplierCode: s.supplierCode,
            supplierName: s.supplierName,
            phone: s.phone ?? '',
            email: s.email ?? '',
            gstin: s.gstin ?? '',
            city: s.city ?? '',
            status: s.status,
          })),
        };
      }

      case 'SALES': {
        const items = await this.prisma.salesInvoice.findMany({
          where: {
            organizationId: orgId,
            ...(branchId ? { branchId } : {}),
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { issuedAt: dateRange } : {}),
          },
          orderBy: { issuedAt: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'invoiceNumber', label: 'Invoice Number' },
            { key: 'financialYear', label: 'FY' },
            { key: 'invoiceType', label: 'Type' },
            { key: 'issuedAt', label: 'Issued At' },
            { key: 'taxableAmount', label: 'Taxable' },
            { key: 'taxAmount', label: 'Tax' },
            { key: 'discountAmount', label: 'Discount' },
            { key: 'grandTotal', label: 'Grand Total' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((inv) => ({
            invoiceNumber: inv.invoiceNumber,
            financialYear: inv.financialYear,
            invoiceType: inv.invoiceType,
            issuedAt: inv.issuedAt.toISOString(),
            taxableAmount: String(inv.taxableAmount),
            taxAmount: String(inv.taxAmount),
            discountAmount: String(inv.discountAmount),
            grandTotal: String(inv.grandTotal),
            status: inv.status,
          })),
        };
      }

      case 'PROCUREMENT': {
        const items = await this.prisma.purchaseOrder.findMany({
          where: {
            organizationId: orgId,
            ...(branchId ? { branchId } : {}),
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { orderDate: dateRange } : {}),
          },
          include: { supplier: { select: { supplierName: true } } },
          orderBy: { orderDate: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'purchaseOrderNumber', label: 'PO Number' },
            { key: 'supplier', label: 'Supplier' },
            { key: 'orderDate', label: 'Order Date' },
            { key: 'taxableAmount', label: 'Taxable' },
            { key: 'taxAmount', label: 'Tax' },
            { key: 'grandTotal', label: 'Grand Total' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((po) => ({
            purchaseOrderNumber: po.purchaseOrderNumber,
            supplier: po.supplier.supplierName,
            orderDate: po.orderDate.toISOString().slice(0, 10),
            taxableAmount: String(po.taxableAmount),
            taxAmount: String(po.taxAmount),
            grandTotal: String(po.grandTotal),
            status: po.status,
          })),
        };
      }

      case 'ACCOUNTING': {
        const items = await this.prisma.ledgerAccount.findMany({
          where: { organizationId: orgId },
          include: { group: { select: { name: true } } },
          orderBy: { code: 'asc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'code', label: 'Account Code' },
            { key: 'name', label: 'Account Name' },
            { key: 'group', label: 'Group' },
            { key: 'nature', label: 'Nature' },
            { key: 'subtype', label: 'Subtype' },
            { key: 'isActive', label: 'Active' },
          ],
          rows: items.map((a) => ({
            code: a.code,
            name: a.name,
            group: a.group.name,
            nature: a.nature,
            subtype: a.subtype,
            isActive: a.isActive,
          })),
        };
      }

      case 'CLINIC': {
        const items = await this.prisma.appointment.findMany({
          where: {
            organizationId: orgId,
            ...(branchId ? { branchId } : {}),
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { startTime: dateRange } : {}),
          },
          orderBy: { startTime: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'appointmentNumber', label: 'Appointment #' },
            { key: 'scheduledStart', label: 'Scheduled At' },
            { key: 'visitType', label: 'Visit Type' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((a) => ({
            appointmentNumber: a.appointmentNumber,
            scheduledStart: a.startTime.toISOString(),
            visitType: a.appointmentType,
            status: a.status,
          })),
        };
      }

      case 'SPECTACLE_ORDERS': {
        const items = await this.prisma.spectacleOrder.findMany({
          where: {
            organizationId: orgId,
            ...(branchId ? { branchId } : {}),
            ...(statusFilter ? { status: statusFilter as never } : {}),
            ...(dateRange ? { orderDate: dateRange } : {}),
          },
          orderBy: { orderDate: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'orderNumber', label: 'Order #' },
            { key: 'orderType', label: 'Type' },
            { key: 'orderSource', label: 'Source' },
            { key: 'orderDate', label: 'Order Date' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((o) => ({
            orderNumber: o.orderNumber,
            orderType: o.orderType,
            orderSource: o.orderSource,
            orderDate: o.orderDate.toISOString().slice(0, 10),
            status: o.status,
          })),
        };
      }

      case 'LOYALTY': {
        const items = await this.prisma.loyaltyAccount.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_ROWS,
        });
        return {
          columns: [
            { key: 'accountNumber', label: 'Account #' },
            { key: 'pointsBalance', label: 'Points Balance' },
            { key: 'lifetimeEarned', label: 'Lifetime Earned' },
            { key: 'lifetimeRedeemed', label: 'Lifetime Redeemed' },
            { key: 'status', label: 'Status' },
          ],
          rows: items.map((l) => ({
            accountNumber: l.accountNumber,
            pointsBalance: l.pointsBalance,
            lifetimeEarned: l.lifetimeEarned,
            lifetimeRedeemed: l.lifetimeRedeemed,
            status: l.status,
          })),
        };
      }

      case 'REPORTS_ANALYTICS': {
        const [importStats, exportStats] = await Promise.all([
          this.prisma.dataImportJob.groupBy({
            by: ['entityType', 'status'],
            where: { organizationId: orgId },
            _count: { _all: true },
          }),
          this.prisma.dataExportJob.groupBy({
            by: ['category', 'status'],
            where: { organizationId: orgId },
            _count: { _all: true },
          }),
        ]);
        const rows = [
          ...importStats.map((r) => ({
            jobKind: 'IMPORT',
            type: r.entityType,
            status: r.status,
            count: r._count._all,
          })),
          ...exportStats.map((r) => ({
            jobKind: 'EXPORT',
            type: r.category,
            status: r.status,
            count: r._count._all,
          })),
        ];
        return {
          columns: [
            { key: 'jobKind', label: 'Operation' },
            { key: 'type', label: 'Category / Entity' },
            { key: 'status', label: 'Status' },
            { key: 'count', label: 'Job Count' },
          ],
          rows,
        };
      }

      case 'DOCUMENTS_METADATA': {
        const hasClinical = context.permissions.includes(
          OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
        );
        const items = await this.prisma.document.findMany({
          where: {
            organizationId: orgId,
            status: { notIn: ['PURGED'] },
            ...(branchId ? { branchId } : {}),
            ...(hasClinical
              ? {}
              : {
                  visibility: { not: 'CLINICAL_RESTRICTED' },
                  patientId: null,
                  NOT: { categoryCode: { startsWith: 'CLINICAL' } },
                }),
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_ROWS,
          select: {
            documentNumber: true,
            title: true,
            categoryCode: true,
            mimeType: true,
            fileSizeBytes: true,
            status: true,
            retentionStatus: true,
            legalHold: true,
            createdAt: true,
          },
        });
        return {
          columns: [
            { key: 'documentNumber', label: 'Document #' },
            { key: 'title', label: 'Title' },
            { key: 'categoryCode', label: 'Category' },
            { key: 'mimeType', label: 'MIME Type' },
            { key: 'fileSizeBytes', label: 'Size (Bytes)' },
            { key: 'status', label: 'Status' },
            { key: 'retentionStatus', label: 'Retention' },
            { key: 'legalHold', label: 'Legal Hold' },
            { key: 'createdAt', label: 'Uploaded At' },
          ],
          rows: items.map((d) => ({
            ...d,
            fileSizeBytes: String(d.fileSizeBytes),
            createdAt: d.createdAt.toISOString(),
          })),
        };
      }
    }
  }

  private sanitizeExportJob(job: {
    id: string;
    organizationId: string;
    branchId: string | null;
    requestedByUserId: string;
    category: DataExportCategory;
    format: DataExportFormat;
    status: string;
    filters: Prisma.JsonValue;
    selectedFields: Prisma.JsonValue;
    rowCount: number;
    fileSizeBytes: bigint | null;
    checksumSha256: string | null;
    outputFileName: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    expiresAt: Date | null;
    failureReason: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: job.id,
      organizationId: job.organizationId,
      branchId: job.branchId,
      requestedByUserId: job.requestedByUserId,
      category: job.category,
      format: job.format,
      status: job.status,
      filters: job.filters,
      selectedFields: job.selectedFields,
      rowCount: job.rowCount,
      fileSizeBytes: job.fileSizeBytes ? job.fileSizeBytes.toString() : null,
      checksumSha256: job.checksumSha256,
      outputFileName: job.outputFileName,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      expiresAt: job.expiresAt,
      failureReason: job.failureReason,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  async createAndExecuteExport(
    context: FullTenantContext,
    dto: CreateExportJobDto,
    ipAddress?: string,
  ) {
    this.assertCategoryPermission(context, dto.category);
    const branchId = this.resolveEffectiveBranchId(context, dto.branchId);
    const now = new Date();
    const jobId = randomUUID();

    await this.prisma.dataExportJob.create({
      data: {
        id: jobId,
        organizationId: context.organizationId,
        branchId,
        requestedByUserId: context.userId,
        category: dto.category,
        format: dto.format,
        status: 'PROCESSING',
        filters: (dto.filters ?? {}) as Prisma.InputJsonValue,
        selectedFields: dto.selectedFields ?? [],
        startedAt: now,
      },
    });

    try {
      const { columns, rows } = await this.queryCategoryDataset(
        context,
        dto.category,
        branchId,
        dto.filters,
      );

      const finalColumns =
        dto.selectedFields && dto.selectedFields.length > 0
          ? columns.filter((c) => dto.selectedFields!.includes(c.key))
          : columns;
      const effectiveCols = finalColumns.length > 0 ? finalColumns : columns;

      let buffer: Buffer;
      let mimeType: string;
      let ext: string;

      if (dto.format === 'XLSX') {
        buffer = await generateXlsxBuffer(dto.category, effectiveCols, rows);
        mimeType =
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        ext = 'xlsx';
      } else if (dto.format === 'PDF') {
        buffer = await generatePdfBuffer(
          `OPTICA Export — ${dto.category}`,
          `Generated ${now.toISOString()} · Rows: ${rows.length}`,
          effectiveCols,
          rows,
        );
        mimeType = 'application/pdf';
        ext = 'pdf';
      } else if (dto.format === 'CSV') {
        buffer = generateCsvBuffer(effectiveCols, rows);
        mimeType = 'text/csv';
        ext = 'csv';
      } else {
        buffer = generateJsonBuffer(
          { category: dto.category, branchId, filters: dto.filters ?? {} },
          rows,
        );
        mimeType = 'application/json';
        ext = 'json';
      }

      const checksumSha256 = createHash('sha256').update(buffer).digest('hex');
      const storageKey = `${context.organizationId}/data-management/exports/${jobId}.${ext}`;
      const outputFileName = `optica-${dto.category.toLowerCase()}-${now.toISOString().slice(0, 10)}.${ext}`;

      await this.storageService.putObject({
        key: storageKey,
        body: Readable.from([buffer]),
        contentType: mimeType,
        contentLength: buffer.length,
      });

      const expiresAt = new Date(
        now.getTime() + EXPORT_EXPIRY_HOURS * 3_600_000,
      );
      const completed = await this.prisma.dataExportJob.update({
        where: { id: jobId },
        data: {
          status: 'COMPLETED',
          rowCount: rows.length,
          fileSizeBytes: BigInt(buffer.length),
          checksumSha256,
          outputFileName,
          outputStorageKey: storageKey,
          completedAt: new Date(),
          expiresAt,
        },
      });

      await this.auditService.log({
        organizationId: context.organizationId,
        branchId,
        actorUserId: context.userId,
        action: 'data_management.export.completed',
        entityType: 'DataExportJob',
        entityId: jobId,
        metadata: {
          category: dto.category,
          format: dto.format,
          rowCount: rows.length,
          checksumSha256,
        },
        ipAddress,
      });

      return this.sanitizeExportJob(completed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.prisma.dataExportJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          failureReason: msg.slice(0, 500),
          completedAt: new Date(),
        },
      });
      throw err;
    }
  }

  async listExportJobs(context: FullTenantContext, query: ListJobsQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Prisma.DataExportJobWhereInput = {
      organizationId: context.organizationId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.dataExportJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.dataExportJob.count({ where }),
    ]);
    return {
      items: items.map((j) => this.sanitizeExportJob(j)),
      total,
      page,
      limit,
    };
  }

  async getExportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataExportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Export job not found in organization');
    }
    return this.sanitizeExportJob(job);
  }

  async prepareExportDownload(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataExportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Export job not found in organization');
    }
    this.assertCategoryPermission(context, job.category);

    if (job.status !== 'COMPLETED' || !job.outputStorageKey) {
      throw new NotFoundException('Export file is not available for download');
    }
    if (job.expiresAt && job.expiresAt <= new Date()) {
      await this.prisma.dataExportJob.update({
        where: { id: job.id },
        data: { status: 'EXPIRED' },
      });
      throw new NotFoundException('Export file has expired');
    }

    const obj = await this.storageService.getObject(job.outputStorageKey);
    const mimeMap: Record<DataExportFormat, string> = {
      PDF: 'application/pdf',
      XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      JSON: 'application/json',
      CSV: 'text/csv',
    };
    return {
      stream: obj.stream,
      fileName: job.outputFileName ?? `export.${job.format.toLowerCase()}`,
      mimeType: mimeMap[job.format],
    };
  }
}
