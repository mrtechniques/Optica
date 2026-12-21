import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { SalesDiscountType } from '@optica/validators';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { SalesLineItemDto } from './dto/sales.dto';
import {
  CalculatedDocumentTotals,
  TaxCalculationService,
} from './tax-calculation.service';

export interface ResolvedSalesLine {
  productId: string;
  variantId: string | null;
  batchId: string | null;
  wearerCustomerId: string | null;
  productNameSnapshot: string;
  skuSnapshot: string | null;
  barcodeSnapshot: string | null;
  hsnCodeSnapshot: string | null;
  taxCategorySnapshot: string | null;
  isPriceTaxInclusive: boolean;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  originalUnitPrice: Prisma.Decimal;
  isPriceOverridden: boolean;
  discountType: SalesDiscountType | null;
  discountValue: Prisma.Decimal;
  discountReason: string | null;
  gstRate: Prisma.Decimal;
  cessRate: Prisma.Decimal;
  taxCategory: string | null;
  notes: string | null;
  isBatchTracked: boolean;
  isStockTracked: boolean;
}

export interface ResolvedPricingResult {
  organization: {
    id: string;
    name: string;
    legalName: string | null;
    isGstRegistered: boolean;
    gstin: string | null;
    state: string | null;
    addressLine1: string | null;
    city: string | null;
    currencyCode: string;
    financialYearStartMonth: number;
  };
  branch: {
    id: string;
    name: string;
    code: string;
    state: string | null;
    gstin: string | null;
    addressLine1: string | null;
    city: string | null;
    phone: string | null;
  };
  lines: ResolvedSalesLine[];
  totals: CalculatedDocumentTotals;
}

const HIGH_DISCOUNT_PERCENT_THRESHOLD = new Prisma.Decimal(15);

