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
  CreateFiscalYearDto,
  UpdateAccountingSettingsDto,
} from './dto/accounting.dto';
import { parseDateOnly, toDecimal, toNum } from './accounting-helpers';

@Injectable()
export class FiscalYearService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getSettings(organizationId: string) {
    const settings = await this.prisma.accountingSettings.findUnique({
      where: { organizationId },
    });
    if (!settings) {
      return {
        organizationId,
        isInitialized: false,
        financialYearStartMonth: 4,
        requireVoucherApproval: false,
        allowVoucherSelfApproval: false,
        voucherApprovalThreshold: 0,
      };
    }
    return {
      ...settings,
      voucherApprovalThreshold: toNum(settings.voucherApprovalThreshold),
    };
  }

  async updateSettings(
    organizationId: string,
    actorUserId: string,
    dto: UpdateAccountingSettingsDto,
  ) {
    const updated = await this.prisma.accountingSettings.upsert({
      where: { organizationId },
      create: {
        organizationId,
        isInitialized: false,
        financialYearStartMonth: 4,
        requireVoucherApproval: dto.requireVoucherApproval ?? false,
        allowVoucherSelfApproval: dto.allowVoucherSelfApproval ?? false,
        voucherApprovalThreshold: toDecimal(dto.voucherApprovalThreshold ?? 0),
      },
      update: {
        ...(dto.requireVoucherApproval !== undefined
          ? { requireVoucherApproval: dto.requireVoucherApproval }
          : {}),
        ...(dto.allowVoucherSelfApproval !== undefined
          ? { allowVoucherSelfApproval: dto.allowVoucherSelfApproval }
          : {}),
        ...(dto.voucherApprovalThreshold !== undefined
          ? {
              voucherApprovalThreshold: toDecimal(dto.voucherApprovalThreshold),
            }
          : {}),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.settings.updated',
      entityType: 'AccountingSettings',
      entityId: updated.id,
      metadata: {
        requireVoucherApproval: updated.requireVoucherApproval,
        allowVoucherSelfApproval: updated.allowVoucherSelfApproval,
        voucherApprovalThreshold: toNum(updated.voucherApprovalThreshold),
      },
    });

    return {
      ...updated,
      voucherApprovalThreshold: toNum(updated.voucherApprovalThreshold),
    };
  }

  async listFiscalYears(organizationId: string) {
    const years = await this.prisma.fiscalYear.findMany({
      where: { organizationId },
      include: {
        periods: {
          orderBy: { startDate: 'asc' },
        },
      },
      orderBy: { startDate: 'desc' },
    });
    return years;
  }

  async createFiscalYear(
    organizationId: string,
    actorUserId: string,
    dto: CreateFiscalYearDto,
  ) {
    const startDate = parseDateOnly(dto.startDate);
    const endDate = parseDateOnly(dto.endDate);
    if (startDate >= endDate) {
      throw new BadRequestException(
        'Fiscal year startDate must be before endDate.',
      );
    }

    const existingCode = await this.prisma.fiscalYear.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code.trim() } },
    });
    if (existingCode) {
      throw new ConflictException(
        `Fiscal year with code ${dto.code} already exists.`,
      );
    }

    const overlap = await this.prisma.fiscalYear.findFirst({
      where: {
        organizationId,
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
    });
    if (overlap) {
      throw new ConflictException(
        `Fiscal year dates overlap with existing fiscal year ${overlap.code}.`,
      );
    }

    const fy = await this.prisma.$transaction(async (tx) => {
      return this.createFiscalYearWithPeriodsTx(tx, organizationId, {
        code: dto.code.trim(),
        name: dto.name.trim(),
        startDate,
        endDate,
        isCurrent: dto.isCurrent ?? false,
      });
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.fiscal_year.created',
      entityType: 'FiscalYear',
      entityId: fy.id,
      metadata: { code: fy.code, startDate: fy.startDate, endDate: fy.endDate },
    });

    return fy;
  }

  async createFiscalYearWithPeriodsTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    params: {
      code: string;
      name: string;
      startDate: Date;
      endDate: Date;
      isCurrent: boolean;
    },
  ) {
    if (params.isCurrent) {
      await tx.fiscalYear.updateMany({
        where: { organizationId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    const fy = await tx.fiscalYear.create({
      data: {
        organizationId,
        code: params.code,
        name: params.name,
        startDate: params.startDate,
        endDate: params.endDate,
        isCurrent: params.isCurrent,
      },
    });

    // Generate monthly periods from startDate to endDate
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    let cursorYear = params.startDate.getUTCFullYear();
    let cursorMonth = params.startDate.getUTCMonth();

    const periodsData: Prisma.AccountingPeriodCreateManyInput[] = [];
    while (true) {
      const pStart = new Date(Date.UTC(cursorYear, cursorMonth, 1));
      if (pStart > params.endDate) break;
      const effectiveStart =
        pStart < params.startDate ? params.startDate : pStart;
      const monthEnd = new Date(Date.UTC(cursorYear, cursorMonth + 1, 0));
      const effectiveEnd =
        monthEnd > params.endDate ? params.endDate : monthEnd;

      const periodCode = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
      const name = `${monthNames[cursorMonth]} ${cursorYear}`;
      periodsData.push({
        organizationId,
        fiscalYearId: fy.id,
        periodCode,
        name,
        startDate: effectiveStart,
        endDate: effectiveEnd,
        status: 'OPEN',
      });

      cursorMonth += 1;
      if (cursorMonth > 11) {
        cursorMonth = 0;
        cursorYear += 1;
      }
      if (periodsData.length > 24) break;
    }

    if (periodsData.length > 0) {
      await tx.accountingPeriod.createMany({ data: periodsData });
    }

    return tx.fiscalYear.findUniqueOrThrow({
      where: { id: fy.id },
      include: { periods: { orderBy: { startDate: 'asc' } } },
    });
  }

  async resolveOpenPeriodForDateTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    date: Date,
  ) {
    const period = await tx.accountingPeriod.findFirst({
      where: {
        organizationId,
        startDate: { lte: date },
        endDate: { gte: date },
      },
      include: { fiscalYear: true },
    });

    if (!period) {
      throw new BadRequestException(
        `No accounting period found for date ${date.toISOString().slice(0, 10)}. Please create the corresponding fiscal year.`,
      );
    }

    if (period.fiscalYear.isClosed) {
      throw new BadRequestException(
        `Fiscal year ${period.fiscalYear.code} is closed; posting is not permitted.`,
      );
    }

    if (period.status !== 'OPEN') {
      throw new BadRequestException(
        `Accounting period ${period.name} (${period.periodCode}) is ${period.status}; posting is not permitted.`,
      );
    }

    return period;
  }

  async lockPeriod(
    organizationId: string,
    actorUserId: string,
    periodId: string,
    reason?: string,
  ) {
    const period = await this.prisma.accountingPeriod.findFirst({
      where: { id: periodId, organizationId },
    });
    if (!period) {
      throw new NotFoundException('Accounting period not found.');
    }
    const updated = await this.prisma.accountingPeriod.update({
      where: { id: period.id },
      data: {
        status: 'LOCKED',
        lockedById: actorUserId,
        lockedAt: new Date(),
        lockReason: reason ?? null,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.period.locked',
      entityType: 'AccountingPeriod',
      entityId: updated.id,
      metadata: { periodCode: updated.periodCode, reason },
    });

    return updated;
  }

  async closePeriod(
    organizationId: string,
    actorUserId: string,
    periodId: string,
    reason?: string,
  ) {
    const period = await this.prisma.accountingPeriod.findFirst({
      where: { id: periodId, organizationId },
    });
    if (!period) {
      throw new NotFoundException('Accounting period not found.');
    }
    const updated = await this.prisma.accountingPeriod.update({
      where: { id: period.id },
      data: {
        status: 'CLOSED',
        lockedById: actorUserId,
        lockedAt: new Date(),
        lockReason: reason ?? null,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.period.closed',
      entityType: 'AccountingPeriod',
      entityId: updated.id,
      metadata: { periodCode: updated.periodCode, reason },
    });

    return updated;
  }

  async reopenPeriod(
    organizationId: string,
    actorUserId: string,
    periodId: string,
    reason?: string,
  ) {
    const period = await this.prisma.accountingPeriod.findFirst({
      where: { id: periodId, organizationId },
      include: { fiscalYear: true },
    });
    if (!period) {
      throw new NotFoundException('Accounting period not found.');
    }
    if (period.fiscalYear.isClosed) {
      throw new BadRequestException(
        'Cannot reopen a period in a closed fiscal year.',
      );
    }
    const updated = await this.prisma.accountingPeriod.update({
      where: { id: period.id },
      data: {
        status: 'OPEN',
        lockedById: null,
        lockedAt: null,
        lockReason: reason ?? null,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.period.reopened',
      entityType: 'AccountingPeriod',
      entityId: updated.id,
      metadata: { periodCode: updated.periodCode, reason },
    });

    return updated;
  }
}
