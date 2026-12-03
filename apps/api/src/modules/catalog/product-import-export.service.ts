import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductType } from '@prisma/client';
import {
  INVENTORY_UNITS,
  PRODUCT_TYPES,
  TAX_CATEGORIES,
} from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { parseCsvMatrix, sanitizeCsvCell } from '../../common/utils/csv.util';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from './catalog-sequence.service';
import {
  ExecuteProductImportDto,
  PreviewProductImportDto,
  SearchProductsQueryDto,
} from './dto/catalog.dto';
import { ProductsService } from './products.service';

export interface ParsedProductPreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  mapped: {
    name: string;
    productType: ProductType;
    sku?: string;
    barcode?: string;
    variantName: string;
    brandName?: string;
    categoryCode?: string;
    hsnCode?: string;
    gstRate?: string;
    purchaseCost: string;
    sellingPrice: string;
    mrp?: string;
    inventoryUnit: (typeof INVENTORY_UNITS)[number];
  } | null;
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
  errors: string[];
  duplicateReason?: string;
}

const HEADER_ALIASES: Record<string, string> = {
  name: 'name',
  productname: 'name',
  product_name: 'name',
  'product name': 'name',
  producttype: 'productType',
  product_type: 'productType',
  type: 'productType',
  sku: 'sku',
  barcode: 'barcode',
  variant: 'variantName',
  variantname: 'variantName',
  variant_name: 'variantName',
  brand: 'brandName',
  brandname: 'brandName',
  categorycode: 'categoryCode',
  category_code: 'categoryCode',
  category: 'categoryCode',
  hsn: 'hsnCode',
  hsncode: 'hsnCode',
  hsn_code: 'hsnCode',
  gst: 'gstRate',
  gstrate: 'gstRate',
  gst_rate: 'gstRate',
  purchasecost: 'purchaseCost',
  purchase_cost: 'purchaseCost',
  cost: 'purchaseCost',
  sellingprice: 'sellingPrice',
  selling_price: 'sellingPrice',
  price: 'sellingPrice',
  mrp: 'mrp',
  unit: 'inventoryUnit',
  inventoryunit: 'inventoryUnit',
  inventory_unit: 'inventoryUnit',
};

