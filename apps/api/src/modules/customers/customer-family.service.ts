import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerRelationshipType } from '@prisma/client';
import {
  CUSTOMER_RELATIONSHIP_LABELS,
  getInverseRelationshipLabel,
  normalizeEmailAddress,
  normalizePhoneNumber,
} from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CustomerActivityService } from './customer-activity.service';
import { CustomerNumberService } from './customer-number.service';
import {
  LinkFamilyMemberDto,
  RegisterFamilyMemberDto,
  UpdatePrimaryAccountHolderDto,
} from './dto/customer.dto';

const SAFE_MEMBER_SELECT = {
  id: true,
  customerNumber: true,
  firstName: true,
  lastName: true,
  displayName: true,
  primaryPhone: true,
  gender: true,
  dateOfBirth: true,
  category: true,
  status: true,
  careOfName: true,
  primaryAccountHolderId: true,
} as const;

const INVERSE_EQUIVALENTS: Record<string, string[]> = {
  FATHER: ['SON', 'DAUGHTER'],
  MOTHER: ['SON', 'DAUGHTER'],
  SON: ['FATHER', 'MOTHER'],
  DAUGHTER: ['FATHER', 'MOTHER'],
  HUSBAND: ['WIFE'],
  WIFE: ['HUSBAND'],
  BROTHER: ['BROTHER', 'SISTER'],
  SISTER: ['BROTHER', 'SISTER'],
  GUARDIAN: ['DEPENDENT'],
  DEPENDENT: ['GUARDIAN'],
  OTHER: ['OTHER'],
};