@Injectable()
export class SalesPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taxCalculationService: TaxCalculationService,
  ) {}

  private hasAnyPermission(
    context: FullTenantContext,
    permissions: string[],
  ): boolean {
    if (context.isOwner) {
      return true;
    }
    return permissions.some((p) => context.permissions.includes(p));
  }

  async validateCustomerRoles(
    organizationId: string,
    customerIds: {
      customerId?: string | null;
      payerCustomerId?: string | null;
      wearerCustomerId?: string | null;
      orderingCustomerId?: string | null;
      itemWearerIds?: Array<string | null | undefined>;
    },
  ): Promise<void> {
    const uniqueIds = Array.from(
      new Set(
        [
          customerIds.customerId,
          customerIds.payerCustomerId,
          customerIds.wearerCustomerId,
          customerIds.orderingCustomerId,
          ...(customerIds.itemWearerIds ?? []),
        ].filter((id): id is string => Boolean(id)),
      ),
    );
    if (uniqueIds.length === 0) {
      return;
    }
    const found = await this.prisma.customer.findMany({
      where: {
        organizationId,
        id: { in: uniqueIds },
        deletedAt: null,
      },
      select: { id: true },
    });
    if (found.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more referenced customer profiles do not exist in this organization',
      );
    }
  }

  async resolveAndPriceLines(
    context: FullTenantContext,
    input: {
      items: SalesLineItemDto[];
      discountType?: SalesDiscountType | null;
      discountValue?: string | number | null;
      buyerState?: string | null;
      enforceStockAvailability?: boolean;
      additionalCharges?: Array<{
        label: string;
        amount: string | number;
        taxable?: boolean;
        gstRate?: string | number;
      }>;
      applyRoundOff?: boolean;
    },
  ): Promise<ResolvedPricingResult> {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const [organization, branch] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: context.organizationId },
        select: {
          id: true,
          name: true,
          legalName: true,
          isGstRegistered: true,
          gstin: true,
          state: true,
          addressLine1: true,
          city: true,
          currencyCode: true,
          financialYearStartMonth: true,
        },
      }),
      this.prisma.branch.findFirst({
        where: {
          id: branchId,
          organizationId: context.organizationId,
        },
        select: {
          id: true,
          name: true,
          code: true,
          state: true,
          gstin: true,
          addressLine1: true,
          city: true,
          phone: true,
        },
      }),
    ]);

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    if (!branch) {
      throw new NotFoundException('Active branch not found');
    }

    const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
    const products = await this.prisma.product.findMany({
      where: {
        organizationId: context.organizationId,
        id: { in: productIds },
        deletedAt: null,
      },
      include: {
        variants: {
          where: { deletedAt: null },
        },
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const variantIds = Array.from(
      new Set(
        input.items
          .map((i) => i.variantId)
          .filter((v): v is string => Boolean(v)),
      ),
    );
    const branchPrices =
      variantIds.length > 0
        ? await this.prisma.branchProductPrice.findMany({
            where: {
              organizationId: context.organizationId,
              branchId,
              variantId: { in: variantIds },
              isActive: true,
            },
          })
        : [];
    const branchPriceMap = new Map(
      branchPrices.map((bp) => [bp.variantId, bp]),
    );

    const canApplyDiscount = this.hasAnyPermission(context, [
      OPTICA_PERMISSIONS.SALES_APPLY_DISCOUNT,
      OPTICA_PERMISSIONS.SALES_APPLY_HIGH_DISCOUNT,
      OPTICA_PERMISSIONS.SALES_DISCOUNT,
    ]);
    const canApplyHighDiscount = this.hasAnyPermission(context, [
      OPTICA_PERMISSIONS.SALES_APPLY_HIGH_DISCOUNT,
      OPTICA_PERMISSIONS.SALES_DISCOUNT,
    ]);
    const canOverridePrice = this.hasAnyPermission(context, [
      OPTICA_PERMISSIONS.SALES_OVERRIDE_PRICE,
    ]);

    const resolvedLines: ResolvedSalesLine[] = [];

    for (const item of input.items) {
      const product = productMap.get(item.productId);
      if (!product || !product.isActive) {
        throw new BadRequestException(
          `Product ${item.productId} is not available for sale`,
        );
      }

      const variant = item.variantId
        ? product.variants.find((v) => v.id === item.variantId)
        : product.variants[0];

      if (item.variantId && !variant) {
        throw new BadRequestException(
          `Variant ${item.variantId} not found for product ${product.name}`,
        );
      }

      if (variant && !variant.isActive) {
        throw new BadRequestException(
          `Variant ${variant.sku} is inactive and cannot be sold`,
        );
      }

      const qty = new Prisma.Decimal(item.quantity);
      if (qty.lte(0)) {
        throw new BadRequestException('Quantity must be greater than zero');
      }

      const isStockTracked = true;

      if (input.enforceStockAvailability && isStockTracked) {
        if (!variant) {
          throw new BadRequestException(
            `Stock-tracked product ${product.name} requires a valid variant`,
          );
        }
        const inv = await this.prisma.branchInventory.findUnique({
          where: {
            branchId_variantId: {
              branchId,
              variantId: variant.id,
            },
          },
        });
        const available = inv
          ? new Prisma.Decimal(inv.availableQuantity)
          : new Prisma.Decimal(0);
        if (available.lt(qty)) {
          throw new BadRequestException(
            `Insufficient stock for ${product.name} (${variant.sku}): available ${available.toString()}, requested ${qty.toString()}`,
          );
        }
      }

      if (item.batchId) {
        const batch = await this.prisma.inventoryBatch.findFirst({
          where: {
            id: item.batchId,
            organizationId: context.organizationId,
            branchId,
          },
        });
        if (!batch) {
          throw new BadRequestException(
            `Batch ${item.batchId} does not exist in this branch`,
          );
        }
        if (variant && batch.variantId !== variant.id) {
          throw new BadRequestException(
            `Batch ${batch.batchNumber} does not belong to variant ${variant.sku}`,
          );
        }
        if (
          input.enforceStockAvailability &&
          batch.expiryDate &&
          batch.expiryDate <= new Date()
        ) {
          throw new BadRequestException(
            `Batch ${batch.batchNumber} is expired and cannot be sold`,
          );
        }
      }

      const branchPrice = variant ? branchPriceMap.get(variant.id) : undefined;
      const cataloguePrice = new Prisma.Decimal(
        branchPrice?.sellingPrice ??
          variant?.sellingPrice ??
          variant?.retailPrice ??
          variant?.mrp ??
          0,
      );

      let unitPrice = cataloguePrice;
      let isPriceOverridden = false;
      if (
        item.unitPriceOverride !== undefined &&
        item.unitPriceOverride !== null &&
        String(item.unitPriceOverride).trim() !== ''
      ) {
        const overrideVal = new Prisma.Decimal(item.unitPriceOverride);
        if (!overrideVal.eq(cataloguePrice)) {
          if (!canOverridePrice) {
            throw new ForbiddenException(
              'Missing permission to override unit selling price (sales.override_price)',
            );
          }
          unitPrice = overrideVal;
          isPriceOverridden = true;
        }
      }

      const lineDiscountVal = new Prisma.Decimal(item.discountValue ?? 0);
      if (item.discountType && lineDiscountVal.gt(0)) {
        if (!canApplyDiscount) {
          throw new ForbiddenException(
            'Missing permission to apply discounts (sales.apply_discount)',
          );
        }
        const gross = qty.mul(unitPrice);
        const pct =
          item.discountType === 'PERCENTAGE'
            ? lineDiscountVal
            : gross.gt(0)
              ? lineDiscountVal.div(gross).mul(100)
              : new Prisma.Decimal(0);
        if (pct.gt(HIGH_DISCOUNT_PERCENT_THRESHOLD) && !canApplyHighDiscount) {
          throw new ForbiddenException(
            'Discounts above 15% require sales.apply_high_discount permission',
          );
        }
      }

      resolvedLines.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        batchId: item.batchId ?? null,
        wearerCustomerId: item.wearerCustomerId ?? null,
        productNameSnapshot: variant
          ? `${product.name} (${variant.variantName})`
          : product.name,
        skuSnapshot: variant?.sku ?? product.productCode,
        barcodeSnapshot: variant?.barcode ?? null,
        hsnCodeSnapshot: product.hsnCode ?? null,
        taxCategorySnapshot: product.taxCategory,
        isPriceTaxInclusive: product.isPriceTaxInclusive,
        quantity: qty,
        unitPrice,
        originalUnitPrice: cataloguePrice,
        isPriceOverridden,
        discountType: item.discountType ?? null,
        discountValue: lineDiscountVal,
        discountReason: item.discountReason ?? null,
        gstRate: new Prisma.Decimal(product.gstRate ?? 0),
        cessRate: new Prisma.Decimal(0),
        taxCategory: product.taxCategory,
        notes: item.notes ?? null,
        isBatchTracked: product.requiresBatchTracking,
        isStockTracked,
      });
    }

    const billDiscountVal = new Prisma.Decimal(input.discountValue ?? 0);
    if (input.discountType && billDiscountVal.gt(0) && !canApplyDiscount) {
      throw new ForbiddenException(
        'Missing permission to apply bill discount (sales.apply_discount)',
      );
    }

    const sellerState = branch.state ?? organization.state;
    const totals = this.taxCalculationService.calculateDocument({
      isGstRegistered: organization.isGstRegistered,
      sellerState,
      buyerState: input.buyerState,
      billDiscountType: input.discountType ?? null,
      billDiscountValue: billDiscountVal,
      additionalCharges: input.additionalCharges,
      applyRoundOff: input.applyRoundOff,
      lines: resolvedLines.map((l) => ({
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        isPriceTaxInclusive: l.isPriceTaxInclusive,
        gstRate: l.gstRate,
        cessRate: l.cessRate,
        taxCategory: l.taxCategory,
        discountType: l.discountType,
        discountValue: l.discountValue,
      })),
    });

    if (
      totals.subtotal.gt(0) &&
      totals.billDiscountAmount
        .div(totals.subtotal)
        .mul(100)
        .gt(HIGH_DISCOUNT_PERCENT_THRESHOLD) &&
      !canApplyHighDiscount
    ) {
      throw new ForbiddenException(
        'Bill discounts above 15% require sales.apply_high_discount permission',
      );
    }

    return {
      organization,
      branch,
      lines: resolvedLines,
      totals,
    };
  }
}
