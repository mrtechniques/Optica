import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CUSTOMER_CATEGORIES,
  CUSTOMER_GENDERS,
  createCustomerSchema,
  normalizeEmailAddress,
  normalizePhoneNumber,
} from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerActivityService } from './customer-activity.service';
import { CustomerDuplicateService } from './customer-duplicate.service';
import { CustomerNumberService } from './customer-number.service';
import {
  ExecuteCustomerImportDto,
  PreviewCustomerImportDto,
} from './dto/customer.dto';

export interface ParsedPreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  mapped: {
    firstName: string;
    lastName?: string;
    primaryPhone?: string;
    secondaryPhone?: string;
    email?: string;
    dateOfBirth?: string;
    gender?: (typeof CUSTOMER_GENDERS)[number];
    category: (typeof CUSTOMER_CATEGORIES)[number];
    source?: string;
    addressLine1?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  } | null;
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
  errors: string[];
  duplicateMatches: Array<{
    id?: string;
    customerNumber?: string;
    displayName: string;
    reasons: string[];
  }>;
}

const DEFAULT_HEADER_ALIASES: Record<string, string> = {
  firstname: 'firstName',
  first_name: 'firstName',
  'first name': 'firstName',
  name: 'firstName',
  lastname: 'lastName',
  last_name: 'lastName',
  'last name': 'lastName',
  phone: 'primaryPhone',
  mobile: 'primaryPhone',
  primaryphone: 'primaryPhone',
  primary_phone: 'primaryPhone',
  'primary phone': 'primaryPhone',
  secondaryphone: 'secondaryPhone',
  secondary_phone: 'secondaryPhone',
  'secondary phone': 'secondaryPhone',
  altphone: 'secondaryPhone',
  email: 'email',
  'email address': 'email',
  dob: 'dateOfBirth',
  dateofbirth: 'dateOfBirth',
  date_of_birth: 'dateOfBirth',
  gender: 'gender',
  category: 'category',
  source: 'source',
  addressline1: 'addressLine1',
  address_line1: 'addressLine1',
  address: 'addressLine1',
  city: 'city',
  state: 'state',
  pincode: 'postalCode',
  postalcode: 'postalCode',
  postal_code: 'postalCode',
  country: 'country',
};

export function parseCsvMatrix(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) {
    rows.push(row);
  }

  return rows;
}

