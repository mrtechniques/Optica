import { BadRequestException, Injectable } from '@nestjs/common';
import type { FullTenantContext } from '../../../common/decorators/security.decorators';
import { PrismaService } from '../../../database/prisma.service';
import { DataImportService } from '../import/data-import.service';

@Injectable()
export class HistoricalMigrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly importService: DataImportService,
  ) {}

  async listMigrationBatches(context: FullTenantContext) {
    return this.prisma.dataImportJob.findMany({
      where: {
        organizationId: context.organizationId,
        isHistoricalMigration: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        entityType: true,
        status: true,
        migrationScope: true,
        sourceSystemName: true,
        totalRows: true,
        createdCount: true,
        updatedCount: true,
        skippedCount: true,
        failedCount: true,
        createdAt: true,
        completedAt: true,
      },
    });
  }

  async createHistoricalMigrationBatch(
    context: FullTenantContext,
    input: {
      migrationScope:
        | 'CUSTOMERS'
        | 'PRODUCTS'
        | 'INVENTORY_OPENING'
        | 'HISTORICAL_INVOICES'
        | 'OPENING_BALANCES';
      sourceSystemName: string;
      branchId?: string;
      idempotencyKey?: string;
    },
  ) {
    if (
      input.migrationScope === 'HISTORICAL_INVOICES' ||
      input.migrationScope === 'OPENING_BALANCES'
    ) {
      throw new BadRequestException(
        `Historical ${input.migrationScope} migration requires explicit accounting-period opening-balance mapping and cannot post live sales or cash/bank vouchers directly.`,
      );
    }

    return this.importService.createImportJob(context, {
      entityType: input.migrationScope,
      branchId: input.branchId,
      duplicatePolicy: 'SKIP',
      idempotencyKey: input.idempotencyKey,
      isHistoricalMigration: true,
      migrationScope: input.migrationScope,
      sourceSystemName: input.sourceSystemName,
    });
  }
}
