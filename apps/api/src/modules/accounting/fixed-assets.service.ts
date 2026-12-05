import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  CreateFixedAssetCategoryDto,
  CreateFixedAssetDto,
  RunDepreciationDto,
} from './dto/accounting.dto';
import {
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toDecimal,
  toNum,
} from './accounting-helpers';
import { AccountingPostingService } from './accounting-posting.service';
import { ChartOfAccountsService } from './chart-of-accounts.service';

@Injectable()
export class FixedAssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly postingService: AccountingPostingService,
    private readonly coaService: ChartOfAccountsService,
  ) {}

  async listCategories(organizationId: string) {
    return this.prisma.fixedAssetCategory.findMany({
      where: { organizationId },
      include: { _count: { select: { assets: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(
    organizationId: string,
    actorUserId: string,
    dto: CreateFixedAssetCategoryDto,
  ) {
    const existing = await this.prisma.fixedAssetCategory.findUnique({
      where: { organizationId_name: { organizationId, name: dto.name.trim() } },
    });
    if (existing) {
      throw new ConflictException(
        `Asset category "${dto.name}" already exists.`,
      );
    }
    const cat = await this.prisma.fixedAssetCategory.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        depreciationMethod: dto.depreciationMethod,
        usefulLifeYears: dto.usefulLifeYears,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.asset_category.created',
      entityType: 'FixedAssetCategory',
      entityId: cat.id,
      metadata: { name: cat.name, depreciationMethod: cat.depreciationMethod },
    });

    return cat;
  }

  async listAssets(organizationId: string) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { organizationId },
      include: {
        category: true,
        branch: { select: { id: true, code: true, name: true } },
        depreciations: { orderBy: { depreciationDate: 'desc' }, take: 5 },
      },
      orderBy: { assetCode: 'asc' },
    });

    return assets.map((a) => ({
      ...a,
      purchaseValue: toNum(a.purchaseValue),
      residualValue: toNum(a.residualValue),
      accumulatedDepreciation: toNum(a.accumulatedDepreciation),
      netBookValue: toNum(
        new Prisma.Decimal(a.purchaseValue).minus(a.accumulatedDepreciation),
      ),
      depreciations: a.depreciations.map((d) => ({
        ...d,
        depreciationAmount: toNum(d.depreciationAmount),
      })),
    }));
  }

  async createAsset(
    organizationId: string,
    actorUserId: string,
    dto: CreateFixedAssetDto,
  ) {
    const existing = await this.prisma.fixedAsset.findUnique({
      where: {
        organizationId_assetCode: {
          organizationId,
          assetCode: dto.assetCode.trim(),
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        `Asset code ${dto.assetCode} already exists.`,
      );
    }

    const category = await this.prisma.fixedAssetCategory.findFirst({
      where: { id: dto.categoryId, organizationId },
    });
    if (!category) {
      throw new NotFoundException('Fixed asset category not found.');
    }

    const purchase = toDecimal(dto.purchaseValue);
    const residual = toDecimal(dto.residualValue ?? 0);
    if (residual.gte(purchase)) {
      throw new BadRequestException(
        'Residual value must be less than purchase value.',
      );
    }

    const asset = await this.prisma.fixedAsset.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        categoryId: category.id,
        assetCode: dto.assetCode.trim(),
        name: dto.name.trim(),
        acquisitionDate: parseDateOnly(dto.acquisitionDate),
        purchaseValue: purchase,
        residualValue: residual,
        accumulatedDepreciation: 0,
        usefulLifeYears: dto.usefulLifeYears ?? category.usefulLifeYears,
        depreciationMethod:
          dto.depreciationMethod ?? category.depreciationMethod,
        status: 'ACTIVE',
      },
      include: { category: true },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.fixed_asset.created',
      entityType: 'FixedAsset',
      entityId: asset.id,
      metadata: {
        assetCode: asset.assetCode,
        name: asset.name,
        purchaseValue: toNum(purchase),
      },
    });

    return {
      ...asset,
      purchaseValue: toNum(asset.purchaseValue),
      residualValue: toNum(asset.residualValue),
      accumulatedDepreciation: toNum(asset.accumulatedDepreciation),
      netBookValue: toNum(asset.purchaseValue),
    };
  }

  async runDepreciation(
    organizationId: string,
    actorUserId: string,
    dto: RunDepreciationDto,
  ) {
    const depDate = parseDateOnly(dto.depreciationDate);

    const result = await this.prisma.$transaction(async (tx) => {
      const assets = await tx.fixedAsset.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          acquisitionDate: { lte: depDate },
          ...(dto.branchId ? { branchId: dto.branchId } : {}),
        },
      });

      if (assets.length === 0) {
        throw new BadRequestException(
          'No eligible active fixed assets found for depreciation.',
        );
      }

      const entries: Array<{
        assetId: string;
        assetCode: string;
        amount: Prisma.Decimal;
      }> = [];
      let totalDep = new Prisma.Decimal(0);

      for (const asset of assets) {
        const purchase = new Prisma.Decimal(asset.purchaseValue);
        const residual = new Prisma.Decimal(asset.residualValue);
        const accumulated = new Prisma.Decimal(asset.accumulatedDepreciation);
        const maxDepreciable = purchase.minus(residual);
        const remaining = maxDepreciable.minus(accumulated);
        if (remaining.lte(0)) continue;

        let monthlyDep = new Prisma.Decimal(0);
        if (asset.depreciationMethod === 'STRAIGHT_LINE') {
          monthlyDep = maxDepreciable.div(asset.usefulLifeYears * 12);
        } else {
          const nbv = purchase.minus(accumulated);
          monthlyDep = nbv.div(asset.usefulLifeYears * 12);
        }
        monthlyDep = monthlyDep.toDecimalPlaces(
          2,
          Prisma.Decimal.ROUND_HALF_UP,
        );
        if (monthlyDep.gt(remaining)) {
          monthlyDep = remaining;
        }
        if (monthlyDep.lte(0)) continue;

        entries.push({
          assetId: asset.id,
          assetCode: asset.assetCode,
          amount: monthlyDep,
        });
        totalDep = totalDep.plus(monthlyDep);
      }

      totalDep = totalDep.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      if (entries.length === 0 || totalDep.lte(0)) {
        throw new BadRequestException(
          'All eligible assets are already fully depreciated.',
        );
      }

      const depExpLedger = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.DEPRECIATION_EXPENSE,
      );
      const accumDepLedger = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.ACCUMULATED_DEPRECIATION,
      );

      const voucher = await this.postingService.postVoucherTx(tx, {
        organizationId,
        branchId: dto.branchId ?? null,
        actorUserId,
        voucherType: 'DEPRECIATION',
        voucherDate: depDate,
        referenceNumber: `DEP-${depDate.toISOString().slice(0, 10)}`,
        narration: `Monthly depreciation run for ${entries.length} asset(s)`,
        lines: [
          {
            ledgerAccountId: depExpLedger.id,
            debitAmount: totalDep,
            creditAmount: 0,
            narration: 'Depreciation expense',
          },
          {
            ledgerAccountId: accumDepLedger.id,
            debitAmount: 0,
            creditAmount: totalDep,
            narration: 'Accumulated depreciation',
          },
        ],
      });

      for (const item of entries) {
        await tx.assetDepreciationEntry.create({
          data: {
            organizationId,
            assetId: item.assetId,
            depreciationDate: depDate,
            depreciationAmount: item.amount,
            voucherId: voucher.id,
          },
        });
        await tx.fixedAsset.update({
          where: { id: item.assetId },
          data: {
            accumulatedDepreciation: { increment: item.amount },
          },
        });
      }

      return {
        voucherId: voucher.id,
        voucherNumber: voucher.voucherNumber,
        assetsDepreciated: entries.length,
        totalDepreciation: toNum(totalDep),
      };
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.depreciation.posted',
      entityType: 'AccountingVoucher',
      entityId: result.voucherId,
      metadata: result,
    });

    return result;
  }
}