@Injectable()
export class CustomerImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customerDuplicateService: CustomerDuplicateService,
    private readonly customerNumberService: CustomerNumberService,
    private readonly customerActivityService: CustomerActivityService,
    private readonly auditService: AuditService,
  ) {}

  async previewImport(
    context: FullTenantContext,
    dto: PreviewCustomerImportDto,
  ) {
    const matrix = parseCsvMatrix(dto.csvContent);
    if (matrix.length < 2) {
      throw new BadRequestException(
        'CSV must include a header row and at least one customer data row',
      );
    }

    const headers = matrix[0];
    const dataRows = matrix.slice(1, 1001);
    const seenPhones = new Map<string, number>();
    const seenEmails = new Map<string, number>();
    const previewRows: ParsedPreviewRow[] = [];

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const values = dataRows[idx];
      const rowNumber = idx + 2;
      const raw: Record<string, string> = {};
      const mappedRaw: Record<string, string> = {};

      headers.forEach((header, colIdx) => {
        const val = values[colIdx] ?? '';
        raw[header] = val;
        const explicitTarget = dto.columnMapping?.[header];
        const aliasTarget =
          explicitTarget || DEFAULT_HEADER_ALIASES[header.trim().toLowerCase()];
        if (aliasTarget && val) {
          mappedRaw[aliasTarget] = val;
        }
      });

      const categoryCandidate = (mappedRaw.category || 'REGULAR')
        .trim()
        .toUpperCase();
      const genderCandidate = mappedRaw.gender
        ? mappedRaw.gender.trim().toUpperCase()
        : undefined;

      const parsedValidation = createCustomerSchema.safeParse({
        firstName: mappedRaw.firstName || '',
        lastName: mappedRaw.lastName,
        primaryPhone: mappedRaw.primaryPhone,
        secondaryPhone: mappedRaw.secondaryPhone,
        email: mappedRaw.email,
        dateOfBirth: mappedRaw.dateOfBirth,
        gender:
          genderCandidate &&
          (CUSTOMER_GENDERS as readonly string[]).includes(genderCandidate)
            ? genderCandidate
            : undefined,
        category: (CUSTOMER_CATEGORIES as readonly string[]).includes(
          categoryCandidate,
        )
          ? categoryCandidate
          : 'REGULAR',
        source: mappedRaw.source || 'CSV_IMPORT',
        ...(mappedRaw.addressLine1 && mappedRaw.city
          ? {
              address: {
                addressLine1: mappedRaw.addressLine1,
                city: mappedRaw.city,
                state: mappedRaw.state,
                postalCode: mappedRaw.postalCode,
                country: mappedRaw.country || 'India',
              },
            }
          : {}),
      });

      const errors: string[] = [];
      if (
        mappedRaw.category &&
        !(CUSTOMER_CATEGORIES as readonly string[]).includes(categoryCandidate)
      ) {
        errors.push(`Unsupported category "${mappedRaw.category}"`);
      }

      if (!parsedValidation.success) {
        for (const issue of parsedValidation.error.issues) {
          errors.push(`${issue.path.join('.') || 'row'}: ${issue.message}`);
        }
      }

      if (!parsedValidation.success || errors.length > 0) {
        previewRows.push({
          rowNumber,
          raw,
          mapped: null,
          status: 'ERROR',
          errors,
          duplicateMatches: [],
        });
        continue;
      }

      const duplicateMatches: ParsedPreviewRow['duplicateMatches'] = [];
      const normPhone = normalizePhoneNumber(mappedRaw.primaryPhone);
      const normEmail = normalizeEmailAddress(mappedRaw.email);

      if (normPhone && seenPhones.has(normPhone)) {
        duplicateMatches.push({
          displayName: `CSV Row ${seenPhones.get(normPhone)}`,
          reasons: ['IN_FILE_PHONE_DUPLICATE'],
        });
      } else if (normPhone) {
        seenPhones.set(normPhone, rowNumber);
      }

      if (normEmail && seenEmails.has(normEmail)) {
        duplicateMatches.push({
          displayName: `CSV Row ${seenEmails.get(normEmail)}`,
          reasons: ['IN_FILE_EMAIL_DUPLICATE'],
        });
      } else if (normEmail) {
        seenEmails.set(normEmail, rowNumber);
      }

      const orgDuplicates =
        await this.customerDuplicateService.findPotentialDuplicates(
          context.organizationId,
          {
            firstName: mappedRaw.firstName,
            lastName: mappedRaw.lastName,
            primaryPhone: mappedRaw.primaryPhone,
            secondaryPhone: mappedRaw.secondaryPhone,
            email: mappedRaw.email,
          },
        );

      for (const m of orgDuplicates.matches) {
        if (m.hasExactContactMatch) {
          duplicateMatches.push({
            id: m.id,
            customerNumber: m.customerNumber,
            displayName: m.displayName,
            reasons: m.matchReasons,
          });
        }
      }

      const isDuplicate = duplicateMatches.length > 0;
      previewRows.push({
        rowNumber,
        raw,
        mapped: {
          firstName: parsedValidation.data.firstName,
          lastName: parsedValidation.data.lastName,
          primaryPhone: mappedRaw.primaryPhone,
          secondaryPhone: mappedRaw.secondaryPhone,
          email: mappedRaw.email,
          dateOfBirth: mappedRaw.dateOfBirth,
          gender: parsedValidation.data.gender,
          category: parsedValidation.data.category,
          source: parsedValidation.data.source || 'CSV_IMPORT',
          addressLine1: mappedRaw.addressLine1,
          city: mappedRaw.city,
          state: mappedRaw.state,
          postalCode: mappedRaw.postalCode,
          country: mappedRaw.country || 'India',
        },
        status: isDuplicate ? 'DUPLICATE' : 'VALID',
        errors: [],
        duplicateMatches,
      });
    }

    const validRows = previewRows.filter((r) => r.status === 'VALID').length;
    const duplicateRows = previewRows.filter(
      (r) => r.status === 'DUPLICATE',
    ).length;
    const errorRows = previewRows.filter((r) => r.status === 'ERROR').length;

    const job = await this.prisma.customerImportJob.create({
      data: {
        organizationId: context.organizationId,
        branchId: context.activeBranchId ?? null,
        createdById: context.userId,
        fileName: dto.fileName?.trim() || 'customers-import.csv',
        status: 'PREVIEW',
        totalRows: previewRows.length,
        validRows,
        duplicateRows,
        errorRows,
        columnMapping: dto.columnMapping ?? {},
        summary: {
          headers,
          validRows,
          duplicateRows,
          errorRows,
        },
        errorReport: previewRows
          .filter((r) => r.status === 'ERROR' || r.status === 'DUPLICATE')
          .map((r) => ({
            rowNumber: r.rowNumber,
            status: r.status,
            errors: r.errors,
            duplicateMatches: r.duplicateMatches,
          })),
        previewRows: previewRows as unknown as Prisma.InputJsonValue,
      },
    });

    if (dto.executeImmediately) {
      return this.executeImport(context, job.id, {
        skipDuplicates: true,
        defaultCategory: 'REGULAR',
        defaultSource: 'CSV_IMPORT',
      });
    }

    return {
      jobId: job.id,
      fileName: job.fileName,
      status: job.status,
      totalRows: job.totalRows,
      validRows: job.validRows,
      duplicateRows: job.duplicateRows,
      errorRows: job.errorRows,
      previewRows: previewRows.slice(0, 100),
    };
  }

  async executeImport(
    context: FullTenantContext,
    jobId: string,
    dto: ExecuteCustomerImportDto,
  ) {
    const job = await this.prisma.customerImportJob.findFirst({
      where: {
        id: jobId,
        organizationId: context.organizationId,
      },
    });
    if (!job) {
      throw new NotFoundException('Customer import job not found');
    }

    if (job.status !== 'PREVIEW') {
      throw new BadRequestException(
        `Import job is already in ${job.status} state`,
      );
    }

    const skipDuplicates = dto.skipDuplicates ?? true;
    const parsedRows = (job.previewRows as unknown as ParsedPreviewRow[]) || [];

    await this.prisma.customerImportJob.update({
      where: { id: job.id },
      data: { status: 'PROCESSING' },
    });

    let importedRows = 0;
    let skippedRows = 0;
    const runtimeErrors: Array<{ rowNumber: number; message: string }> = [];

    for (const row of parsedRows) {
      if (row.status === 'ERROR' || !row.mapped) {
        skippedRows += 1;
        continue;
      }
      if (row.status === 'DUPLICATE' && skipDuplicates) {
        skippedRows += 1;
        continue;
      }

      try {
        const mapped = row.mapped;
        await this.prisma.$transaction(async (tx) => {
          const customerNumber =
            await this.customerNumberService.allocateNextCustomerNumber(
              context.organizationId,
              tx,
            );
          const displayName = [mapped.firstName, mapped.lastName]
            .filter(Boolean)
            .join(' ')
            .trim();

          const created = await tx.customer.create({
            data: {
              organizationId: context.organizationId,
              customerNumber,
              firstName: mapped.firstName,
              lastName: mapped.lastName ?? null,
              displayName,
              primaryPhone: mapped.primaryPhone ?? null,
              normalizedPhone: normalizePhoneNumber(mapped.primaryPhone),
              secondaryPhone: mapped.secondaryPhone ?? null,
              normalizedSecondaryPhone: normalizePhoneNumber(
                mapped.secondaryPhone,
              ),
              email: mapped.email ?? null,
              normalizedEmail: normalizeEmailAddress(mapped.email),
              dateOfBirth: mapped.dateOfBirth
                ? new Date(mapped.dateOfBirth)
                : null,
              gender: mapped.gender ?? null,
              category: mapped.category || dto.defaultCategory || 'REGULAR',
              status: 'ACTIVE',
              source: mapped.source || dto.defaultSource || 'CSV_IMPORT',
              createdBranchId: context.activeBranchId ?? null,
              createdById: context.userId,
              updatedById: context.userId,
              ...(mapped.addressLine1 && mapped.city
                ? {
                    addresses: {
                      create: {
                        organizationId: context.organizationId,
                        addressType: 'HOME',
                        addressLine1: mapped.addressLine1,
                        city: mapped.city,
                        state: mapped.state ?? null,
                        postalCode: mapped.postalCode ?? null,
                        country: mapped.country || 'India',
                        isDefault: true,
                      },
                    },
                  }
                : {}),
              consent: {
                create: {
                  organizationId: context.organizationId,
                  smsTransactional: true,
                  emailTransactional: true,
                  whatsappTransactional: true,
                  smsMarketing: false,
                  emailMarketing: false,
                  whatsappMarketing: false,
                  marketingConsentStatus: 'NOT_GIVEN',
                  updatedById: context.userId,
                },
              },
            },
          });

          await this.customerActivityService.recordInteraction(
            {
              organizationId: context.organizationId,
              customerId: created.id,
              branchId: context.activeBranchId ?? null,
              actorUserId: context.userId,
              eventType: 'CUSTOMER_IMPORTED',
              title: 'Customer imported via CSV',
              summary: `Imported from ${job.fileName} (row ${row.rowNumber})`,
              referenceType: 'CustomerImportJob',
              referenceId: job.id,
            },
            tx,
          );
        });
        importedRows += 1;
      } catch (err) {
        runtimeErrors.push({
          rowNumber: row.rowNumber,
          message: err instanceof Error ? err.message : 'Failed to import row',
        });
        skippedRows += 1;
      }
    }

    const finalStatus =
      job.errorRows > 0 || runtimeErrors.length > 0
        ? 'COMPLETED_WITH_ERRORS'
        : 'COMPLETED';

    const updated = await this.prisma.customerImportJob.update({
      where: { id: job.id },
      data: {
        status: finalStatus,
        importedRows,
        skippedRows,
        completedAt: new Date(),
        summary: {
          totalRows: job.totalRows,
          validRows: job.validRows,
          duplicateRows: job.duplicateRows,
          errorRows: job.errorRows,
          importedRows,
          skippedRows,
          runtimeErrors,
        },
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMERS_IMPORT_COMPLETED',
      entityType: 'CustomerImportJob',
      entityId: updated.id,
      metadata: {
        fileName: updated.fileName,
        importedRows,
        skippedRows,
        errorRows: updated.errorRows,
      },
    });

    return {
      jobId: updated.id,
      fileName: updated.fileName,
      status: updated.status,
      totalRows: updated.totalRows,
      validRows: updated.validRows,
      duplicateRows: updated.duplicateRows,
      errorRows: updated.errorRows,
      importedRows: updated.importedRows,
      skippedRows: updated.skippedRows,
      completedAt: updated.completedAt,
      summary: updated.summary,
      errorReport: updated.errorReport,
    };
  }

  async getImportJob(context: FullTenantContext, jobId: string) {
    const job = await this.prisma.customerImportJob.findFirst({
      where: {
        id: jobId,
        organizationId: context.organizationId,
      },
    });
    if (!job) {
      throw new NotFoundException('Customer import job not found');
    }

    return {
      jobId: job.id,
      fileName: job.fileName,
      status: job.status,
      totalRows: job.totalRows,
      validRows: job.validRows,
      duplicateRows: job.duplicateRows,
      errorRows: job.errorRows,
      importedRows: job.importedRows,
      skippedRows: job.skippedRows,
      summary: job.summary,
      errorReport: job.errorReport,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    };
  }
}
