import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataImportDuplicatePolicy,
  DataImportEntityType,
  Prisma,
} from '@prisma/client';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FullTenantContext } from '../../../common/decorators/security.decorators';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { ProductsService } from '../../catalog/products.service';
import { CustomersService } from '../../customers/customers.service';
import { DocumentStorageService } from '../../documents/storage/storage.service';
import { InventoryService } from '../../inventory/inventory.service';
import {
  cellToString,
  IMPORT_BATCH_SIZE,
  IMPORT_TEMPLATES,
} from '../data-management.types';
import type {
  ConfirmImportJobDto,
  CreateImportJobDto,
  ListJobsQueryDto,
  SaveMappingProfileDto,
  UpdateColumnMappingDto,
} from '../dto/data-management.dto';
import {
  generateJsonBuffer,
  generateXlsxBuffer,
} from '../formatters/export-formatter.util';
import {
  parseImportBuffer,
  suggestColumnMapping,
} from '../parsers/import-parser.util';

@Injectable()
export class DataImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: DocumentStorageService,
    private readonly auditService: AuditService,
    private readonly customersService: CustomersService,
    private readonly productsService: ProductsService,
    private readonly inventoryService: InventoryService,
  ) {}

  private assertEntityPermission(
    context: FullTenantContext,
    entityType: DataImportEntityType,
  ): void {
    if (context.isOwner || context.isSuperAdmin) return;
    const needed: Record<DataImportEntityType, string[]> = {
      CUSTOMERS: [OPTICA_PERMISSIONS.CUSTOMERS_CREATE],
      PRODUCTS: [OPTICA_PERMISSIONS.PRODUCTS_CREATE],
      INVENTORY_OPENING: [OPTICA_PERMISSIONS.INVENTORY_ADJUST],
      HISTORICAL_MIGRATION: [
        OPTICA_PERMISSIONS.DATA_MANAGEMENT_MIGRATION_EXECUTE,
      ],
    };
    const req = needed[entityType] ?? [];
    if (!req.some((p) => context.permissions.includes(p))) {
      throw new ForbiddenException(
        `Missing domain permission for ${entityType} import`,
      );
    }
  }

  private resolveBranchId(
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

  private sanitizeImportJob(job: {
    id: string;
    organizationId: string;
    branchId: string | null;
    requestedByUserId: string;
    confirmedByUserId: string | null;
    entityType: DataImportEntityType;
    format: string | null;
    status: string;
    duplicatePolicy: DataImportDuplicatePolicy;
    sourceFileName: string | null;
    sourceMimeType: string | null;
    sourceSizeBytes: bigint | null;
    sourceChecksumSha256: string | null;
    columnMapping: Prisma.JsonValue;
    validationSummary: Prisma.JsonValue;
    totalRows: number;
    validRows: number;
    warningRows: number;
    duplicateRows: number;
    rejectedRows: number;
    processedRows: number;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    failedCount: number;
    isHistoricalMigration: boolean;
    migrationScope: string | null;
    sourceSystemName: string | null;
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
      confirmedByUserId: job.confirmedByUserId,
      entityType: job.entityType,
      format: job.format,
      status: job.status,
      duplicatePolicy: job.duplicatePolicy,
      sourceFileName: job.sourceFileName,
      sourceMimeType: job.sourceMimeType,
      sourceSizeBytes: job.sourceSizeBytes
        ? job.sourceSizeBytes.toString()
        : null,
      sourceChecksumSha256: job.sourceChecksumSha256,
      columnMapping: job.columnMapping,
      validationSummary: job.validationSummary,
      totalRows: job.totalRows,
      validRows: job.validRows,
      warningRows: job.warningRows,
      duplicateRows: job.duplicateRows,
      rejectedRows: job.rejectedRows,
      processedRows: job.processedRows,
      createdCount: job.createdCount,
      updatedCount: job.updatedCount,
      skippedCount: job.skippedCount,
      failedCount: job.failedCount,
      isHistoricalMigration: job.isHistoricalMigration,
      migrationScope: job.migrationScope,
      sourceSystemName: job.sourceSystemName,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      expiresAt: job.expiresAt,
      failureReason: job.failureReason,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  getTemplateDefinition(
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
  ) {
    const tpl = IMPORT_TEMPLATES[entityType];
    if (!tpl) {
      throw new NotFoundException(`Unsupported template type: ${entityType}`);
    }
    return tpl;
  }

  async generateTemplateFile(
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
    format: 'XLSX' | 'JSON',
  ) {
    const tpl = this.getTemplateDefinition(entityType);
    const exampleRow: Record<string, unknown> = {};
    for (const f of tpl.fields) {
      exampleRow[f.key] = f.example;
    }

    if (format === 'JSON') {
      const buffer = generateJsonBuffer(
        {
          template: tpl.entityType,
          instructions: tpl.instructions,
          fields: tpl.fields.map((f) => ({
            key: f.key,
            required: f.required,
            type: f.type,
            allowedValues: f.allowedValues ?? null,
          })),
        },
        [exampleRow],
      );
      return {
        buffer,
        fileName: `optica-${entityType.toLowerCase()}-template.json`,
        mimeType: 'application/json',
      };
    }

    const columns = tpl.fields.map((f) => ({
      key: f.key,
      label: f.key,
    }));
    const buffer = await generateXlsxBuffer(entityType, columns, [exampleRow]);
    return {
      buffer,
      fileName: `optica-${entityType.toLowerCase()}-template.xlsx`,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async createImportJob(context: FullTenantContext, dto: CreateImportJobDto) {
    this.assertEntityPermission(context, dto.entityType);
    const branchId = this.resolveBranchId(context, dto.branchId);

    if (dto.idempotencyKey) {
      const existing = await this.prisma.dataImportJob.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: context.organizationId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });
      if (existing) {
        return this.sanitizeImportJob(existing);
      }
    }

    const job = await this.prisma.dataImportJob.create({
      data: {
        id: randomUUID(),
        organizationId: context.organizationId,
        branchId,
        requestedByUserId: context.userId,
        entityType: dto.entityType,
        status: 'PENDING',
        duplicatePolicy: dto.duplicatePolicy ?? 'SKIP',
        idempotencyKey: dto.idempotencyKey ?? null,
        isHistoricalMigration: dto.isHistoricalMigration ?? false,
        migrationScope: dto.migrationScope ?? null,
        sourceSystemName: dto.sourceSystemName ?? null,
      },
    });
    return this.sanitizeImportJob(job);
  }

  async uploadSourceFile(
    context: FullTenantContext,
    jobId: string,
    buffer: Buffer,
    fileName: string,
    mimeType: string,
  ) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    if (job.status !== 'PENDING' && job.status !== 'UPLOADED') {
      throw new ConflictException(
        `Cannot upload source file when job is in status ${job.status}`,
      );
    }

    const parsed = await parseImportBuffer(buffer, fileName);
    const checksumSha256 = createHash('sha256').update(buffer).digest('hex');
    const ext = parsed.format === 'XLSX' ? 'xlsx' : 'json';
    const storageKey = `${context.organizationId}/data-management/imports/${job.id}.${ext}`;

    await this.storageService.putObject({
      key: storageKey,
      body: Readable.from([buffer]),
      contentType: mimeType,
      contentLength: buffer.length,
    });

    const templateKey =
      job.entityType === 'HISTORICAL_MIGRATION' ? 'CUSTOMERS' : job.entityType;
    const tpl = IMPORT_TEMPLATES[templateKey];
    const autoMapping = suggestColumnMapping(parsed.headers, tpl.fields);

    const updated = await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: {
        format: parsed.format,
        status: 'UPLOADED',
        sourceFileName: fileName.slice(0, 255),
        sourceMimeType: mimeType.slice(0, 160),
        sourceSizeBytes: BigInt(buffer.length),
        sourceChecksumSha256: checksumSha256,
        sourceStorageKey: storageKey,
        columnMapping: autoMapping,
        totalRows: parsed.rows.length,
      },
    });

    return {
      job: this.sanitizeImportJob(updated),
      detectedHeaders: parsed.headers,
      suggestedMapping: autoMapping,
      totalRows: parsed.rows.length,
    };
  }

  async updateColumnMapping(
    context: FullTenantContext,
    jobId: string,
    dto: UpdateColumnMappingDto,
  ) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    if (job.status !== 'UPLOADED' && job.status !== 'VALIDATED') {
      throw new ConflictException(
        `Cannot update column mapping in status ${job.status}`,
      );
    }

    const updated = await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: {
        columnMapping: dto.columnMapping,
        status: 'UPLOADED',
      },
    });
    return this.sanitizeImportJob(updated);
  }

  async saveMappingProfile(
    context: FullTenantContext,
    dto: SaveMappingProfileDto,
  ) {
    return this.prisma.dataImportMappingProfile.upsert({
      where: {
        organizationId_entityType_name: {
          organizationId: context.organizationId,
          entityType: dto.entityType,
          name: dto.name.trim(),
        },
      },
      create: {
        id: randomUUID(),
        organizationId: context.organizationId,
        entityType: dto.entityType,
        name: dto.name.trim(),
        columnMapping: dto.columnMapping,
        createdById: context.userId,
      },
      update: {
        columnMapping: dto.columnMapping,
      },
    });
  }

  async listMappingProfiles(
    context: FullTenantContext,
    entityType?: DataImportEntityType,
  ) {
    return this.prisma.dataImportMappingProfile.findMany({
      where: {
        organizationId: context.organizationId,
        ...(entityType ? { entityType } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  private async streamToBuffer(stream: Readable): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    return Buffer.concat(chunks);
  }

  async validateImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    if (!job.sourceStorageKey || !job.sourceFileName) {
      throw new BadRequestException('No source file uploaded for this job');
    }
    if (job.status === 'PROCESSING' || job.status === 'COMPLETED') {
      throw new ConflictException(
        `Cannot validate job in status ${job.status}`,
      );
    }

    await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: { status: 'VALIDATING' },
    });

    const obj = await this.storageService.getObject(job.sourceStorageKey);
    const buf = await this.streamToBuffer(obj.stream);
    const parsed = await parseImportBuffer(buf, job.sourceFileName);
    const mapping = (job.columnMapping as Record<string, string> | null) ?? {};

    // Clear previous validation rows/errors
    await this.prisma.$transaction([
      this.prisma.dataImportError.deleteMany({ where: { jobId: job.id } }),
      this.prisma.dataImportRow.deleteMany({ where: { jobId: job.id } }),
    ]);

    const mappedRows: Array<{
      rowNumber: number;
      data: Record<string, unknown>;
    }> = parsed.rows.map((raw, idx) => {
      const data: Record<string, unknown> = {};
      for (const [srcKey, val] of Object.entries(raw)) {
        const targetKey = mapping[srcKey] ?? srcKey;
        if (targetKey) {
          data[targetKey] = val;
        }
      }
      return { rowNumber: idx + 1, data };
    });

    // Preload lookup sets for duplicate & reference checks
    const errors: Prisma.DataImportErrorCreateManyInput[] = [];
    const importRows: Prisma.DataImportRowCreateManyInput[] = [];

    let validRows = 0;
    let warningRows = 0;
    let duplicateRows = 0;
    let rejectedRows = 0;

    if (job.entityType === 'CUSTOMERS') {
      const existingCustomers = await this.prisma.customer.findMany({
        where: { organizationId: context.organizationId },
        select: {
          id: true,
          customerNumber: true,
          normalizedPhone: true,
          normalizedEmail: true,
        },
      });
      const codeMap = new Map(
        existingCustomers.map((c) => [c.customerNumber.toLowerCase(), c.id]),
      );
      const phoneMap = new Map(
        existingCustomers
          .filter((c) => c.normalizedPhone)
          .map((c) => [c.normalizedPhone!, c.id]),
      );
      const emailMap = new Map(
        existingCustomers
          .filter((c) => c.normalizedEmail)
          .map((c) => [c.normalizedEmail!.toLowerCase(), c.id]),
      );
      const seenPhones = new Set<string>();
      const seenCodes = new Set<string>();

      for (const item of mappedRows) {
        const d = item.data;
        const name = cellToString(d.name).trim();
        const phone = cellToString(d.phone).replace(/\D/g, '');
        const email = cellToString(d.email).trim().toLowerCase();
        const code = cellToString(d.customer_code).trim();
        const rowErrors: string[] = [];

        if (!name) rowErrors.push('name is required');
        if (!phone || phone.length < 7 || phone.length > 15) {
          rowErrors.push('valid phone (7-15 digits) is required');
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          rowErrors.push('invalid email format');
        }
        if (phone && seenPhones.has(phone)) {
          rowErrors.push(`duplicate phone within file (${phone})`);
        }
        if (code && seenCodes.has(code.toLowerCase())) {
          rowErrors.push(`duplicate customer_code within file (${code})`);
        }

        if (phone) seenPhones.add(phone);
        if (code) seenCodes.add(code.toLowerCase());

        const existingId =
          (code ? codeMap.get(code.toLowerCase()) : undefined) ??
          (phone ? phoneMap.get(phone) : undefined) ??
          (email ? emailMap.get(email) : undefined) ??
          null;

        if (rowErrors.length > 0) {
          rejectedRows++;
          for (const msg of rowErrors) {
            errors.push({
              id: randomUUID(),
              jobId: job.id,
              organizationId: context.organizationId,
              rowNumber: item.rowNumber,
              severity: 'ERROR',
              code: 'VALIDATION_ERROR',
              message: msg.slice(0, 500),
            });
          }
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'REJECT',
            status: 'REJECTED',
            naturalKey: code || phone || null,
            normalizedData: d as Prisma.InputJsonValue,
            errorMessage: rowErrors.join('; ').slice(0, 500),
          });
          continue;
        }

        if (existingId) {
          duplicateRows++;
          errors.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            severity: 'WARNING',
            code: 'DUPLICATE_DETECTED',
            message: 'Matches existing customer record in organization',
          });
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'UPDATE',
            status: 'VALID',
            naturalKey: code || phone || null,
            normalizedData: { ...d, phone },
            targetEntityId: existingId,
          });
        } else {
          validRows++;
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'CREATE',
            status: 'VALID',
            naturalKey: code || phone || null,
            normalizedData: { ...d, phone },
          });
        }
      }
    } else if (job.entityType === 'PRODUCTS') {
      const existingVariants = await this.prisma.productVariant.findMany({
        where: { organizationId: context.organizationId },
        select: { id: true, productId: true, sku: true, barcode: true },
      });
      const skuMap = new Map(
        existingVariants.map((v) => [v.sku.toLowerCase(), v.productId]),
      );
      const barcodeMap = new Map(
        existingVariants
          .filter((v) => v.barcode)
          .map((v) => [v.barcode!.toLowerCase(), v.productId]),
      );
      const seenSkus = new Set<string>();
      const typeAliases: Record<string, string> = {
        FRAME: 'SPECTACLE_FRAME',
        LENS: 'OPHTHALMIC_LENS',
        SOLUTION: 'OPTICAL_CARE',
      };
      const allowedTypes = new Set([
        'SPECTACLE_FRAME',
        'OPHTHALMIC_LENS',
        'CONTACT_LENS',
        'SUNGLASSES',
        'READING_GLASSES',
        'ACCESSORY',
        'OPTICAL_CARE',
        'OTHER',
      ]);

      for (const item of mappedRows) {
        const d = item.data;
        const sku = cellToString(d.sku).trim();
        const productName = cellToString(d.product_name).trim();
        const rawType = cellToString(d.product_type || 'OTHER')
          .trim()
          .toUpperCase();
        const productType = typeAliases[rawType] ?? rawType;
        const sellingPrice = Number(d.selling_price);
        const costPrice =
          d.cost_price !== undefined && d.cost_price !== ''
            ? Number(d.cost_price)
            : 0;
        const barcode = cellToString(d.barcode).trim();
        const rowErrors: string[] = [];

        if (!sku) rowErrors.push('sku is required');
        if (!productName || productName.length < 2) {
          rowErrors.push('product_name (min 2 chars) is required');
        }
        if (!allowedTypes.has(productType)) {
          rowErrors.push(`invalid product_type: ${productType}`);
        }
        if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
          rowErrors.push('selling_price must be > 0');
        }
        if (!Number.isFinite(costPrice) || costPrice < 0) {
          rowErrors.push('cost_price must be >= 0');
        }
        if (sku && seenSkus.has(sku.toLowerCase())) {
          rowErrors.push(`duplicate sku within file (${sku})`);
        }
        if (sku) seenSkus.add(sku.toLowerCase());

        const existingProductId =
          (sku ? skuMap.get(sku.toLowerCase()) : undefined) ??
          (barcode ? barcodeMap.get(barcode.toLowerCase()) : undefined) ??
          null;

        if (rowErrors.length > 0) {
          rejectedRows++;
          for (const msg of rowErrors) {
            errors.push({
              id: randomUUID(),
              jobId: job.id,
              organizationId: context.organizationId,
              rowNumber: item.rowNumber,
              severity: 'ERROR',
              code: 'VALIDATION_ERROR',
              message: msg.slice(0, 500),
            });
          }
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'REJECT',
            status: 'REJECTED',
            naturalKey: sku || null,
            normalizedData: d as Prisma.InputJsonValue,
            errorMessage: rowErrors.join('; ').slice(0, 500),
          });
          continue;
        }

        if (existingProductId) {
          duplicateRows++;
          errors.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            severity: 'WARNING',
            code: 'DUPLICATE_DETECTED',
            message: 'Matches existing SKU/barcode in organization',
          });
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'UPDATE',
            status: 'VALID',
            naturalKey: sku,
            normalizedData: {
              ...d,
              product_type: productType,
              selling_price: sellingPrice,
              cost_price: costPrice,
            },
            targetEntityId: existingProductId,
          });
        } else {
          validRows++;
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'CREATE',
            status: 'VALID',
            naturalKey: sku,
            normalizedData: {
              ...d,
              product_type: productType,
              selling_price: sellingPrice,
              cost_price: costPrice,
            },
          });
        }
      }
    } else if (job.entityType === 'INVENTORY_OPENING') {
      const [variants, branches] = await Promise.all([
        this.prisma.productVariant.findMany({
          where: { organizationId: context.organizationId },
          select: { id: true, sku: true },
        }),
        this.prisma.branch.findMany({
          where: { organizationId: context.organizationId },
          select: { id: true, code: true },
        }),
      ]);
      const variantBySku = new Map(
        variants.map((v) => [v.sku.toLowerCase(), v.id]),
      );
      const branchByCode = new Map(
        branches.map((b) => [b.code.toLowerCase(), b.id]),
      );

      for (const item of mappedRows) {
        const d = item.data;
        const sku = cellToString(d.sku).trim();
        const branchCode = cellToString(d.branch_code).trim();
        const qty = Number(d.opening_quantity);
        const unitCost =
          d.unit_cost !== undefined && d.unit_cost !== ''
            ? Number(d.unit_cost)
            : undefined;
        const rowErrors: string[] = [];

        const variantId = sku ? variantBySku.get(sku.toLowerCase()) : undefined;
        const resolvedBranchId = branchCode
          ? branchByCode.get(branchCode.toLowerCase())
          : (job.branchId ?? undefined);

        if (!variantId) rowErrors.push(`SKU not found: ${sku || '(empty)'}`);
        if (!resolvedBranchId) {
          rowErrors.push(`Branch code not found: ${branchCode || '(empty)'}`);
        } else if (
          !context.isOwner &&
          !context.isSuperAdmin &&
          context.authorizedBranches.length > 0 &&
          !context.authorizedBranches.some((b) => b.id === resolvedBranchId)
        ) {
          rowErrors.push(
            `Unauthorized branch code for opening stock: ${branchCode || resolvedBranchId}`,
          );
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          rowErrors.push('opening_quantity must be a positive integer');
        }
        if (
          unitCost !== undefined &&
          (!Number.isFinite(unitCost) || unitCost < 0)
        ) {
          rowErrors.push('unit_cost must be >= 0');
        }

        if (rowErrors.length > 0) {
          rejectedRows++;
          for (const msg of rowErrors) {
            errors.push({
              id: randomUUID(),
              jobId: job.id,
              organizationId: context.organizationId,
              rowNumber: item.rowNumber,
              severity: 'ERROR',
              code: 'VALIDATION_ERROR',
              message: msg.slice(0, 500),
            });
          }
          importRows.push({
            id: randomUUID(),
            jobId: job.id,
            organizationId: context.organizationId,
            rowNumber: item.rowNumber,
            action: 'REJECT',
            status: 'REJECTED',
            naturalKey: sku || null,
            normalizedData: d as Prisma.InputJsonValue,
            errorMessage: rowErrors.join('; ').slice(0, 500),
          });
          continue;
        }

        validRows++;
        importRows.push({
          id: randomUUID(),
          jobId: job.id,
          organizationId: context.organizationId,
          rowNumber: item.rowNumber,
          action: 'CREATE',
          status: 'VALID',
          naturalKey: `${sku}:${resolvedBranchId}`,
          normalizedData: {
            ...d,
            variantId,
            branchId: resolvedBranchId,
            opening_quantity: qty,
            unit_cost: unitCost,
          },
        });
      }
    }

    if (importRows.length > 0) {
      await this.prisma.dataImportRow.createMany({ data: importRows });
    }
    if (errors.length > 0) {
      await this.prisma.dataImportError.createMany({ data: errors });
    }

    warningRows = errors.filter((e) => e.severity === 'WARNING').length;
    const summary = {
      totalRows: mappedRows.length,
      validRows,
      warningRows,
      duplicateRows,
      rejectedRows,
    };

    const updated = await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: {
        status: 'VALIDATED',
        totalRows: mappedRows.length,
        validRows,
        warningRows,
        duplicateRows,
        rejectedRows,
        validationSummary: summary,
      },
    });

    return {
      job: this.sanitizeImportJob(updated),
      summary,
    };
  }

  async previewImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }

    const [rows, errors] = await Promise.all([
      this.prisma.dataImportRow.findMany({
        where: { jobId: job.id, organizationId: context.organizationId },
        orderBy: { rowNumber: 'asc' },
        take: 100,
      }),
      this.prisma.dataImportError.findMany({
        where: { jobId: job.id, organizationId: context.organizationId },
        orderBy: { rowNumber: 'asc' },
        take: 200,
      }),
    ]);

    return {
      job: this.sanitizeImportJob(job),
      rows,
      errors,
    };
  }

  async confirmAndExecuteImportJob(
    context: FullTenantContext,
    jobId: string,
    dto: ConfirmImportJobDto,
    ipAddress?: string,
  ) {
    if (!dto.confirm) {
      throw new BadRequestException(
        'Explicit confirmation (confirm=true) is required to execute an import',
      );
    }

    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    this.assertEntityPermission(context, job.entityType);

    if (
      job.status !== 'VALIDATED' &&
      job.status !== 'COMPLETED_WITH_ERRORS' &&
      job.status !== 'FAILED'
    ) {
      throw new ConflictException(
        `Import job must be VALIDATED before execution; current status is ${job.status}`,
      );
    }

    const duplicatePolicy = dto.duplicatePolicy ?? job.duplicatePolicy;
    const now = new Date();
    const claimed = await this.prisma.dataImportJob.updateMany({
      where: {
        id: job.id,
        organizationId: context.organizationId,
        status: { in: ['VALIDATED', 'COMPLETED_WITH_ERRORS', 'FAILED'] },
      },
      data: {
        status: 'PROCESSING',
        duplicatePolicy,
        confirmedByUserId: context.userId,
        startedAt: job.startedAt ?? now,
      },
    });
    if (claimed.count === 0) {
      throw new ConflictException(
        'Import job is already being processed or not in a validatable/retryable state',
      );
    }

    const pendingRows = await this.prisma.dataImportRow.findMany({
      where: {
        jobId: job.id,
        organizationId: context.organizationId,
        status: { in: ['VALID', 'FAILED'] },
      },
      orderBy: { rowNumber: 'asc' },
    });

    let createdCount = job.createdCount;
    let updatedCount = job.updatedCount;
    let skippedCount = job.skippedCount;
    let failedCount = 0;
    let processedRows = job.processedRows;

    // Preload/ensure default category map for PRODUCTS
    const categories =
      job.entityType === 'PRODUCTS'
        ? await this.prisma.productCategory.findMany({
            where: { organizationId: context.organizationId },
            select: { id: true, name: true, code: true },
          })
        : [];
    const catByName = new Map<string, string>();
    for (const c of categories) {
      catByName.set(c.name.toLowerCase(), c.id);
      if (c.code) catByName.set(c.code.toLowerCase(), c.id);
    }

    for (let i = 0; i < pendingRows.length; i += IMPORT_BATCH_SIZE) {
      const batch = pendingRows.slice(i, i + IMPORT_BATCH_SIZE);
      for (const row of batch) {
        const d = row.normalizedData as Record<string, unknown>;
        const wasFresh = row.status === 'VALID';
        try {
          if (row.action === 'UPDATE' && duplicatePolicy === 'SKIP') {
            await this.prisma.dataImportRow.update({
              where: { id: row.id },
              data: { status: 'SKIPPED' },
            });
            skippedCount++;
            if (wasFresh) processedRows++;
            continue;
          }

          if (job.entityType === 'CUSTOMERS') {
            const fullName = cellToString(d.name).trim();
            const parts = fullName.split(/\s+/);
            const firstName = parts[0] || fullName;
            const lastName = parts.slice(1).join(' ') || undefined;

            if (row.action === 'UPDATE' && row.targetEntityId) {
              await this.customersService.updateCustomer(
                context,
                row.targetEntityId,
                {
                  firstName,
                  lastName,
                  displayName: fullName,
                },
              );
              await this.prisma.dataImportRow.update({
                where: { id: row.id },
                data: { status: 'PROCESSED' },
              });
              updatedCount++;
            } else {
              const created = await this.customersService.createCustomer(
                context,
                {
                  firstName,
                  lastName,
                  displayName: fullName,
                  primaryPhone: cellToString(d.phone),
                  email: d.email ? cellToString(d.email) : undefined,
                  dateOfBirth: d.date_of_birth
                    ? cellToString(d.date_of_birth)
                    : undefined,
                },
              );
              await this.prisma.dataImportRow.update({
                where: { id: row.id },
                data: { status: 'PROCESSED', targetEntityId: created.id },
              });
              createdCount++;
            }
          } else if (job.entityType === 'PRODUCTS') {
            const sku = cellToString(d.sku).trim();
            const name = cellToString(d.product_name).trim();
            const catKey = cellToString(d.category).trim().toLowerCase();
            const categoryId = catByName.get(catKey);
            const specs: Record<string, unknown> = {};
            const pType = cellToString(d.product_type || 'OTHER');
            if (pType === 'SPECTACLE_FRAME' || pType === 'READING_GLASSES') {
              if (d.frame_colour)
                specs.frameColor = cellToString(d.frame_colour);
              if (d.frame_material)
                specs.frameMaterial = cellToString(d.frame_material);
            } else if (pType === 'OPHTHALMIC_LENS') {
              if (d.lens_index)
                specs.refractiveIndex = cellToString(d.lens_index);
            }

            if (row.action === 'UPDATE' && row.targetEntityId) {
              await this.productsService.updateProduct(
                context,
                row.targetEntityId,
                {
                  name,
                  description: d.description
                    ? cellToString(d.description)
                    : undefined,
                  modelName: d.model ? cellToString(d.model) : undefined,
                  gstRate:
                    d.tax_rate !== undefined && d.tax_rate !== ''
                      ? cellToString(d.tax_rate)
                      : undefined,
                  ...(Object.keys(specs).length > 0
                    ? { specifications: specs }
                    : {}),
                },
              );
              await this.prisma.dataImportRow.update({
                where: { id: row.id },
                data: { status: 'PROCESSED' },
              });
              updatedCount++;
            } else {
              const created = await this.productsService.createProduct(
                context,
                {
                  productCode: sku,
                  name,
                  productType: cellToString(d.product_type || 'OTHER') as never,
                  ...(categoryId ? { categoryId } : {}),
                  modelName: d.model ? cellToString(d.model) : undefined,
                  description: d.description
                    ? cellToString(d.description)
                    : undefined,
                  gstRate:
                    d.tax_rate !== undefined && d.tax_rate !== ''
                      ? cellToString(d.tax_rate)
                      : undefined,
                  ...(Object.keys(specs).length > 0
                    ? { specifications: specs }
                    : {}),
                  variants: [
                    {
                      sku,
                      barcode: d.barcode ? cellToString(d.barcode) : undefined,
                      variantName: name,
                      purchaseCost: cellToString(d.cost_price ?? 0),
                      sellingPrice: cellToString(d.selling_price ?? 0),
                    },
                  ],
                },
              );
              await this.prisma.dataImportRow.update({
                where: { id: row.id },
                data: { status: 'PROCESSED', targetEntityId: created.id },
              });
              createdCount++;
            }
          } else if (job.entityType === 'INVENTORY_OPENING') {
            await this.inventoryService.recordOpeningStock(context, {
              branchId: cellToString(d.branchId),
              variantId: cellToString(d.variantId),
              quantity: cellToString(d.opening_quantity),
              unitCost:
                d.unit_cost !== undefined
                  ? cellToString(d.unit_cost)
                  : undefined,
            });
            await this.prisma.dataImportRow.update({
              where: { id: row.id },
              data: { status: 'PROCESSED' },
            });
            createdCount++;
          }
          if (row.status === 'VALID') {
            processedRows++;
          }
        } catch (err) {
          if (row.status === 'VALID') {
            processedRows++;
          }
          const msg = err instanceof Error ? err.message : String(err);
          await this.prisma.dataImportRow.update({
            where: { id: row.id },
            data: { status: 'FAILED', errorMessage: msg.slice(0, 500) },
          });
          await this.prisma.dataImportError.create({
            data: {
              id: randomUUID(),
              jobId: job.id,
              organizationId: context.organizationId,
              rowNumber: row.rowNumber,
              severity: 'ERROR',
              code: 'EXECUTION_ERROR',
              message: msg.slice(0, 500),
            },
          });
        }
      }
    }

    failedCount = await this.prisma.dataImportRow.count({
      where: { jobId: job.id, status: 'FAILED' },
    });

    const finalStatus =
      failedCount > 0 || job.rejectedRows > 0
        ? 'COMPLETED_WITH_ERRORS'
        : 'COMPLETED';

    const completed = await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: {
        status: finalStatus,
        processedRows,
        createdCount,
        updatedCount,
        skippedCount,
        failedCount,
        completedAt: new Date(),
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: job.branchId,
      actorUserId: context.userId,
      action: 'data_management.import.executed',
      entityType: 'DataImportJob',
      entityId: job.id,
      metadata: {
        entityType: job.entityType,
        duplicatePolicy,
        createdCount,
        updatedCount,
        skippedCount,
        failedCount,
      },
      ipAddress,
    });

    return this.sanitizeImportJob(completed);
  }

  async cancelImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    if (job.status === 'PROCESSING' || job.status === 'COMPLETED') {
      throw new ConflictException(
        `Cannot cancel import job in status ${job.status}`,
      );
    }
    const updated = await this.prisma.dataImportJob.update({
      where: { id: job.id },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
    return this.sanitizeImportJob(updated);
  }

  async generateErrorReport(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    const errors = await this.prisma.dataImportError.findMany({
      where: { jobId: job.id, organizationId: context.organizationId },
      orderBy: { rowNumber: 'asc' },
    });
    const buffer = await generateXlsxBuffer(
      'Import_Errors',
      [
        { key: 'rowNumber', label: 'Row #' },
        { key: 'severity', label: 'Severity' },
        { key: 'code', label: 'Code' },
        { key: 'field', label: 'Field' },
        { key: 'message', label: 'Message' },
      ],
      errors.map((e) => ({
        rowNumber: e.rowNumber,
        severity: e.severity,
        code: e.code,
        field: e.field ?? '',
        message: e.message,
      })),
    );
    return {
      buffer,
      fileName: `import-errors-${job.id.slice(0, 8)}.xlsx`,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async listImportJobs(context: FullTenantContext, query: ListJobsQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Prisma.DataImportJobWhereInput = {
      organizationId: context.organizationId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.dataImportJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.dataImportJob.count({ where }),
    ]);
    return {
      items: items.map((j) => this.sanitizeImportJob(j)),
      total,
      page,
      limit,
    };
  }

  async getImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.dataImportJob.findFirst({
      where: { id: jobId, organizationId: context.organizationId },
    });
    if (!job) {
      throw new NotFoundException('Import job not found in organization');
    }
    return this.sanitizeImportJob(job);
  }

  async getOverview(context: FullTenantContext) {
    const orgId = context.organizationId;
    const [importGroups, exportGroups, recentImports, recentExports] =
      await Promise.all([
        this.prisma.dataImportJob.groupBy({
          by: ['status'],
          where: { organizationId: orgId },
          _count: { _all: true },
        }),
        this.prisma.dataExportJob.groupBy({
          by: ['status'],
          where: { organizationId: orgId },
          _count: { _all: true },
        }),
        this.prisma.dataImportJob.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        this.prisma.dataExportJob.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);

    const impMap: Record<string, number> = {};
    let totalImports = 0;
    for (const r of importGroups) {
      impMap[r.status] = r._count._all;
      totalImports += r._count._all;
    }

    const expMap: Record<string, number> = {};
    let totalExports = 0;
    for (const r of exportGroups) {
      expMap[r.status] = r._count._all;
      totalExports += r._count._all;
    }

    return {
      imports: {
        total: totalImports,
        completed:
          (impMap['COMPLETED'] ?? 0) + (impMap['COMPLETED_WITH_ERRORS'] ?? 0),
        failed: impMap['FAILED'] ?? 0,
        active:
          (impMap['PENDING'] ?? 0) +
          (impMap['UPLOADED'] ?? 0) +
          (impMap['VALIDATING'] ?? 0) +
          (impMap['VALIDATED'] ?? 0) +
          (impMap['PROCESSING'] ?? 0),
      },
      exports: {
        total: totalExports,
        completed: expMap['COMPLETED'] ?? 0,
        active: (expMap['PENDING'] ?? 0) + (expMap['PROCESSING'] ?? 0),
      },
      recentImports: recentImports.map((j) => this.sanitizeImportJob(j)),
      recentExports: recentExports.map((e) => ({
        id: e.id,
        category: e.category,
        format: e.format,
        status: e.status,
        rowCount: e.rowCount,
        createdAt: e.createdAt,
      })),
    };
  }
}
