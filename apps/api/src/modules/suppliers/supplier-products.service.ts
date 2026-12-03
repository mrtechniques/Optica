import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSupplierProductMappingDto,
  UpdateSupplierProductMappingDto,
} from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

@Injectable()
export class SupplierProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly suppliersService: SuppliersService,
  ) {}

  private toPositiveDecimal(
    value: string | undefined,
    fieldName: string,
    defaultVal?: Prisma.Decimal,
  ): Prisma.Decimal {
    if (value === undefined || value === '') {
      if (defaultVal) return defaultVal;
      throw new BadRequestException(`${fieldName} is required`);
    }
    const dec = new Prisma.Decimal(value);
    if (dec.lessThanOrEqualTo(0)) {
      throw new BadRequestException(`${fieldName} must be greater than zero`);
    }
    return dec;
  }

  private toOptionalPrice(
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

  async listSupplierProducts(context: FullTenantContext, supplierId: string) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    return this.prisma.supplierProductMapping.findMany({
      where: { organizationId: context.organizationId, supplierId },
      orderBy: [{ isPreferred: 'desc' }, { createdAt: 'desc' }],
      include: {
        product: {
          select: {
            id: true,
            productCode: true,
            name: true,
            productType: true,
            inventoryUnit: true,
            hsnCode: true,
            gstRate: true,
          },
        },
        productVariant: {
          select: {
            id: true,
            sku: true,
            barcode: true,
            variantName: true,
            purchaseCost: true,
            sellingPrice: true,
          },
        },
      },
    });
  }

  async mapSupplierProduct(
    context: FullTenantContext,
    supplierId: string,
    dto: CreateSupplierProductMappingDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const product = await this.prisma.product.findFirst({
      where: {
        id: dto.productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true, inventoryUnit: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found in organization');
    }

    if (dto.productVariantId) {
      const variant = await this.prisma.productVariant.findFirst({
        where: {
          id: dto.productVariantId,
          productId: dto.productId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!variant) {
        throw new NotFoundException(
          'Product variant not found for the selected product in organization',
        );
      }

      const existingVariantMap =
        await this.prisma.supplierProductMapping.findUnique({
          where: {
            supplierId_productVariantId: {
              supplierId,
              productVariantId: dto.productVariantId,
            },
          },
        });
      if (existingVariantMap) {
        throw new ConflictException(
          'This product variant is already mapped for this supplier',
        );
      }
    } else {
      const existingProductMap =
        await this.prisma.supplierProductMapping.findFirst({
          where: {
            supplierId,
            productId: dto.productId,
            productVariantId: null,
          },
        });
      if (existingProductMap) {
        throw new ConflictException(
          'A product-level mapping already exists for this supplier and product',
        );
      }
    }

    const supplierCode = dto.supplierProductCode.trim();
    const existingCode = await this.prisma.supplierProductMapping.findUnique({
      where: {
        supplierId_supplierProductCode: {
          supplierId,
          supplierProductCode: supplierCode,
        },
      },
    });
    if (existingCode) {
      throw new ConflictException(
        `Supplier product code "${supplierCode}" is already mapped for this supplier`,
      );
    }

    const purchaseUnit = dto.purchaseUnit ?? product.inventoryUnit;
    let conversionFactor: Prisma.Decimal;
    if (purchaseUnit !== product.inventoryUnit) {
      if (!dto.unitConversionFactor) {
        throw new BadRequestException(
          `unitConversionFactor is required when purchaseUnit (${purchaseUnit}) differs from inventoryUnit (${product.inventoryUnit})`,
        );
      }
      conversionFactor = this.toPositiveDecimal(
        dto.unitConversionFactor,
        'unitConversionFactor',
      );
    } else {
      conversionFactor = this.toPositiveDecimal(
        dto.unitConversionFactor,
        'unitConversionFactor',
        new Prisma.Decimal('1'),
      );
    }

    const moq = this.toPositiveDecimal(
      dto.minimumOrderQuantity,
      'minimumOrderQuantity',
      new Prisma.Decimal('1'),
    );

    return this.prisma.supplierProductMapping.create({
      data: {
        organizationId: context.organizationId,
        supplierId,
        productId: dto.productId,
        productVariantId: dto.productVariantId ?? null,
        supplierProductCode: supplierCode,
        supplierProductName: dto.supplierProductName?.trim() || null,
        supplierBarcode: dto.supplierBarcode?.trim() || null,
        purchaseUnit,
        unitConversionFactor: conversionFactor,
        minimumOrderQuantity: moq,
        standardPurchasePrice: this.toOptionalPrice(
          dto.standardPurchasePrice,
          'standardPurchasePrice',
        ),
        lastPurchasePrice: this.toOptionalPrice(
          dto.lastPurchasePrice,
          'lastPurchasePrice',
        ),
        leadTimeDays: dto.leadTimeDays ?? null,
        isPreferred: dto.isPreferred ?? false,
        isActive: true,
      },
      include: {
        product: {
          select: {
            id: true,
            productCode: true,
            name: true,
            inventoryUnit: true,
          },
        },
        productVariant: {
          select: { id: true, sku: true, variantName: true },
        },
      },
    });
  }

  async updateSupplierProduct(
    context: FullTenantContext,
    supplierId: string,
    mappingId: string,
    dto: UpdateSupplierProductMappingDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const existing = await this.prisma.supplierProductMapping.findFirst({
      where: {
        id: mappingId,
        supplierId,
        organizationId: context.organizationId,
      },
      include: { product: { select: { inventoryUnit: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Supplier product mapping not found');
    }

    const nextUnit = dto.purchaseUnit ?? existing.purchaseUnit;
    if (
      nextUnit !== existing.product.inventoryUnit &&
      dto.purchaseUnit !== undefined &&
      dto.unitConversionFactor === undefined &&
      new Prisma.Decimal(existing.unitConversionFactor).equals(1) &&
      existing.purchaseUnit === existing.product.inventoryUnit
    ) {
      throw new BadRequestException(
        `unitConversionFactor is required when changing purchaseUnit to ${nextUnit} (inventory unit is ${existing.product.inventoryUnit})`,
      );
    }

    if (
      dto.supplierProductCode !== undefined &&
      dto.supplierProductCode.trim() !== existing.supplierProductCode
    ) {
      const codeConflict = await this.prisma.supplierProductMapping.findUnique({
        where: {
          supplierId_supplierProductCode: {
            supplierId,
            supplierProductCode: dto.supplierProductCode.trim(),
          },
        },
      });
      if (codeConflict) {
        throw new ConflictException(
          `Supplier product code "${dto.supplierProductCode.trim()}" already mapped`,
        );
      }
    }

    return this.prisma.supplierProductMapping.update({
      where: { id: mappingId },
      data: {
        ...(dto.supplierProductCode !== undefined
          ? { supplierProductCode: dto.supplierProductCode.trim() }
          : {}),
        ...(dto.supplierProductName !== undefined
          ? { supplierProductName: dto.supplierProductName?.trim() || null }
          : {}),
        ...(dto.supplierBarcode !== undefined
          ? { supplierBarcode: dto.supplierBarcode?.trim() || null }
          : {}),
        ...(dto.purchaseUnit !== undefined
          ? { purchaseUnit: dto.purchaseUnit }
          : {}),
        ...(dto.unitConversionFactor !== undefined
          ? {
              unitConversionFactor: this.toPositiveDecimal(
                dto.unitConversionFactor,
                'unitConversionFactor',
              ),
            }
          : {}),
        ...(dto.minimumOrderQuantity !== undefined
          ? {
              minimumOrderQuantity: this.toPositiveDecimal(
                dto.minimumOrderQuantity,
                'minimumOrderQuantity',
              ),
            }
          : {}),
        ...(dto.standardPurchasePrice !== undefined
          ? {
              standardPurchasePrice: this.toOptionalPrice(
                dto.standardPurchasePrice,
                'standardPurchasePrice',
              ),
            }
          : {}),
        ...(dto.lastPurchasePrice !== undefined
          ? {
              lastPurchasePrice: this.toOptionalPrice(
                dto.lastPurchasePrice,
                'lastPurchasePrice',
              ),
            }
          : {}),
        ...(dto.leadTimeDays !== undefined
          ? { leadTimeDays: dto.leadTimeDays }
          : {}),
        ...(dto.isPreferred !== undefined
          ? { isPreferred: dto.isPreferred }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }
}