@Injectable()
export class ProductImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productsService: ProductsService,
    private readonly sequenceService: CatalogSequenceService,
    private readonly auditService: AuditService,
  ) {}

  async previewImport(
    context: FullTenantContext,
    dto: PreviewProductImportDto,
  ) {
    const matrix = parseCsvMatrix(dto.csvContent);
    if (matrix.length < 2) {
      throw new BadRequestException(
        'CSV must include a header row and at least one product data row',
      );
    }

    const headers = matrix[0];
    const dataRows = matrix.slice(1, 1001);
    const seenSkus = new Set<string>();
    const existingSkus = new Set(
      (
        await this.prisma.productVariant.findMany({
          where: { organizationId: context.organizationId },
          select: { sku: true },
        })
      ).map((v) => v.sku.toUpperCase()),
    );

    const previewRows: ParsedProductPreviewRow[] = [];

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const values = dataRows[idx];
      const rowNumber = idx + 2;
      const raw: Record<string, string> = {};
      const mappedRaw: Record<string, string> = {};

      headers.forEach((header, colIdx) => {
        const val = values[colIdx] ?? '';
        raw[header] = val;
        const target =
          dto.columnMapping?.[header] ||
          HEADER_ALIASES[header.trim().toLowerCase()];
        if (target && val) {
          mappedRaw[target] = val;
        }
      });

      const errors: string[] = [];
      const name = mappedRaw.name?.trim() || '';
      if (name.length < 2) {
        errors.push('Product name must be at least 2 characters');
      }

      const rawType = (mappedRaw.productType || 'SPECTACLE_FRAME')
        .trim()
        .toUpperCase();
      if (!(PRODUCT_TYPES as readonly string[]).includes(rawType)) {
        errors.push(`Unsupported productType "${mappedRaw.productType}"`);
      }

      const rawUnit = (mappedRaw.inventoryUnit || 'PIECE').trim().toUpperCase();
      if (!(INVENTORY_UNITS as readonly string[]).includes(rawUnit)) {
        errors.push(`Unsupported inventoryUnit "${mappedRaw.inventoryUnit}"`);
      }

      const purchaseCost = mappedRaw.purchaseCost?.trim() || '0';
      const sellingPrice = mappedRaw.sellingPrice?.trim() || '0';
      for (const [k, v] of [
        ['purchaseCost', purchaseCost],
        ['sellingPrice', sellingPrice],
        ...(mappedRaw.mrp ? [['mrp', mappedRaw.mrp.trim()]] : []),
        ...(mappedRaw.gstRate ? [['gstRate', mappedRaw.gstRate.trim()]] : []),
      ] as Array<[string, string]>) {
        if (!/^\d+(\.\d{1,2})?$/.test(v)) {
          errors.push(`${k} must be a non-negative decimal`);
        }
      }

      if (errors.length > 0) {
        previewRows.push({
          rowNumber,
          raw,
          mapped: null,
          status: 'ERROR',
          errors,
        });
        continue;
      }

      const sku = mappedRaw.sku?.trim().toUpperCase();
      let duplicateReason: string | undefined;
      if (sku) {
        if (seenSkus.has(sku)) {
          duplicateReason = `Duplicate SKU "${sku}" in CSV`;
        } else if (existingSkus.has(sku)) {
          duplicateReason = `SKU "${sku}" already exists in catalogue`;
        } else {
          seenSkus.add(sku);
        }
      }

      previewRows.push({
        rowNumber,
        raw,
        mapped: {
          name,
          productType: rawType as ProductType,
          sku,
          barcode: mappedRaw.barcode?.trim() || undefined,
          variantName: mappedRaw.variantName?.trim() || 'Standard',
          brandName: mappedRaw.brandName?.trim() || undefined,
          categoryCode:
            mappedRaw.categoryCode?.trim().toUpperCase() || undefined,
          hsnCode: mappedRaw.hsnCode?.trim() || undefined,
          gstRate: mappedRaw.gstRate?.trim() || undefined,
          purchaseCost,
          sellingPrice,
          mrp: mappedRaw.mrp?.trim() || undefined,
          inventoryUnit: rawUnit as (typeof INVENTORY_UNITS)[number],
        },
        status: duplicateReason ? 'DUPLICATE' : 'VALID',
        errors: [],
        duplicateReason,
      });
    }

    const validRows = previewRows.filter((r) => r.status === 'VALID').length;
    const duplicateRows = previewRows.filter(
      (r) => r.status === 'DUPLICATE',
    ).length;
    const errorRows = previewRows.filter((r) => r.status === 'ERROR').length;

    const job = await this.prisma.productImportJob.create({
      data: {
        organizationId: context.organizationId,
        createdById: context.userId,
        fileName: dto.fileName?.trim() || 'products-import.csv',
        status: 'PREVIEW',
        totalRows: previewRows.length,
        validRows,
        duplicateRows,
        errorRows,
        columnMapping: dto.columnMapping ?? {},
        summary: {
          headers,
          validRows,
          duplicateRows,
          errorRows,
        },
        errorReport: previewRows
          .filter((r) => r.status !== 'VALID')
          .map((r) => ({
            rowNumber: r.rowNumber,
            status: r.status,
            errors: r.errors,
            duplicateReason: r.duplicateReason ?? null,
          })),
        previewRows: previewRows as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      jobId: job.id,
      fileName: job.fileName,
      status: job.status,
      totalRows: job.totalRows,
      validRows: job.validRows,
      duplicateRows: job.duplicateRows,
      errorRows: job.errorRows,
      previewRows: previewRows.slice(0, 100),
    };
  }

  async confirmImport(
    context: FullTenantContext,
    jobId: string,
    dto: ExecuteProductImportDto,
  ) {
    const job = await this.prisma.productImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Product import job not found');
    }
    if (job.status !== 'PREVIEW') {
      throw new BadRequestException(
        `Product import job is already ${job.status}`,
      );
    }

    await this.prisma.productImportJob.update({
      where: { id: job.id },
      data: { status: 'PROCESSING' },
    });

    const skipDuplicates = dto.skipDuplicates ?? true;
    const parsedRows =
      (job.previewRows as unknown as ParsedProductPreviewRow[]) || [];
    let importedRows = 0;
    let skippedRows = 0;
    const runtimeErrors: Array<{ rowNumber: number; message: string }> = [];

    for (const row of parsedRows) {
      if (row.status === 'ERROR' || !row.mapped) {
        skippedRows += 1;
        continue;
      }
      if (row.status === 'DUPLICATE' && skipDuplicates) {
        skippedRows += 1;
        continue;
      }

      try {
        const m = row.mapped;
        await this.prisma.$transaction(async (tx) => {
          const productCode = await this.sequenceService.allocateNext(
            context.organizationId,
            'PRODUCT',
            'PRD',
            tx,
          );
          const sku =
            m.sku ||
            (await this.sequenceService.allocateNext(
              context.organizationId,
              'SKU',
              'SKU',
              tx,
            ));

          let categoryId: string | null = null;
          if (m.categoryCode) {
            const cat = await tx.productCategory.findUnique({
              where: {
                organizationId_code: {
                  organizationId: context.organizationId,
                  code: m.categoryCode,
                },
              },
              select: { id: true },
            });
            categoryId = cat?.id ?? null;
          }

          let brandId: string | null = null;
          if (m.brandName) {
            const brand = await tx.brand.findFirst({
              where: {
                organizationId: context.organizationId,
                name: { equals: m.brandName, mode: 'insensitive' },
              },
              select: { id: true },
            });
            brandId = brand?.id ?? null;
          }

          await tx.product.create({
            data: {
              organizationId: context.organizationId,
              productCode,
              name: m.name,
              productType: m.productType,
              categoryId,
              brandId,
              inventoryUnit: m.inventoryUnit,
              hsnCode: m.hsnCode ?? null,
              gstRate: m.gstRate ? new Prisma.Decimal(m.gstRate) : null,
              taxCategory: TAX_CATEGORIES[0],
              createdById: context.userId,
              updatedById: context.userId,
              variants: {
                create: {
                  organizationId: context.organizationId,
                  sku,
                  barcode: m.barcode ?? null,
                  variantName: m.variantName,
                  attributes: {},
                  purchaseCost: new Prisma.Decimal(m.purchaseCost),
                  sellingPrice: new Prisma.Decimal(m.sellingPrice),
                  mrp: m.mrp ? new Prisma.Decimal(m.mrp) : null,
                },
              },
            },
          });
        });
        importedRows += 1;
      } catch (err) {
        runtimeErrors.push({
          rowNumber: row.rowNumber,
          message: err instanceof Error ? err.message : 'Failed to import row',
        });
        skippedRows += 1;
      }
    }

    const finalStatus =
      job.errorRows > 0 || runtimeErrors.length > 0
        ? 'COMPLETED_WITH_ERRORS'
        : 'COMPLETED';

    const updated = await this.prisma.productImportJob.update({
      where: { id: job.id },
      data: {
        status: finalStatus,
        importedRows,
        skippedRows,
        completedAt: new Date(),
        summary: {
          totalRows: job.totalRows,
          validRows: job.validRows,
          duplicateRows: job.duplicateRows,
          errorRows: job.errorRows,
          importedRows,
          skippedRows,
          runtimeErrors,
        },
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'PRODUCTS_IMPORT_COMPLETED',
      entityType: 'ProductImportJob',
      entityId: updated.id,
      metadata: { importedRows, skippedRows },
    });

    return {
      jobId: updated.id,
      fileName: updated.fileName,
      status: updated.status,
      totalRows: updated.totalRows,
      validRows: updated.validRows,
      duplicateRows: updated.duplicateRows,
      errorRows: updated.errorRows,
      importedRows: updated.importedRows,
      skippedRows: updated.skippedRows,
      summary: updated.summary,
      errorReport: updated.errorReport,
    };
  }

  async getImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.productImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Product import job not found');
    }
    return {
      jobId: job.id,
      fileName: job.fileName,
      status: job.status,
      totalRows: job.totalRows,
      validRows: job.validRows,
      duplicateRows: job.duplicateRows,
      errorRows: job.errorRows,
      importedRows: job.importedRows,
      skippedRows: job.skippedRows,
      summary: job.summary,
      errorReport: job.errorReport,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    };
  }

  async exportProductsCsv(
    context: FullTenantContext,
    query: SearchProductsQueryDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const where = this.productsService.buildWhereClause(
      context.organizationId,
      query,
    );

    const products = await this.prisma.product.findMany({
      where,
      take: 5000,
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { name: true, code: true } },
        brand: { select: { name: true } },
        variants: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const headers = [
      'Product Code',
      'Product Name',
      'Product Type',
      'Category',
      'Brand',
      'HSN Code',
      'GST Rate %',
      'Tax Category',
      'Inventory Unit',
      'Variant SKU',
      'Barcode',
      'Variant Name',
      'Purchase Cost',
      'Selling Price',
      'MRP',
      'Status',
    ];

    const lines = [headers.map((h) => sanitizeCsvCell(h)).join(',')];

    for (const p of products) {
      for (const v of p.variants) {
        lines.push(
          [
            p.productCode,
            p.name,
            p.productType,
            p.category?.name ?? '',
            p.brand?.name ?? '',
            p.hsnCode ?? '',
            p.gstRate ? p.gstRate.toString() : '',
            p.taxCategory,
            p.inventoryUnit,
            v.sku,
            v.barcode ?? '',
            v.variantName,
            v.purchaseCost.toString(),
            v.sellingPrice.toString(),
            v.mrp ? v.mrp.toString() : '',
            p.isActive && v.isActive ? 'ACTIVE' : 'INACTIVE',
          ]
            .map((cell) => sanitizeCsvCell(cell))
            .join(','),
        );
      }
    }

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'PRODUCTS_EXPORTED',
      entityType: 'ProductExport',
      metadata: {
        productCount: products.length,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      fileName: `optica-products-${dateStamp}.csv`,
      csvContent: lines.join('\r\n'),
    };
  }
}