@Injectable()
export class CustomerFamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customerNumberService: CustomerNumberService,
    private readonly customerActivityService: CustomerActivityService,
    private readonly auditService: AuditService,
  ) {}

  private async ensureOrgCustomer(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId,
        deletedAt: null,
      },
      include: {
        primaryAccountHolder: { select: SAFE_MEMBER_SELECT },
        _count: { select: { accountDependents: true } },
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }
    return customer;
  }

  private async validatePrimaryHolderAssignment(
    organizationId: string,
    customerId: string,
    targetHolderId: string | null,
  ) {
    if (!targetHolderId) {
      return null;
    }
    if (targetHolderId === customerId) {
      throw new BadRequestException(
        'A customer cannot be their own primary account holder',
      );
    }

    const holder = await this.prisma.customer.findFirst({
      where: {
        id: targetHolderId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        displayName: true,
        status: true,
        primaryAccountHolderId: true,
      },
    });

    if (!holder) {
      throw new NotFoundException(
        'Primary account holder not found in organization',
      );
    }
    if (holder.status === 'MERGED') {
      throw new ConflictException(
        'Cannot link to a merged customer account holder',
      );
    }
    if (holder.primaryAccountHolderId) {
      throw new BadRequestException(
        'Target customer already belongs to another primary account holder',
      );
    }

    const customerDependentsCount = await this.prisma.customer.count({
      where: {
        organizationId,
        primaryAccountHolderId: customerId,
        deletedAt: null,
      },
    });
    if (customerDependentsCount > 0) {
      throw new BadRequestException(
        'Customer already holds linked family dependents and cannot be nested under another account holder',
      );
    }

    return holder;
  }

  async getFamilyOverview(context: FullTenantContext, customerId: string) {
    const customer = await this.ensureOrgCustomer(
      context.organizationId,
      customerId,
    );

    const [accountDependents, outgoing, incoming] = await Promise.all([
      this.prisma.customer.findMany({
        where: {
          organizationId: context.organizationId,
          primaryAccountHolderId: customerId,
          deletedAt: null,
          status: { not: 'MERGED' },
        },
        orderBy: { createdAt: 'asc' },
        select: SAFE_MEMBER_SELECT,
      }),
      this.prisma.customerRelationship.findMany({
        where: {
          organizationId: context.organizationId,
          customerId,
          relatedCustomer: { deletedAt: null },
        },
        orderBy: { createdAt: 'asc' },
        include: {
          relatedCustomer: { select: SAFE_MEMBER_SELECT },
        },
      }),
      this.prisma.customerRelationship.findMany({
        where: {
          organizationId: context.organizationId,
          relatedCustomerId: customerId,
          customer: { deletedAt: null },
        },
        orderBy: { createdAt: 'asc' },
        include: {
          customer: { select: SAFE_MEMBER_SELECT },
        },
      }),
    ]);

    const accountRole = customer.primaryAccountHolderId
      ? 'FAMILY_MEMBER'
      : accountDependents.length > 0
        ? 'PRIMARY_ACCOUNT_HOLDER'
        : 'INDEPENDENT';

    const relationships = [
      ...outgoing.map((r) => ({
        relationshipId: r.id,
        direction: 'OUTGOING' as const,
        relationshipType: r.relationshipType,
        displayRelationship:
          r.relationshipType === 'OTHER' && r.relationshipDescription
            ? r.relationshipDescription
            : CUSTOMER_RELATIONSHIP_LABELS[r.relationshipType],
        relationshipDescription: r.relationshipDescription,
        isPrimaryContact: r.isPrimaryContact,
        isAuthorizedRepresentative: r.isAuthorizedRepresentative,
        createdAt: r.createdAt,
        member: r.relatedCustomer,
      })),
      ...incoming.map((r) => ({
        relationshipId: r.id,
        direction: 'INCOMING' as const,
        relationshipType: r.relationshipType,
        displayRelationship: getInverseRelationshipLabel(
          r.relationshipType,
          r.customer.gender,
        ),
        relationshipDescription: r.relationshipDescription,
        isPrimaryContact: r.isPrimaryContact,
        isAuthorizedRepresentative: r.isAuthorizedRepresentative,
        createdAt: r.createdAt,
        member: r.customer,
      })),
    ];

    return {
      customerId: customer.id,
      customerNumber: customer.customerNumber,
      displayName: customer.displayName,
      accountRole,
      careOfName: customer.careOfName,
      primaryAccountHolder: customer.primaryAccountHolder,
      accountDependents,
      relationships,
    };
  }

  async linkExistingFamilyMember(
    context: FullTenantContext,
    customerId: string,
    dto: LinkFamilyMemberDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    if (customerId === dto.relatedCustomerId) {
      throw new BadRequestException('Cannot link a customer to themselves');
    }

    if (
      dto.relationshipType === 'OTHER' &&
      !dto.relationshipDescription?.trim()
    ) {
      throw new BadRequestException(
        'relationshipDescription is required when relationshipType is OTHER',
      );
    }

    const [source, target] = await Promise.all([
      this.ensureOrgCustomer(context.organizationId, customerId),
      this.ensureOrgCustomer(context.organizationId, dto.relatedCustomerId),
    ]);

    if (source.status === 'MERGED' || target.status === 'MERGED') {
      throw new ConflictException('Cannot link merged customer records');
    }

    const inverseCandidates = (INVERSE_EQUIVALENTS[dto.relationshipType] ??
      []) as CustomerRelationshipType[];

    const existingDuplicate = await this.prisma.customerRelationship.findFirst({
      where: {
        organizationId: context.organizationId,
        OR: [
          {
            customerId,
            relatedCustomerId: dto.relatedCustomerId,
            relationshipType: dto.relationshipType,
          },
          ...(inverseCandidates.length > 0
            ? [
                {
                  customerId: dto.relatedCustomerId,
                  relatedCustomerId: customerId,
                  relationshipType: { in: inverseCandidates },
                },
              ]
            : []),
        ],
      },
    });

    if (existingDuplicate) {
      throw new ConflictException(
        'This family relationship already exists between these customers',
      );
    }

    if (dto.linkAsPrimaryAccountDependent) {
      await this.validatePrimaryHolderAssignment(
        context.organizationId,
        dto.relatedCustomerId,
        customerId,
      );
    }

    const relationship = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customerRelationship.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          relatedCustomerId: dto.relatedCustomerId,
          relationshipType: dto.relationshipType,
          relationshipDescription: dto.relationshipDescription?.trim() || null,
          isPrimaryContact: dto.isPrimaryContact ?? false,
          isAuthorizedRepresentative: dto.isAuthorizedRepresentative ?? false,
          branchId: context.activeBranchId ?? null,
          createdById: context.userId,
        },
        include: {
          relatedCustomer: { select: SAFE_MEMBER_SELECT },
        },
      });

      if (dto.linkAsPrimaryAccountDependent) {
        await tx.customer.update({
          where: { id: target.id },
          data: {
            primaryAccountHolderId: source.id,
            ...(target.careOfName ? {} : { careOfName: source.displayName }),
            updatedById: context.userId,
          },
        });
      }

      const relLabel =
        dto.relationshipType === 'OTHER' && dto.relationshipDescription
          ? dto.relationshipDescription.trim()
          : CUSTOMER_RELATIONSHIP_LABELS[dto.relationshipType];

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: source.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'FAMILY_MEMBER_LINKED',
          title: `Linked family member: ${target.displayName} (${relLabel})`,
          referenceType: 'CustomerRelationship',
          referenceId: created.id,
        },
        tx,
      );

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: target.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'FAMILY_MEMBER_LINKED',
          title: `Linked with ${source.displayName}`,
          referenceType: 'CustomerRelationship',
          referenceId: created.id,
        },
        tx,
      );

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_FAMILY_LINKED',
      entityType: 'CustomerRelationship',
      entityId: relationship.id,
      metadata: {
        customerId,
        relatedCustomerId: dto.relatedCustomerId,
        relationshipType: dto.relationshipType,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return relationship;
  }

  async registerFamilyMember(
    context: FullTenantContext,
    customerId: string,
    dto: RegisterFamilyMemberDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    if (
      dto.relationshipType === 'OTHER' &&
      !dto.relationshipDescription?.trim()
    ) {
      throw new BadRequestException(
        'relationshipDescription is required when relationshipType is OTHER',
      );
    }

    const anchorCustomer = await this.ensureOrgCustomer(
      context.organizationId,
      customerId,
    );
    if (anchorCustomer.status === 'MERGED') {
      throw new ConflictException(
        'Cannot register family member under a merged customer',
      );
    }

    const setDependent = dto.setAsPrimaryAccountDependent ?? true;
    const targetPrimaryHolderId = setDependent
      ? (anchorCustomer.primaryAccountHolderId ?? anchorCustomer.id)
      : null;

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName?.trim() || null;
    const displayName = [firstName, lastName].filter(Boolean).join(' ').trim();
    const careOfName =
      dto.careOfName?.trim() ||
      (setDependent ? anchorCustomer.displayName : null);

    const result = await this.prisma.$transaction(async (tx) => {
      const customerNumber =
        await this.customerNumberService.allocateNextCustomerNumber(
          context.organizationId,
          tx,
        );

      const newMember = await tx.customer.create({
        data: {
          organizationId: context.organizationId,
          customerNumber,
          firstName,
          lastName,
          displayName,
          primaryPhone: dto.primaryPhone?.trim() || null,
          normalizedPhone: normalizePhoneNumber(dto.primaryPhone),
          email: dto.email?.trim().toLowerCase() || null,
          normalizedEmail: normalizeEmailAddress(dto.email),
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          gender: dto.gender ?? null,
          category: dto.category ?? 'FAMILY',
          status: 'ACTIVE',
          source: anchorCustomer.source ?? 'WALK_IN',
          careOfName,
          primaryAccountHolderId: targetPrimaryHolderId,
          createdBranchId: context.activeBranchId ?? null,
          createdById: context.userId,
          updatedById: context.userId,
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
        select: SAFE_MEMBER_SELECT,
      });

      const relationship = await tx.customerRelationship.create({
        data: {
          organizationId: context.organizationId,
          customerId: anchorCustomer.id,
          relatedCustomerId: newMember.id,
          relationshipType: dto.relationshipType,
          relationshipDescription: dto.relationshipDescription?.trim() || null,
          isPrimaryContact: dto.isPrimaryContact ?? false,
          isAuthorizedRepresentative: dto.isAuthorizedRepresentative ?? false,
          branchId: context.activeBranchId ?? null,
          createdById: context.userId,
        },
      });

      const relLabel =
        dto.relationshipType === 'OTHER' && dto.relationshipDescription
          ? dto.relationshipDescription.trim()
          : CUSTOMER_RELATIONSHIP_LABELS[dto.relationshipType];

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: newMember.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'CUSTOMER_REGISTERED',
          title: `Registered as family member (${relLabel} of ${anchorCustomer.displayName})`,
          summary: `${newMember.displayName} (${newMember.customerNumber})`,
          referenceType: 'Customer',
          referenceId: newMember.id,
        },
        tx,
      );

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: anchorCustomer.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'FAMILY_MEMBER_LINKED',
          title: `Registered & linked family member: ${newMember.displayName} (${relLabel})`,
          referenceType: 'CustomerRelationship',
          referenceId: relationship.id,
        },
        tx,
      );

      return { member: newMember, relationship };
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_FAMILY_MEMBER_REGISTERED',
      entityType: 'Customer',
      entityId: result.member.id,
      metadata: {
        anchorCustomerId: anchorCustomer.id,
        newCustomerNumber: result.member.customerNumber,
        relationshipType: dto.relationshipType,
        primaryAccountHolderId: targetPrimaryHolderId,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return result;
  }

  async updatePrimaryAccountHolder(
    context: FullTenantContext,
    customerId: string,
    dto: UpdatePrimaryAccountHolderDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const existing = await this.ensureOrgCustomer(
      context.organizationId,
      customerId,
    );
    if (existing.status === 'MERGED') {
      throw new ConflictException(
        'Cannot update primary account holder on a merged customer',
      );
    }

    const nextHolderId = dto.primaryAccountHolderId ?? null;
    const holder = await this.validatePrimaryHolderAssignment(
      context.organizationId,
      customerId,
      nextHolderId,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.customer.update({
        where: { id: customerId },
        data: {
          primaryAccountHolderId: nextHolderId,
          ...(dto.careOfName !== undefined
            ? { careOfName: dto.careOfName?.trim() || null }
            : {}),
          updatedById: context.userId,
        },
        select: SAFE_MEMBER_SELECT,
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'PRIMARY_ACCOUNT_CHANGED',
          title: holder
            ? `Primary account holder set to ${holder.displayName}`
            : 'Converted to independent account holder',
          summary: dto.reason?.trim() || null,
          referenceType: 'Customer',
          referenceId: holder?.id ?? customerId,
        },
        tx,
      );

      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_PRIMARY_HOLDER_UPDATED',
      entityType: 'Customer',
      entityId: customerId,
      metadata: {
        previousHolderId: existing.primaryAccountHolderId,
        newHolderId: nextHolderId,
        reason: dto.reason?.trim() || null,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }

  async removeRelationship(
    context: FullTenantContext,
    customerId: string,
    relationshipId: string,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const relationship = await this.prisma.customerRelationship.findFirst({
      where: {
        id: relationshipId,
        organizationId: context.organizationId,
        OR: [{ customerId }, { relatedCustomerId: customerId }],
      },
      include: {
        customer: { select: { id: true, displayName: true } },
        relatedCustomer: { select: { id: true, displayName: true } },
      },
    });

    if (!relationship) {
      throw new NotFoundException('Family relationship not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.customerRelationship.delete({ where: { id: relationshipId } });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: relationship.customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'FAMILY_RELATIONSHIP_REMOVED',
          title: `Removed family relationship with ${relationship.relatedCustomer.displayName}`,
          referenceType: 'CustomerRelationship',
          referenceId: relationshipId,
        },
        tx,
      );

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: relationship.relatedCustomerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'FAMILY_RELATIONSHIP_REMOVED',
          title: `Removed family relationship with ${relationship.customer.displayName}`,
          referenceType: 'CustomerRelationship',
          referenceId: relationshipId,
        },
        tx,
      );
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_FAMILY_REMOVED',
      entityType: 'CustomerRelationship',
      entityId: relationshipId,
      metadata: {
        customerId: relationship.customerId,
        relatedCustomerId: relationship.relatedCustomerId,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return { removed: true, relationshipId };
  }
}
