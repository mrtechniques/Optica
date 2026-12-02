import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerCategory, CustomerGender, Prisma } from '@prisma/client';
import {
  CUSTOMER_CATEGORIES,
  CUSTOMER_GENDERS,
  normalizeEmailAddress,
  normalizePhoneNumber,
} from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerActivityService } from './customer-activity.service';
import { MergeCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomerMergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customerActivityService: CustomerActivityService,
    private readonly auditService: AuditService,
  ) {}

  async previewMerge(
    context: FullTenantContext,
    survivingCustomerId: string,
    sourceCustomerId: string,
  ) {
    if (survivingCustomerId === sourceCustomerId) {
      throw new BadRequestException('Cannot merge a customer into itself');
    }

    const [surviving, source] = await Promise.all([
      this.prisma.customer.findFirst({
        where: {
          id: survivingCustomerId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        include: {
          _count: {
            select: {
              addresses: true,
              contacts: true,
              notes: true,
              interactions: true,
              tagAssignments: true,
            },
          },
        },
      }),
      this.prisma.customer.findFirst({
        where: {
          id: sourceCustomerId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        include: {
          _count: {
            select: {
              addresses: true,
              contacts: true,
              notes: true,
              interactions: true,
              tagAssignments: true,
            },
          },
        },
      }),
    ]);

    if (!surviving || !source) {
      throw new NotFoundException('One or both customers were not found');
    }

    if (surviving.status === 'MERGED' || source.status === 'MERGED') {
      throw new ConflictException(
        'Merged customer records cannot be merged again',
      );
    }

    const fieldCandidates = [
      'firstName',
      'lastName',
      'displayName',
      'primaryPhone',
      'secondaryPhone',
      'email',
      'alternativeEmail',
      'category',
      'source',
    ] as const;

    const conflicts = fieldCandidates
      .filter((key) => surviving[key] !== source[key])
      .map((key) => ({
        field: key,
        survivingValue: surviving[key],
        sourceValue: source[key],
      }));

    return {
      surviving,
      source,
      conflicts,
    };
  }

  async mergeCustomers(
    context: FullTenantContext,
    survivingCustomerId: string,
    dto: MergeCustomerDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    if (!dto.confirm) {
      throw new BadRequestException(
        'Explicit user confirmation (confirm=true) is required to merge customers',
      );
    }

    const { surviving, source } = await this.previewMerge(
      context,
      survivingCustomerId,
      dto.sourceCustomerId,
    );

    const retained = dto.retainedFields ?? {};
    const nextFirstName =
      typeof retained.firstName === 'string' && retained.firstName.trim()
        ? retained.firstName.trim()
        : surviving.firstName;
    const nextLastName =
      retained.lastName === null
        ? null
        : typeof retained.lastName === 'string'
          ? retained.lastName.trim() || null
          : surviving.lastName;
    const nextDisplayName =
      typeof retained.displayName === 'string' && retained.displayName.trim()
        ? retained.displayName.trim()
        : [nextFirstName, nextLastName].filter(Boolean).join(' ').trim();

    const nextPrimaryPhone =
      retained.primaryPhone === null
        ? null
        : typeof retained.primaryPhone === 'string'
          ? retained.primaryPhone.trim() || null
          : (surviving.primaryPhone ?? source.primaryPhone);
    const nextSecondaryPhone =
      retained.secondaryPhone === null
        ? null
        : typeof retained.secondaryPhone === 'string'
          ? retained.secondaryPhone.trim() || null
          : (surviving.secondaryPhone ?? source.secondaryPhone);
    const nextEmail =
      retained.email === null
        ? null
        : typeof retained.email === 'string'
          ? retained.email.trim().toLowerCase() || null
          : (surviving.email ?? source.email);
    const nextAlternativeEmail =
      retained.alternativeEmail === null
        ? null
        : typeof retained.alternativeEmail === 'string'
          ? retained.alternativeEmail.trim().toLowerCase() || null
          : (surviving.alternativeEmail ?? source.alternativeEmail);

    const nextCategory: CustomerCategory =
      typeof retained.category === 'string' &&
      (CUSTOMER_CATEGORIES as readonly string[]).includes(retained.category)
        ? (retained.category as CustomerCategory)
        : surviving.category;
    const nextGender: CustomerGender | null =
      retained.gender === null
        ? null
        : typeof retained.gender === 'string' &&
            (CUSTOMER_GENDERS as readonly string[]).includes(retained.gender)
          ? (retained.gender as CustomerGender)
          : (surviving.gender ?? source.gender);
    const nextSource =
      typeof retained.source === 'string'
        ? retained.source.trim() || null
        : (surviving.source ?? source.source);

    const now = new Date();

    const updatedSurvivor = await this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.updateMany({
        where: {
          organizationId: context.organizationId,
          customerId: source.id,
        },
        data: {
          customerId: surviving.id,
          isDefault: false,
        },
      });

      await tx.customerContact.updateMany({
        where: {
          organizationId: context.organizationId,
          customerId: source.id,
        },
        data: {
          customerId: surviving.id,
          isPrimary: false,
        },
      });

      await tx.customerNote.updateMany({
        where: {
          organizationId: context.organizationId,
          customerId: source.id,
        },
        data: { customerId: surviving.id },
      });

      await tx.customerInteraction.updateMany({
        where: {
          organizationId: context.organizationId,
          customerId: source.id,
        },
        data: { customerId: surviving.id },
      });

      await tx.customerConsentHistory.updateMany({
        where: {
          organizationId: context.organizationId,
          customerId: source.id,
        },
        data: { customerId: surviving.id },
      });

      const existingSurvivorTags = await tx.customerTagAssignment.findMany({
        where: { customerId: surviving.id },
        select: { tagId: true },
      });
      const existingTagIds = new Set(existingSurvivorTags.map((t) => t.tagId));

      const sourceTags = await tx.customerTagAssignment.findMany({
        where: { customerId: source.id },
      });

      for (const st of sourceTags) {
        if (!existingTagIds.has(st.tagId)) {
          await tx.customerTagAssignment.update({
            where: { id: st.id },
            data: { customerId: surviving.id },
          });
        } else {
          await tx.customerTagAssignment.delete({ where: { id: st.id } });
        }
      }

      // Safely transfer primary account dependents from source to survivor
      await tx.customer.updateMany({
        where: {
          organizationId: context.organizationId,
          primaryAccountHolderId: source.id,
          id: { not: surviving.id },
        },
        data: { primaryAccountHolderId: surviving.id },
      });

      // Safely transfer or deduplicate family relationships involving source
      const sourceRelationships = await tx.customerRelationship.findMany({
        where: {
          organizationId: context.organizationId,
          OR: [{ customerId: source.id }, { relatedCustomerId: source.id }],
        },
      });

      for (const rel of sourceRelationships) {
        const nextCustomerId =
          rel.customerId === source.id ? surviving.id : rel.customerId;
        const nextRelatedId =
          rel.relatedCustomerId === source.id
            ? surviving.id
            : rel.relatedCustomerId;

        if (nextCustomerId === nextRelatedId) {
          await tx.customerRelationship.delete({ where: { id: rel.id } });
          continue;
        }

        const duplicateRel = await tx.customerRelationship.findUnique({
          where: {
            organizationId_customerId_relatedCustomerId_relationshipType: {
              organizationId: context.organizationId,
              customerId: nextCustomerId,
              relatedCustomerId: nextRelatedId,
              relationshipType: rel.relationshipType,
            },
          },
        });

        if (duplicateRel && duplicateRel.id !== rel.id) {
          await tx.customerRelationship.delete({ where: { id: rel.id } });
        } else {
          await tx.customerRelationship.update({
            where: { id: rel.id },
            data: {
              customerId: nextCustomerId,
              relatedCustomerId: nextRelatedId,
            },
          });
        }
      }

      const survivor = await tx.customer.update({
        where: { id: surviving.id },
        data: {
          firstName: nextFirstName,
          lastName: nextLastName,
          displayName: nextDisplayName,
          primaryPhone: nextPrimaryPhone,
          normalizedPhone: normalizePhoneNumber(nextPrimaryPhone),
          secondaryPhone: nextSecondaryPhone,
          normalizedSecondaryPhone: normalizePhoneNumber(nextSecondaryPhone),
          email: nextEmail,
          normalizedEmail: normalizeEmailAddress(nextEmail),
          alternativeEmail: nextAlternativeEmail,
          normalizedAlternativeEmail:
            normalizeEmailAddress(nextAlternativeEmail),
          category: nextCategory,
          gender: nextGender,
          source: nextSource,
          updatedById: context.userId,
        },
      });

      await tx.customer.update({
        where: { id: source.id },
        data: {
          status: 'MERGED',
          mergedIntoCustomerId: surviving.id,
          mergedAt: now,
          mergedById: context.userId,
          updatedById: context.userId,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: surviving.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'CUSTOMER_MERGED',
          title: `Merged customer ${source.customerNumber} (${source.displayName})`,
          summary:
            dto.reason?.trim() || 'Duplicate customer profile safely merged',
          referenceType: 'Customer',
          referenceId: source.id,
          metadata: {
            mergedCustomerId: source.id,
            mergedCustomerNumber: source.customerNumber,
          } as Prisma.InputJsonValue as Record<string, unknown>,
        },
        tx,
      );

      return survivor;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_MERGED',
      entityType: 'Customer',
      entityId: surviving.id,
      metadata: {
        survivingCustomerId: surviving.id,
        survivingCustomerNumber: surviving.customerNumber,
        sourceCustomerId: source.id,
        sourceCustomerNumber: source.customerNumber,
        reason: dto.reason?.trim() || null,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return {
      survivingCustomer: updatedSurvivor,
      mergedCustomerId: source.id,
      mergedCustomerNumber: source.customerNumber,
      mergedAt: now,
    };
  }
}
