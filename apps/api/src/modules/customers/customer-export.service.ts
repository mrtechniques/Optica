import { Injectable } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerSearchService } from './customer-search.service';
import { SearchCustomersQueryDto } from './dto/customer.dto';

const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

export function sanitizeCsvCell(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '""';
  }
  let text = String(value);
  if (FORMULA_PREFIX_REGEX.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

@Injectable()
export class CustomerExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customerSearchService: CustomerSearchService,
    private readonly auditService: AuditService,
  ) {}

  async exportCustomersCsv(
    context: FullTenantContext,
    query: SearchCustomersQueryDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const where = this.customerSearchService.buildWhereClause(
      context.organizationId,
      query,
    );

    const customers = await this.prisma.customer.findMany({
      where,
      take: 5000,
      orderBy: { createdAt: 'desc' },
      select: {
        customerNumber: true,
        firstName: true,
        lastName: true,
        displayName: true,
        primaryPhone: true,
        secondaryPhone: true,
        email: true,
        category: true,
        status: true,
        source: true,
        createdAt: true,
        createdBranch: { select: { code: true, name: true } },
        consent: {
          select: {
            marketingConsentStatus: true,
            smsMarketing: true,
            emailMarketing: true,
            whatsappMarketing: true,
          },
        },
      },
    });

    const headers = [
      'Customer Number',
      'First Name',
      'Last Name',
      'Display Name',
      'Primary Phone',
      'Secondary Phone',
      'Email',
      'Category',
      'Status',
      'Source',
      'Origin Branch',
      'Marketing Consent',
      'Registered At',
    ];

    const lines = [headers.map((h) => sanitizeCsvCell(h)).join(',')];

    for (const c of customers) {
      const row = [
        c.customerNumber,
        c.firstName,
        c.lastName ?? '',
        c.displayName,
        c.primaryPhone ?? '',
        c.secondaryPhone ?? '',
        c.email ?? '',
        c.category,
        c.status,
        c.source ?? '',
        c.createdBranch?.name ?? '',
        c.consent?.marketingConsentStatus ?? 'NOT_GIVEN',
        c.createdAt.toISOString(),
      ];
      lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(','));
    }

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMERS_EXPORTED',
      entityType: 'CustomerExport',
      metadata: {
        rowCount: customers.length,
        statusFilter: query.status ?? 'ACTIVE',
        categoryFilter: query.category ?? null,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      fileName: `optica-customers-${dateStamp}.csv`,
      rowCount: customers.length,
      csvContent: lines.join('\r\n'),
    };
  }
}
