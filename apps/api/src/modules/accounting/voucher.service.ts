import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, VoucherStatus, VoucherType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  CreateVoucherDto,
  ReverseVoucherDto,
  UpdateDraftVoucherDto,
} from './dto/accounting.dto';
import {
  nextAccountingSequence,
  parseDateOnly,
  toNum,
} from './accounting-helpers';
import {
  AccountingPostingService,
  validateAndComputeLines,
} from './accounting-posting.service';
import { FiscalYearService } from './fiscal-year.service';

@Injectable()
export class VoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly postingService: AccountingPostingService,
    private readonly fiscalYearService: FiscalYearService,
  ) {}

  private formatVoucher<
    T extends {
      totalDebit: Prisma.Decimal;
      totalCredit: Prisma.Decimal;
      lines?: Array<{
        debitAmount: Prisma.Decimal;
        creditAmount: Prisma.Decimal;
      }>;
    },
  >(voucher: T) {
    return {
      ...voucher,
      totalDebit: toNum(voucher.totalDebit),
      totalCredit: toNum(voucher.totalCredit),
      ...(voucher.lines
        ? {
            lines: voucher.lines.map((l) => ({
              ...l,
              debitAmount: toNum(l.debitAmount),
              creditAmount: toNum(l.creditAmount),
            })),
          }
        : {}),
    };
  }

  async listVouchers(
    organizationId: string,
    filters?: {
      branchId?: string;
      voucherType?: VoucherType;
      status?: VoucherStatus;
      fromDate?: string;
      toDate?: string;
      search?: string;
    },
  ) {
    const where: Prisma.AccountingVoucherWhereInput = {
      organizationId,
      ...(filters?.branchId ? { branchId: filters.branchId } : {}),
      ...(filters?.voucherType ? { voucherType: filters.voucherType } : {}),
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.fromDate || filters?.toDate
        ? {
            voucherDate: {
              ...(filters.fromDate
                ? { gte: parseDateOnly(filters.fromDate) }
                : {}),
              ...(filters.toDate ? { lte: parseDateOnly(filters.toDate) } : {}),
            },
          }
        : {}),
      ...(filters?.search
        ? {
            OR: [
              {
                voucherNumber: {
                  contains: filters.search,
                  mode: 'insensitive',
                },
              },
              {
                referenceNumber: {
                  contains: filters.search,
                  mode: 'insensitive',
                },
              },
              { narration: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const vouchers = await this.prisma.accountingVoucher.findMany({
      where,
      include: {
        branch: { select: { id: true, code: true, name: true } },
        period: {
          select: { id: true, periodCode: true, name: true, status: true },
        },
        _count: { select: { lines: true } },
      },
      orderBy: [{ voucherDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return vouchers.map((v) => this.formatVoucher(v));
  }

  async getVoucher(organizationId: string, voucherId: string) {
    const voucher = await this.prisma.accountingVoucher.findFirst({
      where: { id: voucherId, organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        fiscalYear: { select: { id: true, code: true, name: true } },
        period: {
          select: { id: true, periodCode: true, name: true, status: true },
        },
        reversedVoucher: { select: { id: true, voucherNumber: true } },
        reversalOf: { select: { id: true, voucherNumber: true } },
        lines: {
          include: {
            ledgerAccount: {
              select: {
                id: true,
                code: true,
                name: true,
                nature: true,
                subtype: true,
              },
            },
            costCentre: { select: { id: true, code: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!voucher) {
      throw new NotFoundException('Accounting voucher not found.');
    }
    return this.formatVoucher(voucher);
  }

  async createVoucher(
    organizationId: string,
    actorUserId: string,
    dto: CreateVoucherDto,
  ) {
    const voucher = await this.prisma.$transaction(async (tx) => {
      if (dto.postImmediately) {
        const settings = await tx.accountingSettings.findUnique({
          where: { organizationId },
        });
        const { totalDebit } = validateAndComputeLines(dto.lines);
        const needsApproval =
          settings?.requireVoucherApproval &&
          totalDebit.gte(settings.voucherApprovalThreshold);

        if (!needsApproval) {
          return this.postingService.postVoucherTx(tx, {
            organizationId,
            branchId: dto.branchId ?? null,
            actorUserId,
            voucherType: dto.voucherType,
            voucherDate: dto.voucherDate,
            referenceNumber: dto.referenceNumber ?? null,
            narration: dto.narration ?? null,
            lines: dto.lines,
          });
        }
      }

      const { validatedLines, totalDebit, totalCredit } =
        validateAndComputeLines(dto.lines);
      await this.postingService.verifyAccountsAndCostCentresTx(
        tx,
        organizationId,
        validatedLines,
      );

      const vDate = parseDateOnly(dto.voucherDate);
      const period = await this.fiscalYearService.resolveOpenPeriodForDateTx(
        tx,
        organizationId,
        vDate,
      );
      const prefix = dto.voucherType.slice(0, 3);
      const voucherNumber = await nextAccountingSequence(
        tx,
        organizationId,
        `VOUCHER:${period.fiscalYear.code}:${dto.voucherType}`,
        `${prefix}-${period.fiscalYear.code}`,
      );

      return tx.accountingVoucher.create({
        data: {
          organizationId,
          branchId: dto.branchId ?? null,
          fiscalYearId: period.fiscalYearId,
          periodId: period.id,
          voucherNumber,
          voucherType: dto.voucherType,
          status: 'DRAFT',
          voucherDate: vDate,
          referenceNumber: dto.referenceNumber ?? null,
          narration: dto.narration ?? null,
          totalDebit,
          totalCredit,
          createdById: actorUserId,
          lines: {
            create: validatedLines.map((l) => ({
              organizationId,
              ledgerAccountId: l.ledgerAccountId,
              costCentreId: l.costCentreId,
              debitAmount: l.debitAmount,
              creditAmount: l.creditAmount,
              narration: l.narration,
              partyType: l.partyType,
              partyId: l.partyId,
            })),
          },
        },
        include: {
          lines: {
            include: {
              ledgerAccount: {
                select: { id: true, code: true, name: true, nature: true },
              },
            },
          },
        },
      });
    });

    await this.auditService.log({
      organizationId,
      branchId: voucher.branchId ?? undefined,
      actorUserId,
      action:
        voucher.status === 'POSTED'
          ? 'accounting.voucher.posted'
          : 'accounting.voucher.created',
      entityType: 'AccountingVoucher',
      entityId: voucher.id,
      metadata: {
        voucherNumber: voucher.voucherNumber,
        voucherType: voucher.voucherType,
        status: voucher.status,
        totalDebit: toNum(voucher.totalDebit),
      },
    });

    return this.formatVoucher(voucher);
  }

  async updateDraftVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
    dto: UpdateDraftVoucherDto,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.accountingVoucher.findFirst({
        where: { id: voucherId, organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Accounting voucher not found.');
      }
      if (existing.status !== 'DRAFT') {
        throw new BadRequestException(
          `Only DRAFT vouchers can be edited (current status: ${existing.status}).`,
        );
      }

      let periodId = existing.periodId;
      let fiscalYearId = existing.fiscalYearId;
      let vDate = existing.voucherDate;
      if (dto.voucherDate) {
        vDate = parseDateOnly(dto.voucherDate);
        const period = await this.fiscalYearService.resolveOpenPeriodForDateTx(
          tx,
          organizationId,
          vDate,
        );
        periodId = period.id;
        fiscalYearId = period.fiscalYearId;
      }

      let totalDebit = existing.totalDebit;
      let totalCredit = existing.totalCredit;

      if (dto.lines) {
        const computed = validateAndComputeLines(dto.lines);
        await this.postingService.verifyAccountsAndCostCentresTx(
          tx,
          organizationId,
          computed.validatedLines,
        );
        totalDebit = computed.totalDebit;
        totalCredit = computed.totalCredit;

        await tx.accountingVoucherLine.deleteMany({
          where: { voucherId: existing.id },
        });
        await tx.accountingVoucherLine.createMany({
          data: computed.validatedLines.map((l) => ({
            organizationId,
            voucherId: existing.id,
            ledgerAccountId: l.ledgerAccountId,
            costCentreId: l.costCentreId,
            debitAmount: l.debitAmount,
            creditAmount: l.creditAmount,
            narration: l.narration,
            partyType: l.partyType,
            partyId: l.partyId,
          })),
        });
      }

      return tx.accountingVoucher.update({
        where: { id: existing.id },
        data: {
          fiscalYearId,
          periodId,
          voucherDate: vDate,
          ...(dto.referenceNumber !== undefined
            ? { referenceNumber: dto.referenceNumber }
            : {}),
          ...(dto.narration !== undefined ? { narration: dto.narration } : {}),
          totalDebit,
          totalCredit,
        },
        include: {
          lines: {
            include: {
              ledgerAccount: {
                select: { id: true, code: true, name: true, nature: true },
              },
            },
          },
        },
      });
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.updated',
      entityType: 'AccountingVoucher',
      entityId: updated.id,
      metadata: { voucherNumber: updated.voucherNumber },
    });

    return this.formatVoucher(updated);
  }

  async submitVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
  ) {
    const existing = await this.prisma.accountingVoucher.findFirst({
      where: { id: voucherId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Accounting voucher not found.');
    }
    if (existing.status !== 'DRAFT') {
      throw new BadRequestException(
        'Only DRAFT vouchers can be submitted for approval.',
      );
    }
    const updated = await this.prisma.accountingVoucher.update({
      where: { id: existing.id },
      data: { status: 'PENDING_APPROVAL' },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.submitted',
      entityType: 'AccountingVoucher',
      entityId: updated.id,
      metadata: { voucherNumber: updated.voucherNumber },
    });

    return this.formatVoucher(updated);
  }

  async approveVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
  ) {
    const existing = await this.prisma.accountingVoucher.findFirst({
      where: { id: voucherId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Accounting voucher not found.');
    }
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException(
        'Only PENDING_APPROVAL vouchers can be approved.',
      );
    }

    const settings = await this.prisma.accountingSettings.findUnique({
      where: { organizationId },
    });
    if (
      settings &&
      !settings.allowVoucherSelfApproval &&
      existing.createdById === actorUserId
    ) {
      throw new ForbiddenException(
        'Self-approval of vouchers is disabled for this organization.',
      );
    }

    const updated = await this.prisma.accountingVoucher.update({
      where: { id: existing.id },
      data: {
        status: 'APPROVED',
        approvedById: actorUserId,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.approved',
      entityType: 'AccountingVoucher',
      entityId: updated.id,
      metadata: { voucherNumber: updated.voucherNumber },
    });

    return this.formatVoucher(updated);
  }

  async postVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.accountingVoucher.findFirst({
        where: { id: voucherId, organizationId },
        include: { lines: true },
      });
      if (!existing) {
        throw new NotFoundException('Accounting voucher not found.');
      }
      if (existing.status === 'POSTED') {
        throw new ConflictException('Voucher is already posted.');
      }
      if (existing.status !== 'DRAFT' && existing.status !== 'APPROVED') {
        throw new BadRequestException(
          `Voucher in status ${existing.status} cannot be posted.`,
        );
      }

      const settings = await tx.accountingSettings.findUnique({
        where: { organizationId },
      });
      if (
        existing.status === 'DRAFT' &&
        settings?.requireVoucherApproval &&
        existing.totalDebit.gte(settings.voucherApprovalThreshold)
      ) {
        throw new BadRequestException(
          'Voucher requires approval before posting based on organization approval threshold.',
        );
      }

      validateAndComputeLines(
        existing.lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          costCentreId: l.costCentreId,
          debitAmount: l.debitAmount,
          creditAmount: l.creditAmount,
        })),
      );

      await this.fiscalYearService.resolveOpenPeriodForDateTx(
        tx,
        organizationId,
        existing.voucherDate,
      );

      return tx.accountingVoucher.update({
        where: { id: existing.id },
        data: {
          status: 'POSTED',
          postedById: actorUserId,
          postedAt: new Date(),
        },
        include: {
          lines: {
            include: {
              ledgerAccount: {
                select: { id: true, code: true, name: true, nature: true },
              },
            },
          },
        },
      });
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.posted',
      entityType: 'AccountingVoucher',
      entityId: updated.id,
      metadata: {
        voucherNumber: updated.voucherNumber,
        totalDebit: toNum(updated.totalDebit),
      },
    });

    return this.formatVoucher(updated);
  }

  async reverseVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
    dto: ReverseVoucherDto,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const original = await tx.accountingVoucher.findFirst({
        where: { id: voucherId, organizationId },
        include: { lines: true },
      });
      if (!original) {
        throw new NotFoundException('Accounting voucher not found.');
      }
      if (original.status !== 'POSTED') {
        throw new BadRequestException('Only POSTED vouchers can be reversed.');
      }
      if (original.reversedVoucherId) {
        throw new ConflictException('Voucher has already been reversed.');
      }

      const reversalDate = dto.reversalDate
        ? parseDateOnly(dto.reversalDate)
        : new Date();

      const reversal = await this.postingService.postVoucherTx(tx, {
        organizationId,
        branchId: original.branchId,
        actorUserId,
        voucherType: original.voucherType,
        voucherDate: reversalDate,
        referenceNumber: original.voucherNumber,
        narration:
          dto.narration ??
          `Reversal of ${original.voucherNumber}${original.narration ? ` (${original.narration})` : ''}`,
        lines: original.lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          costCentreId: l.costCentreId,
          debitAmount: l.creditAmount,
          creditAmount: l.debitAmount,
          narration: l.narration,
          partyType: l.partyType,
          partyId: l.partyId,
        })),
      });

      const markedOriginal = await tx.accountingVoucher.update({
        where: { id: original.id },
        data: {
          status: 'REVERSED',
          reversedVoucherId: reversal.id,
        },
      });

      return { original: markedOriginal, reversal };
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.reversed',
      entityType: 'AccountingVoucher',
      entityId: result.original.id,
      metadata: {
        originalVoucherNumber: result.original.voucherNumber,
        reversalVoucherId: result.reversal.id,
        reversalVoucherNumber: result.reversal.voucherNumber,
      },
    });

    return {
      original: this.formatVoucher(result.original),
      reversal: this.formatVoucher(result.reversal),
    };
  }

  async cancelVoucher(
    organizationId: string,
    actorUserId: string,
    voucherId: string,
  ) {
    const existing = await this.prisma.accountingVoucher.findFirst({
      where: { id: voucherId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Accounting voucher not found.');
    }
    if (existing.status === 'POSTED' || existing.status === 'REVERSED') {
      throw new BadRequestException(
        'Posted or reversed vouchers cannot be cancelled; use reversal instead.',
      );
    }

    const updated = await this.prisma.accountingVoucher.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED' },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.voucher.cancelled',
      entityType: 'AccountingVoucher',
      entityId: updated.id,
      metadata: { voucherNumber: updated.voucherNumber },
    });

    return this.formatVoucher(updated);
  }
}
