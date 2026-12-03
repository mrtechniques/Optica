import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validateProductSpecifications } from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from './catalog-sequence.service';
import {
  CreateProductDto,
  ProductVariantInputDto,
  SearchProductsQueryDto,
  SetBranchProductPriceDto,
  UpdateProductDto,
  UpdateProductVariantDto,
} from './dto/catalog.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: CatalogSequenceService,
    private readonly auditService: AuditService,
  ) {}

  private toDecimal(
    value: string | number | undefined | null,
    fieldName: string,
  ): Prisma.Decimal | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    try {
      const dec = new Prisma.Decimal(value);
      if (dec.isNegative()) {
        throw new BadRequestException(`${fieldName} cannot be negative`);
      }
      return dec;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(`${fieldName} must be a valid decimal`);
    }
  }

  private async validateOrgReferences(
    organizationId: string,
    refs: {
      categoryId?: string | null;
      subcategoryId?: string | null;
      brandId?: string | null;
      manufacturerId?: string | null;
    },
  ) {
    if (refs.categoryId) {
      const cat = await this.prisma.productCategory.findFirst({
        where: { id: refs.categoryId, organizationId },
      });
      if (!cat) {
        throw new NotFoundException(
          'Product category not found in organization',
        );
      }
    }
    if (refs.subcategoryId) {
      const sub = await this.prisma.productCategory.findFirst({
        where: { id: refs.subcategoryId, organizationId },
      });
      if (!sub) {
        throw new NotFoundException(
          'Product subcategory not found in organization',
        );
      }
    }
    if (refs.brandId) {
      const brand = await this.prisma.brand.findFirst({
        where: { id: refs.brandId, organizationId },
      });
      if (!brand) {
        throw new NotFoundException('Brand not found in organization');
      }
    }
    if (refs.manufacturerId) {
      const mfg = await this.prisma.manufacturer.findFirst({
        where: { id: refs.manufacturerId, organizationId },
      });
      if (!mfg) {
        throw new NotFoundException('Manufacturer not found in organization');
      }
    }
  }

  private validateSpecsOrThrow(
    productType: CreateProductDto['productType'],
    specs?: Record<string, unknown>,
  ): Record<string, unknown> {
    try {
      return validateProductSpecifications(productType, specs);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Invalid optical specifications',
      );
    }
  }

  private buildAttributeEntries(
    organizationId: string,
    specs: Record<string, unknown>,
  ) {
    return Object.entries(specs)
      .filter(([, val]) => val !== undefined && val !== null && val !== '')
      .map(([key, val]) => ({
        organizationId,
        attributeKey: key,
        attributeLabel: key
          .replace(/([A-Z])/g, ' $1')
          .replace(/^./, (s) => s.toUpperCase())
          .trim(),
        attributeValue: String(val),
      }));
  }

  buildWhereClause(
    organizationId: string,
    query: Pick<
      SearchProductsQueryDto,
      'q' | 'productType' | 'categoryId' | 'brandId' | 'status'
    >,
  ): Prisma.ProductWhereInput {
    const statusFilter = query.status ?? 'ACTIVE';
    const where: Prisma.ProductWhereInput = {
      organizationId,
      deletedAt: null,
      ...(statusFilter === 'ALL'
        ? {}
        : { isActive: statusFilter === 'ACTIVE' }),
      ...(query.productType ? { productType: query.productType } : {}),
      ...(query.categoryId
        ? {
            OR: [
              { categoryId: query.categoryId },
              { subcategoryId: query.categoryId },
            ],
          }
        : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
    };

    const rawQ = query.q?.trim();
    if (rawQ) {
      where.OR = [
        { name: { contains: rawQ, mode: 'insensitive' } },
        { productCode: { contains: rawQ, mode: 'insensitive' } },
        { modelName: { contains: rawQ, mode: 'insensitive' } },
        { modelNumber: { contains: rawQ, mode: 'insensitive' } },
        { hsnCode: { contains: rawQ, mode: 'insensitive' } },
        {
          brand: {
            name: { contains: rawQ, mode: 'insensitive' },
          },
        },
        {
          variants: {
            some: {
              organizationId,
              deletedAt: null,
              OR: [
                { sku: { contains: rawQ, mode: 'insensitive' } },
                { barcode: { contains: rawQ, mode: 'insensitive' } },
                { variantName: { contains: rawQ, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    return where;
  }

  async searchProducts(
    context: FullTenantContext,
    query: SearchProductsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'desc';
    const where = this.buildWhereClause(context.organizationId, query);

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ [sortBy]: sortOrder }, { createdAt: 'desc' }],
        include: {
          category: { select: { id: true, code: true, name: true } },
          subcategory: { select: { id: true, code: true, name: true } },
          brand: { select: { id: true, code: true, name: true } },
          manufacturer: { select: { id: true, code: true, name: true } },
          variants: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'asc' },
            include: {
              ...(context.activeBranchId
                ? {
                    branchPrices: {
                      where: {
                        branchId: context.activeBranchId,
                        isActive: true,
                      },
                      take: 1,
                    },
                    inventories: {
                      where: { branchId: context.activeBranchId },
                      take: 1,
                    },
                  }
                : {}),
            },
          },
        },
      }),
    ]);

    const items = rows.map((p) => ({
      ...p,
      variants: p.variants.map((v) => {
        const bp = 'branchPrices' in v ? v.branchPrices[0] : undefined;
        const inv = 'inventories' in v ? v.inventories[0] : undefined;
        return {
          ...v,
          effectiveSellingPrice: bp?.sellingPrice ?? v.sellingPrice,
          effectiveMrp: bp?.mrp ?? v.mrp,
          activeBranchStock: inv
            ? {
                quantityOnHand: inv.quantityOnHand,
                availableQuantity: inv.availableQuantity,
                reorderLevel: inv.reorderLevel,
              }
            : null,
        };
      }),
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

  async createProduct(
    context: FullTenantContext,
    dto: CreateProductDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    await this.validateOrgReferences(context.organizationId, {
      categoryId: dto.categoryId,
      subcategoryId: dto.subcategoryId,
      brandId: dto.brandId,
      manufacturerId: dto.manufacturerId,
    });

    const cleanedSpecs = this.validateSpecsOrThrow(
      dto.productType,
      dto.specifications,
    );

    const gstRateDec = this.toDecimal(dto.gstRate, 'gstRate');
    if (gstRateDec && gstRateDec.greaterThan(100)) {
      throw new BadRequestException('gstRate cannot exceed 100');
    }

    const variantInputs: ProductVariantInputDto[] =
      dto.variants && dto.variants.length > 0
        ? dto.variants
        : [{ variantName: 'Standard' }];

    const explicitSkus = variantInputs
      .map((v) => v.sku?.trim().toUpperCase())
      .filter((s): s is string => Boolean(s));

    if (new Set(explicitSkus).size !== explicitSkus.length) {
      throw new ConflictException('Duplicate SKUs inside product request');
    }

    if (explicitSkus.length > 0) {
      const collidingSkus = await this.prisma.productVariant.findMany({
        where: {
          organizationId: context.organizationId,
          sku: { in: explicitSkus },
        },
        select: { sku: true },
      });
      if (collidingSkus.length > 0) {
        throw new ConflictException(
          `SKU already exists: ${collidingSkus.map((s) => s.sku).join(', ')}`,
        );
      }
    }

    const explicitProductCode = dto.productCode?.trim().toUpperCase();
    if (explicitProductCode) {
      const codeExists = await this.prisma.product.findUnique({
        where: {
          organizationId_productCode: {
            organizationId: context.organizationId,
            productCode: explicitProductCode,
          },
        },
      });
      if (codeExists) {
        throw new ConflictException(
          `Product code "${explicitProductCode}" already exists`,
        );
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const productCode =
        explicitProductCode ||
        (await this.sequenceService.allocateNext(
          context.organizationId,
          'PRODUCT',
          'PRD',
          tx,
        ));

      const preparedVariants = [];
      for (const v of variantInputs) {
        const sku =
          v.sku?.trim().toUpperCase() ||
          (await this.sequenceService.allocateNext(
            context.organizationId,
            'SKU',
            'SKU',
            tx,
          ));

        preparedVariants.push({
          organizationId: context.organizationId,
          sku,
          barcode: v.barcode?.trim() || null,
          variantName: v.variantName.trim(),
          attributes: (v.attributes ?? {}) as Prisma.InputJsonValue,
          purchaseCost:
            this.toDecimal(v.purchaseCost, 'purchaseCost') ??
            new Prisma.Decimal('0.00'),
          sellingPrice:
            this.toDecimal(v.sellingPrice, 'sellingPrice') ??
            new Prisma.Decimal('0.00'),
          retailPrice: this.toDecimal(v.retailPrice, 'retailPrice'),
          wholesalePrice: this.toDecimal(v.wholesalePrice, 'wholesalePrice'),
          mrp: this.toDecimal(v.mrp, 'mrp'),
          isActive: true,
        });
      }

      const attrEntries = this.buildAttributeEntries(
        context.organizationId,
        cleanedSpecs,
      );

      return tx.product.create({
        data: {
          organizationId: context.organizationId,
          productCode,
          name: dto.name.trim(),
          productType: dto.productType,
          categoryId: dto.categoryId ?? null,
          subcategoryId: dto.subcategoryId ?? null,
          brandId: dto.brandId ?? null,
          manufacturerId: dto.manufacturerId ?? null,
          modelName: dto.modelName?.trim() || null,
          modelNumber: dto.modelNumber?.trim() || null,
          description: dto.description?.trim() || null,
          imageUrl: dto.imageUrl?.trim() || null,
          inventoryUnit: dto.inventoryUnit ?? 'PIECE',
          requiresBatchTracking:
            dto.requiresBatchTracking ??
            (dto.productType === 'CONTACT_LENS' ||
              dto.productType === 'OPTICAL_CARE'),
          requiresExpiryTracking:
            dto.requiresExpiryTracking ??
            (dto.productType === 'CONTACT_LENS' ||
              dto.productType === 'OPTICAL_CARE'),
          hsnCode: dto.hsnCode?.trim() || null,
          gstRate: gstRateDec,
          taxCategory: dto.taxCategory ?? 'TAXABLE_GST',
          isPriceTaxInclusive: dto.isPriceTaxInclusive ?? true,
          isDiscountEligible: dto.isDiscountEligible ?? true,
          countryOfOrigin: dto.countryOfOrigin?.trim() || null,
          warrantyMonths: dto.warrantyMonths ?? null,
          warrantyTerms: dto.warrantyTerms?.trim() || null,
          specifications: cleanedSpecs as Prisma.InputJsonValue,
          isActive: true,
          createdById: context.userId,
          updatedById: context.userId,
          ...(attrEntries.length > 0
            ? { attributeValues: { create: attrEntries } }
            : {}),
          variants: { create: preparedVariants },
        },
        include: {
          category: true,
          subcategory: true,
          brand: true,
          manufacturer: true,
          attributeValues: true,
          variants: true,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: created.id,
      metadata: {
        productCode: created.productCode,
        productType: created.productType,
        variantCount: created.variants.length,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return created;
  }

  async getProductDetails(context: FullTenantContext, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        category: true,
        subcategory: true,
        brand: true,
        manufacturer: true,
        attributeValues: { orderBy: { attributeKey: 'asc' } },
        variants: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: {
            branchPrices: {
              where:
                context.isOwner || context.isSuperAdmin
                  ? {}
                  : { branchId: { in: context.authorizedBranchIds } },
              include: {
                branch: { select: { id: true, code: true, name: true } },
              },
            },
            inventories: {
              where:
                context.isOwner || context.isSuperAdmin
                  ? {}
                  : { branchId: { in: context.authorizedBranchIds } },
              include: {
                branch: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return {
      ...product,
      variants: product.variants.map((v) => {
        const bp = context.activeBranchId
          ? v.branchPrices.find(
              (p) => p.branchId === context.activeBranchId && p.isActive,
            )
          : undefined;
        return {
          ...v,
          effectiveSellingPrice: bp?.sellingPrice ?? v.sellingPrice,
          effectiveMrp: bp?.mrp ?? v.mrp,
        };
      }),
    };
  }

  async updateProduct(
    context: FullTenantContext,
    productId: string,
    dto: UpdateProductDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const existing = await this.prisma.product.findFirst({
      where: {
        id: productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    await this.validateOrgReferences(context.organizationId, {
      categoryId: dto.categoryId,
      subcategoryId: dto.subcategoryId,
      brandId: dto.brandId,
      manufacturerId: dto.manufacturerId,
    });

    const cleanedSpecs =
      dto.specifications !== undefined
        ? this.validateSpecsOrThrow(existing.productType, dto.specifications)
        : undefined;

    const gstRateDec =
      dto.gstRate !== undefined
        ? this.toDecimal(dto.gstRate, 'gstRate')
        : undefined;
    if (gstRateDec && gstRateDec.greaterThan(100)) {
      throw new BadRequestException('gstRate cannot exceed 100');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (cleanedSpecs !== undefined) {
        await tx.productAttributeValue.deleteMany({
          where: { productId },
        });
        const entries = this.buildAttributeEntries(
          context.organizationId,
          cleanedSpecs,
        );
        if (entries.length > 0) {
          await tx.productAttributeValue.createMany({
            data: entries.map((e) => ({ ...e, productId })),
          });
        }
      }

      return tx.product.update({
        where: { id: productId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.categoryId !== undefined
            ? { categoryId: dto.categoryId }
            : {}),
          ...(dto.subcategoryId !== undefined
            ? { subcategoryId: dto.subcategoryId }
            : {}),
          ...(dto.brandId !== undefined ? { brandId: dto.brandId } : {}),
          ...(dto.manufacturerId !== undefined
            ? { manufacturerId: dto.manufacturerId }
            : {}),
          ...(dto.modelName !== undefined
            ? { modelName: dto.modelName?.trim() || null }
            : {}),
          ...(dto.modelNumber !== undefined
            ? { modelNumber: dto.modelNumber?.trim() || null }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.imageUrl !== undefined
            ? { imageUrl: dto.imageUrl?.trim() || null }
            : {}),
          ...(dto.inventoryUnit !== undefined
            ? { inventoryUnit: dto.inventoryUnit }
            : {}),
          ...(dto.requiresBatchTracking !== undefined
            ? { requiresBatchTracking: dto.requiresBatchTracking }
            : {}),
          ...(dto.requiresExpiryTracking !== undefined
            ? { requiresExpiryTracking: dto.requiresExpiryTracking }
            : {}),
          ...(dto.hsnCode !== undefined
            ? { hsnCode: dto.hsnCode?.trim() || null }
            : {}),
          ...(gstRateDec !== undefined ? { gstRate: gstRateDec } : {}),
          ...(dto.taxCategory !== undefined
            ? { taxCategory: dto.taxCategory }
            : {}),
          ...(dto.isPriceTaxInclusive !== undefined
            ? { isPriceTaxInclusive: dto.isPriceTaxInclusive }
            : {}),
          ...(dto.isDiscountEligible !== undefined
            ? { isDiscountEligible: dto.isDiscountEligible }
            : {}),
          ...(dto.countryOfOrigin !== undefined
            ? { countryOfOrigin: dto.countryOfOrigin?.trim() || null }
            : {}),
          ...(dto.warrantyMonths !== undefined
            ? { warrantyMonths: dto.warrantyMonths }
            : {}),
          ...(dto.warrantyTerms !== undefined
            ? { warrantyTerms: dto.warrantyTerms?.trim() || null }
            : {}),
          ...(cleanedSpecs !== undefined
            ? { specifications: cleanedSpecs as Prisma.InputJsonValue }
            : {}),
          updatedById: context.userId,
        },
        include: {
          category: true,
          subcategory: true,
          brand: true,
          manufacturer: true,
          attributeValues: true,
          variants: true,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: productId,
      metadata: { updatedFields: Object.keys(dto) },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }

  async updateProductStatus(
    context: FullTenantContext,
    productId: string,
    isActive: boolean,
  ) {
    const existing = await this.prisma.product.findFirst({
      where: {
        id: productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: { isActive, updatedById: context.userId },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: isActive ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
      entityType: 'Product',
      entityId: productId,
      metadata: { productCode: existing.productCode, isActive },
    });

    return updated;
  }

  async listProductVariants(context: FullTenantContext, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.prisma.productVariant.findMany({
      where: {
        productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addProductVariant(
    context: FullTenantContext,
    productId: string,
    dto: ProductVariantInputDto,
  ) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true, productCode: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const explicitSku = dto.sku?.trim().toUpperCase();
    if (explicitSku) {
      const dup = await this.prisma.productVariant.findUnique({
        where: {
          organizationId_sku: {
            organizationId: context.organizationId,
            sku: explicitSku,
          },
        },
      });
      if (dup) {
        throw new ConflictException(`SKU "${explicitSku}" already exists`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const sku =
        explicitSku ||
        (await this.sequenceService.allocateNext(
          context.organizationId,
          'SKU',
          'SKU',
          tx,
        ));

      return tx.productVariant.create({
        data: {
          organizationId: context.organizationId,
          productId,
          sku,
          barcode: dto.barcode?.trim() || null,
          variantName: dto.variantName.trim(),
          attributes: (dto.attributes ?? {}) as Prisma.InputJsonValue,
          purchaseCost:
            this.toDecimal(dto.purchaseCost, 'purchaseCost') ??
            new Prisma.Decimal('0.00'),
          sellingPrice:
            this.toDecimal(dto.sellingPrice, 'sellingPrice') ??
            new Prisma.Decimal('0.00'),
          retailPrice: this.toDecimal(dto.retailPrice, 'retailPrice'),
          wholesalePrice: this.toDecimal(dto.wholesalePrice, 'wholesalePrice'),
          mrp: this.toDecimal(dto.mrp, 'mrp'),
          isActive: true,
        },
      });
    });
  }

  async updateProductVariant(
    context: FullTenantContext,
    productId: string,
    variantId: string,
    dto: UpdateProductVariantDto,
  ) {
    const existing = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException('Product variant not found');
    }

    return this.prisma.productVariant.update({
      where: { id: variantId },
      data: {
        ...(dto.barcode !== undefined
          ? { barcode: dto.barcode?.trim() || null }
          : {}),
        ...(dto.variantName !== undefined
          ? { variantName: dto.variantName.trim() }
          : {}),
        ...(dto.attributes !== undefined
          ? { attributes: dto.attributes as Prisma.InputJsonValue }
          : {}),
        ...(dto.purchaseCost !== undefined
          ? {
              purchaseCost:
                this.toDecimal(dto.purchaseCost, 'purchaseCost') ??
                existing.purchaseCost,
            }
          : {}),
        ...(dto.sellingPrice !== undefined
          ? {
              sellingPrice:
                this.toDecimal(dto.sellingPrice, 'sellingPrice') ??
                existing.sellingPrice,
            }
          : {}),
        ...(dto.retailPrice !== undefined
          ? { retailPrice: this.toDecimal(dto.retailPrice, 'retailPrice') }
          : {}),
        ...(dto.wholesalePrice !== undefined
          ? {
              wholesalePrice: this.toDecimal(
                dto.wholesalePrice,
                'wholesalePrice',
              ),
            }
          : {}),
        ...(dto.mrp !== undefined
          ? { mrp: this.toDecimal(dto.mrp, 'mrp') }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async getVariantById(context: FullTenantContext, variantId: string) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        product: {
          include: {
            category: true,
            brand: true,
          },
        },
        branchPrices: {
          where:
            context.isOwner || context.isSuperAdmin
              ? {}
              : { branchId: { in: context.authorizedBranchIds } },
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
        inventories: {
          where:
            context.isOwner || context.isSuperAdmin
              ? {}
              : { branchId: { in: context.authorizedBranchIds } },
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
    });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }
    return variant;
  }

  async setBranchPriceOverride(
    context: FullTenantContext,
    variantId: string,
    dto: SetBranchProductPriceDto,
  ) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    const branchId = dto.branchId ?? context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Target branchId or X-Branch-Id required');
    }

    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException(
        'Cannot set pricing overrides for an unauthorized branch',
      );
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found in organization');
    }

    const sellingPrice = this.toDecimal(dto.sellingPrice, 'sellingPrice')!;
    const mrp = this.toDecimal(dto.mrp, 'mrp');

    const saved = await this.prisma.branchProductPrice.upsert({
      where: { branchId_variantId: { branchId, variantId } },
      create: {
        organizationId: context.organizationId,
        branchId,
        variantId,
        sellingPrice,
        mrp,
        effectiveFrom: new Date(),
        isActive: dto.isActive ?? true,
        updatedById: context.userId,
      },
      update: {
        sellingPrice,
        mrp,
        isActive: dto.isActive ?? true,
        updatedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'BRANCH_PRODUCT_PRICE_UPDATED',
      entityType: 'BranchProductPrice',
      entityId: saved.id,
      metadata: {
        variantId,
        sku: variant.sku,
        sellingPrice: sellingPrice.toFixed(2),
      },
    });

    return saved;
  }
}
