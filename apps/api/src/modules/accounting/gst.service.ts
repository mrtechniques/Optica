import { Injectable } from '@nestjs/common';
import { GstEntryDirection, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import { CreateGstEntryDto } from './dto/accounting.dto';
import { parseDateOnly, toDecimal, toNum } from './accounting-helpers';

@Injectable()
export class GstService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listEntries(
    organizationId: string,
    filters?: {
      direction?: GstEntryDirection;
      branchId?: string;
      fromDate?: string;
      toDate?: string;
    },
  ) {
    const where: Prisma.GSTTransactionWhereInput = {
      organizationId,
      ...(filters?.direction ? { direction: filters.direction } : {}),
      ...(filters?.branchId ? { branchId: filters.branchId } : {}),
      ...(filters?.fromDate || filters?.toDate
        ? {
            documentDate: {
              ...(filters.fromDate
                ? { gte: parseDateOnly(filters.fromDate) }
                : {}),
              ...(filters.toDate ? { lte: parseDateOnly(filters.toDate) } : {}),
            },
          }
        : {}),
    };

    const rows = await this.prisma.gSTTransaction.findMany({
      where,
      include: { branch: { select: { id: true, code: true, name: true } } },
      orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    return rows.map((r) => ({
      ...r,
      taxableAmount: toNum(r.taxableAmount),
      cgstAmount: toNum(r.cgstAmount),
      sgstAmount: toNum(r.sgstAmount),
      igstAmount: toNum(r.igstAmount),
      cessAmount: toNum(r.cessAmount),
      totalTax: toNum(r.totalTax),
    }));
  }

  async createEntry(
    organizationId: string,
    actorUserId: string,
    dto: CreateGstEntryDto,
  ) {
    const cgst = toDecimal(dto.cgstAmount ?? 0);
    const sgst = toDecimal(dto.sgstAmount ?? 0);
    const igst = toDecimal(dto.igstAmount ?? 0);
    const cess = toDecimal(dto.cessAmount ?? 0);
    const totalTax = cgst.plus(sgst).plus(igst).plus(cess);

    const record = await this.prisma.gSTTransaction.upsert({
      where: {
        organizationId_sourceModule_sourceRecordId_direction: {
          organizationId,
          sourceModule: dto.sourceModule.trim(),
          sourceRecordId: dto.sourceRecordId.trim(),
          direction: dto.direction,
        },
      },
      create: {
        organizationId,
        branchId: dto.branchId ?? null,
        direction: dto.direction,
        sourceModule: dto.sourceModule.trim(),
        sourceRecordId: dto.sourceRecordId.trim(),
        documentNumber: dto.documentNumber.trim(),
        documentDate: parseDateOnly(dto.documentDate),
        partyGstin: dto.partyGstin?.trim() ?? null,
        isInterState: dto.isInterState ?? igst.gt(0),
        taxableAmount: toDecimal(dto.taxableAmount),
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        cessAmount: cess,
        totalTax,
      },
      update: {
        documentNumber: dto.documentNumber.trim(),
        documentDate: parseDateOnly(dto.documentDate),
        partyGstin: dto.partyGstin?.trim() ?? null,
        isInterState: dto.isInterState ?? igst.gt(0),
        taxableAmount: toDecimal(dto.taxableAmount),
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        cessAmount: cess,
        totalTax,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.gst.entry_recorded',
      entityType: 'GSTTransaction',
      entityId: record.id,
      metadata: {
        direction: record.direction,
        documentNumber: record.documentNumber,
        totalTax: toNum(record.totalTax),
      },
    });

    return {
      ...record,
      taxableAmount: toNum(record.taxableAmount),
      cgstAmount: toNum(record.cgstAmount),
      sgstAmount: toNum(record.sgstAmount),
      igstAmount: toNum(record.igstAmount),
      cessAmount: toNum(record.cessAmount),
      totalTax: toNum(record.totalTax),
    };
  }

  async getSummary(
    organizationId: string,
    filters?: { branchId?: string; fromDate?: string; toDate?: string },
  ) {
    const where: Prisma.GSTTransactionWhereInput = {
      organizationId,
      ...(filters?.branchId ? { branchId: filters.branchId } : {}),
      ...(filters?.fromDate || filters?.toDate
        ? {
            documentDate: {
              ...(filters.fromDate
                ? { gte: parseDateOnly(filters.fromDate) }
                : {}),
              ...(filters.toDate ? { lte: parseDateOnly(filters.toDate) } : {}),
            },
          }
        : {}),
    };

    const rows = await this.prisma.gSTTransaction.findMany({ where });

    const sumBuckets = (items: typeof rows) => {
      let taxable = new Prisma.Decimal(0);
      let cgst = new Prisma.Decimal(0);
      let sgst = new Prisma.Decimal(0);
      let igst = new Prisma.Decimal(0);
      let cess = new Prisma.Decimal(0);
      let totalTax = new Prisma.Decimal(0);
      for (const item of items) {
        taxable = taxable.plus(item.taxableAmount);
        cgst = cgst.plus(item.cgstAmount);
        sgst = sgst.plus(item.sgstAmount);
        igst = igst.plus(item.igstAmount);
        cess = cess.plus(item.cessAmount);
        totalTax = totalTax.plus(item.totalTax);
      }
      return {
        count: items.length,
        taxableAmount: toNum(taxable),
        cgstAmount: toNum(cgst),
        sgstAmount: toNum(sgst),
        igstAmount: toNum(igst),
        cessAmount: toNum(cess),
        totalTax: toNum(totalTax),
        _raw: { cgst, sgst, igst, cess, totalTax },
      };
    };

    const output = sumBuckets(rows.filter((r) => r.direction === 'OUTPUT'));
    const input = sumBuckets(rows.filter((r) => r.direction === 'INPUT'));

    const netCgst = output._raw.cgst.minus(input._raw.cgst);
    const netSgst = output._raw.sgst.minus(input._raw.sgst);
    const netIgst = output._raw.igst.minus(input._raw.igst);
    const netTotal = output._raw.totalTax.minus(input._raw.totalTax);

    return {
      output: {
        count: output.count,
        taxableAmount: output.taxableAmount,
        cgstAmount: output.cgstAmount,
        sgstAmount: output.sgstAmount,
        igstAmount: output.igstAmount,
        cessAmount: output.cessAmount,
        totalTax: output.totalTax,
      },
      input: {
        count: input.count,
        taxableAmount: input.taxableAmount,
        cgstAmount: input.cgstAmount,
        sgstAmount: input.sgstAmount,
        igstAmount: input.igstAmount,
        cessAmount: input.cessAmount,
        totalTax: input.totalTax,
      },
      netPayable: {
        cgstAmount: toNum(netCgst),
        sgstAmount: toNum(netSgst),
        igstAmount: toNum(netIgst),
        totalTax: toNum(netTotal),
      },
    };
  }
}
