import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  normalizeEmailAddress,
  normalizePhoneNumber,
} from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { SearchCustomersQueryDto } from './dto/customer.dto';

@Injectable()
export class CustomerSearchService {
  constructor(private readonly prisma: PrismaService) {}

  buildWhereClause(
    organizationId: string,
    query: Pick<
      SearchCustomersQueryDto,
      | 'q'
      | 'status'
      | 'category'
      | 'source'
      | 'tagId'
      | 'createdFrom'
      | 'createdTo'
    >,
  ): Prisma.CustomerWhereInput {
    const statusFilter = query.status ?? 'ACTIVE';
    const where: Prisma.CustomerWhereInput = {
      organizationId,
      deletedAt: null,
      ...(statusFilter === 'ALL' ? {} : { status: statusFilter }),
      ...(query.category ? { category: query.category } : {}),
      ...(query.source?.trim()
        ? { source: { equals: query.source.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.tagId
        ? {
            tagAssignments: {
              some: {
                organizationId,
                tagId: query.tagId,
              },
            },
          }
        : {}),
    };

    if (query.createdFrom || query.createdTo) {
      where.createdAt = {
        ...(query.createdFrom ? { gte: new Date(query.createdFrom) } : {}),
        ...(query.createdTo
          ? { lte: new Date(`${query.createdTo.slice(0, 10)}T23:59:59.999Z`) }
          : {}),
      };
    }

    const rawQ = query.q?.trim();
    if (rawQ) {
      const normalizedPhone = normalizePhoneNumber(rawQ);
      const digitsOnly = rawQ.replace(/\D/g, '');
      const normalizedEmail = normalizeEmailAddress(rawQ);

      const orFilters: Prisma.CustomerWhereInput[] = [
        { displayName: { contains: rawQ, mode: 'insensitive' } },
        { firstName: { contains: rawQ, mode: 'insensitive' } },
        { lastName: { contains: rawQ, mode: 'insensitive' } },
        { customerNumber: { contains: rawQ, mode: 'insensitive' } },
        { email: { contains: rawQ, mode: 'insensitive' } },
        { primaryPhone: { contains: rawQ, mode: 'insensitive' } },
        { secondaryPhone: { contains: rawQ, mode: 'insensitive' } },
        { careOfName: { contains: rawQ, mode: 'insensitive' } },
        {
          primaryAccountHolder: {
            deletedAt: null,
            OR: [
              { displayName: { contains: rawQ, mode: 'insensitive' } },
              { firstName: { contains: rawQ, mode: 'insensitive' } },
              { lastName: { contains: rawQ, mode: 'insensitive' } },
            ],
          },
        },
        {
          relationshipsFrom: {
            some: {
              organizationId,
              relatedCustomer: {
                deletedAt: null,
                OR: [
                  { displayName: { contains: rawQ, mode: 'insensitive' } },
                  { firstName: { contains: rawQ, mode: 'insensitive' } },
                  { lastName: { contains: rawQ, mode: 'insensitive' } },
                ],
              },
            },
          },
        },
        {
          relationshipsTo: {
            some: {
              organizationId,
              customer: {
                deletedAt: null,
                OR: [
                  { displayName: { contains: rawQ, mode: 'insensitive' } },
                  { firstName: { contains: rawQ, mode: 'insensitive' } },
                  { lastName: { contains: rawQ, mode: 'insensitive' } },
                ],
              },
            },
          },
        },
      ];

      if (normalizedEmail) {
        orFilters.push(
          {
            normalizedEmail: { contains: normalizedEmail, mode: 'insensitive' },
          },
          {
            normalizedAlternativeEmail: {
              contains: normalizedEmail,
              mode: 'insensitive',
            },
          },
        );
      }

      if (normalizedPhone && digitsOnly.length >= 3) {
        orFilters.push(
          { normalizedPhone: { contains: normalizedPhone } },
          { normalizedSecondaryPhone: { contains: normalizedPhone } },
          {
            contacts: {
              some: {
                organizationId,
                normalizedValue: { contains: normalizedPhone },
              },
            },
          },
        );
      }

      where.OR = orFilters;
    }

    return where;
  }

  async searchCustomers(
    context: FullTenantContext,
    query: SearchCustomersQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'desc';

    const where = this.buildWhereClause(context.organizationId, query);

    const orderBy: Prisma.CustomerOrderByWithRelationInput[] =
      sortBy === 'lastInteractionAt'
        ? [
            { lastInteractionAt: { sort: sortOrder, nulls: 'last' } },
            { createdAt: 'desc' },
          ]
        : [{ [sortBy]: sortOrder }, { createdAt: 'desc' }];

    const [total, rows] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          organizationId: true,
          customerNumber: true,
          firstName: true,
          lastName: true,
          displayName: true,
          primaryPhone: true,
          secondaryPhone: true,
          email: true,
          category: true,
          customCategoryLabel: true,
          status: true,
          source: true,
          careOfName: true,
          primaryAccountHolderId: true,
          primaryAccountHolder: {
            select: { id: true, customerNumber: true, displayName: true },
          },
          createdBranchId: true,
          lastInteractionAt: true,
          createdAt: true,
          updatedAt: true,
          createdBranch: {
            select: { id: true, code: true, name: true },
          },
          _count: {
            select: {
              accountDependents: true,
              relationshipsFrom: true,
              relationshipsTo: true,
            },
          },
          relationshipsFrom: {
            take: 3,
            select: {
              relationshipType: true,
              relatedCustomer: {
                select: { id: true, customerNumber: true, displayName: true },
              },
            },
          },
          relationshipsTo: {
            take: 3,
            select: {
              relationshipType: true,
              customer: {
                select: { id: true, customerNumber: true, displayName: true },
              },
            },
          },
          tagAssignments: {
            select: {
              tag: {
                select: { id: true, name: true, slug: true, color: true },
              },
            },
          },
        },
      }),
    ]);

    const items = rows.map((row) => {
      const accountRole = row.primaryAccountHolderId
        ? 'FAMILY_MEMBER'
        : row._count.accountDependents > 0
          ? 'PRIMARY_ACCOUNT_HOLDER'
          : 'INDEPENDENT';

      const linkedFamilySummary = [
        ...row.relationshipsFrom.map((r) => ({
          id: r.relatedCustomer.id,
          customerNumber: r.relatedCustomer.customerNumber,
          displayName: r.relatedCustomer.displayName,
          relationshipType: r.relationshipType,
        })),
        ...row.relationshipsTo.map((r) => ({
          id: r.customer.id,
          customerNumber: r.customer.customerNumber,
          displayName: r.customer.displayName,
          relationshipType: r.relationshipType,
        })),
      ].slice(0, 4);

      return {
        id: row.id,
        organizationId: row.organizationId,
        customerNumber: row.customerNumber,
        firstName: row.firstName,
        lastName: row.lastName,
        displayName: row.displayName,
        primaryPhone: row.primaryPhone,
        secondaryPhone: row.secondaryPhone,
        email: row.email,
        category: row.category,
        customCategoryLabel: row.customCategoryLabel,
        status: row.status,
        source: row.source,
        careOfName: row.careOfName,
        primaryAccountHolderId: row.primaryAccountHolderId,
        primaryAccountHolder: row.primaryAccountHolder,
        accountRole,
        familyMemberCount:
          row._count.relationshipsFrom + row._count.relationshipsTo,
        linkedFamilySummary,
        createdBranch: row.createdBranch,
        lastInteractionAt: row.lastInteractionAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        tags: row.tagAssignments.map((ta) => ta.tag),
      };
    });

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
}
