import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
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
import { CustomerDuplicateService } from './customer-duplicate.service';
import { CustomerNumberService } from './customer-number.service';
import {
  AssignCustomerTagDto,
  CreateCustomerDto,
  CreateCustomerTagDto,
  CustomerAddressDto,
  CustomerContactDto,
  UpdateCustomerAddressDto,
  UpdateCustomerConsentDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
} from './dto/customer.dto';

function normalizeTagSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customerNumberService: CustomerNumberService,
    private readonly customerDuplicateService: CustomerDuplicateService,
    private readonly customerActivityService: CustomerActivityService,
    private readonly auditService: AuditService,
  ) {}

  private normalizeContactValue(
    contactType: CustomerContactDto['contactType'],
    value: string,
  ): string {
    if (contactType === 'EMAIL') {
      return normalizeEmailAddress(value) ?? value.trim().toLowerCase();
    }
    return normalizePhoneNumber(value) ?? value.trim();
  }

  private async ensureCustomerExists(
    organizationId: string,
    customerId: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId,
        deletedAt: null,
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }
    return customer;
  }

  async createCustomer(
    context: FullTenantContext,
    dto: CreateCustomerDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const firstName = dto.firstName.trim();
    const lastName = dto.lastName?.trim() || null;
    const displayName =
      dto.displayName?.trim() ||
      [firstName, lastName].filter(Boolean).join(' ').trim();

    const duplicateResult =
      await this.customerDuplicateService.findPotentialDuplicates(
        context.organizationId,
        {
          firstName,
          lastName: lastName ?? undefined,
          primaryPhone: dto.primaryPhone,
          secondaryPhone: dto.secondaryPhone,
          email: dto.email,
          alternativeEmail: dto.alternativeEmail,
        },
      );

    if (
      dto.blockIfDuplicate &&
      !dto.confirmDuplicate &&
      duplicateResult.hasExactContactMatch
    ) {
      throw new ConflictException({
        message: 'Potential duplicate customer detected',
        code: 'CUSTOMER_POTENTIAL_DUPLICATE',
        matches: duplicateResult.matches,
      });
    }

    if (dto.primaryAccountHolderId) {
      const holder = await this.prisma.customer.findFirst({
        where: {
          id: dto.primaryAccountHolderId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        select: { id: true, status: true, primaryAccountHolderId: true },
      });
      if (!holder) {
        throw new NotFoundException(
          'Primary account holder not found in organization',
        );
      }
      if (holder.status === 'MERGED') {
        throw new ConflictException('Primary account holder is merged');
      }
      if (holder.primaryAccountHolderId) {
        throw new BadRequestException(
          'Selected customer already depends on another primary account holder',
        );
      }
    }

    const marketingOptIn = Boolean(
      dto.consents?.smsMarketing ||
      dto.consents?.emailMarketing ||
      dto.consents?.whatsappMarketing,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const customerNumber =
        await this.customerNumberService.allocateNextCustomerNumber(
          context.organizationId,
          tx,
        );

      const customer = await tx.customer.create({
        data: {
          organizationId: context.organizationId,
          customerNumber,
          firstName,
          lastName,
          displayName,
          primaryPhone: dto.primaryPhone?.trim() || null,
          normalizedPhone: normalizePhoneNumber(dto.primaryPhone),
          secondaryPhone: dto.secondaryPhone?.trim() || null,
          normalizedSecondaryPhone: normalizePhoneNumber(dto.secondaryPhone),
          email: dto.email?.trim().toLowerCase() || null,
          normalizedEmail: normalizeEmailAddress(dto.email),
          alternativeEmail: dto.alternativeEmail?.trim().toLowerCase() || null,
          normalizedAlternativeEmail: normalizeEmailAddress(
            dto.alternativeEmail,
          ),
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          gender: dto.gender ?? null,
          category: dto.category ?? 'REGULAR',
          customCategoryLabel: dto.customCategoryLabel?.trim() || null,
          status: 'ACTIVE',
          source: dto.source?.trim() || 'WALK_IN',
          careOfName: dto.careOfName?.trim() || null,
          primaryAccountHolderId: dto.primaryAccountHolderId ?? null,
          createdBranchId: context.activeBranchId ?? null,
          createdById: context.userId,
          updatedById: context.userId,
          ...(dto.address
            ? {
                addresses: {
                  create: {
                    organizationId: context.organizationId,
                    addressType: dto.address.addressType ?? 'HOME',
                    addressLine1: dto.address.addressLine1.trim(),
                    addressLine2: dto.address.addressLine2?.trim() || null,
                    city: dto.address.city.trim(),
                    district: dto.address.district?.trim() || null,
                    state: dto.address.state?.trim() || null,
                    postalCode: dto.address.postalCode?.trim() || null,
                    country: dto.address.country?.trim() || 'India',
                    isDefault: true,
                  },
                },
              }
            : {}),
          ...(dto.contacts?.length
            ? {
                contacts: {
                  create: dto.contacts.map((c) => ({
                    organizationId: context.organizationId,
                    contactType: c.contactType,
                    label: c.label?.trim() || null,
                    value: c.value.trim(),
                    normalizedValue: this.normalizeContactValue(
                      c.contactType,
                      c.value,
                    ),
                    isPrimary: c.isPrimary ?? false,
                  })),
                },
              }
            : {}),
          consent: {
            create: {
              organizationId: context.organizationId,
              smsTransactional: dto.consents?.smsTransactional ?? true,
              emailTransactional: dto.consents?.emailTransactional ?? true,
              whatsappTransactional:
                dto.consents?.whatsappTransactional ?? true,
              smsMarketing: dto.consents?.smsMarketing ?? false,
              emailMarketing: dto.consents?.emailMarketing ?? false,
              whatsappMarketing: dto.consents?.whatsappMarketing ?? false,
              marketingConsentStatus: marketingOptIn ? 'OPTED_IN' : 'NOT_GIVEN',
              consentTimestamp: marketingOptIn ? new Date() : null,
              consentSource:
                dto.consents?.consentSource?.trim() ||
                (marketingOptIn ? 'REGISTRATION_FORM' : null),
              updatedById: context.userId,
            },
          },
        },
        include: {
          addresses: true,
          contacts: true,
          consent: true,
          createdBranch: { select: { id: true, code: true, name: true } },
        },
      });

      if (dto.initialNote?.trim()) {
        await tx.customerNote.create({
          data: {
            organizationId: context.organizationId,
            customerId: customer.id,
            branchId: context.activeBranchId ?? null,
            authorUserId: context.userId,
            content: dto.initialNote.trim(),
            isInternal: true,
          },
        });
      }

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: customer.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'CUSTOMER_REGISTERED',
          title: 'Customer registered',
          summary: `Registered ${customer.displayName} (${customer.customerNumber})`,
          referenceType: 'Customer',
          referenceId: customer.id,
        },
        tx,
      );

      return customer;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_CREATED',
      entityType: 'Customer',
      entityId: created.id,
      metadata: {
        customerNumber: created.customerNumber,
        category: created.category,
        duplicateConfirmed: Boolean(dto.confirmDuplicate),
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return {
      ...created,
      duplicateWarning: duplicateResult.hasDuplicates ? duplicateResult : null,
    };
  }

  async getCustomerDetails(context: FullTenantContext, customerId: string) {
    const canViewNotes =
      context.isOwner ||
      context.isSuperAdmin ||
      context.permissions.includes(OPTICA_PERMISSIONS.CUSTOMERS_ADD_NOTES);

    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        createdBranch: { select: { id: true, code: true, name: true } },
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        updatedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        mergedIntoCustomer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
        primaryAccountHolder: {
          select: {
            id: true,
            customerNumber: true,
            displayName: true,
            primaryPhone: true,
            category: true,
            status: true,
          },
        },
        accountDependents: {
          where: { deletedAt: null, status: { not: 'MERGED' } },
          select: {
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
          },
        },
        relationshipsFrom: {
          where: { relatedCustomer: { deletedAt: null } },
          orderBy: { createdAt: 'asc' },
          include: {
            relatedCustomer: {
              select: {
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
              },
            },
          },
        },
        relationshipsTo: {
          where: { customer: { deletedAt: null } },
          orderBy: { createdAt: 'asc' },
          include: {
            customer: {
              select: {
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
              },
            },
          },
        },
        contacts: {
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        },
        addresses: {
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        },
        tagAssignments: {
          orderBy: { createdAt: 'desc' },
          include: {
            tag: true,
          },
        },
        consent: true,
        consentHistory: {
          orderBy: { changedAt: 'desc' },
          take: 15,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            actor: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        interactions: {
          orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
          take: 25,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            actor: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        ...(canViewNotes
          ? {
              notes: {
                orderBy: { createdAt: 'desc' },
                include: {
                  branch: { select: { id: true, code: true, name: true } },
                  author: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      email: true,
                    },
                  },
                },
              },
            }
          : {}),
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const accountDependents = customer.accountDependents ?? [];
    const relationshipsFrom = customer.relationshipsFrom ?? [];
    const relationshipsTo = customer.relationshipsTo ?? [];
    const accountRole = customer.primaryAccountHolderId
      ? 'FAMILY_MEMBER'
      : accountDependents.length > 0
        ? 'PRIMARY_ACCOUNT_HOLDER'
        : 'INDEPENDENT';

    const familyMembers = [
      ...relationshipsFrom.map((r) => ({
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
        member: r.relatedCustomer,
      })),
      ...relationshipsTo.map((r) => ({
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
        member: r.customer,
      })),
    ];

    return {
      ...customer,
      accountRole,
      familyMembers,
      tags: customer.tagAssignments.map((ta) => ({
        assignmentId: ta.id,
        assignedAt: ta.createdAt,
        ...ta.tag,
      })),
      canViewNotes,
      notes: 'notes' in customer ? customer.notes : [],
      relatedRecords: {
        linkedModulesAvailable: [],
        note: 'Clinical prescriptions, optical sales, and lab orders will appear here once their respective modules are implemented.',
      },
    };
  }

  async updateCustomer(
    context: FullTenantContext,
    customerId: string,
    dto: UpdateCustomerDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const existing = await this.ensureCustomerExists(
      context.organizationId,
      customerId,
    );
    if (existing.status === 'MERGED') {
      throw new ConflictException(
        'Cannot modify a customer record that has been merged',
      );
    }

    const nextFirstName = dto.firstName?.trim() || existing.firstName;
    const nextLastName =
      dto.lastName === undefined
        ? existing.lastName
        : dto.lastName?.trim() || null;
    const nextDisplayName =
      dto.displayName?.trim() ||
      (dto.firstName !== undefined || dto.lastName !== undefined
        ? [nextFirstName, nextLastName].filter(Boolean).join(' ').trim()
        : existing.displayName);

    const nextPrimaryPhone =
      dto.primaryPhone === undefined
        ? existing.primaryPhone
        : dto.primaryPhone?.trim() || null;
    const nextSecondaryPhone =
      dto.secondaryPhone === undefined
        ? existing.secondaryPhone
        : dto.secondaryPhone?.trim() || null;
    const nextEmail =
      dto.email === undefined
        ? existing.email
        : dto.email?.trim().toLowerCase() || null;
    const nextAltEmail =
      dto.alternativeEmail === undefined
        ? existing.alternativeEmail
        : dto.alternativeEmail?.trim().toLowerCase() || null;

    const contactChanged =
      dto.primaryPhone !== undefined ||
      dto.secondaryPhone !== undefined ||
      dto.email !== undefined ||
      dto.alternativeEmail !== undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.customer.update({
        where: { id: existing.id },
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
          alternativeEmail: nextAltEmail,
          normalizedAlternativeEmail: normalizeEmailAddress(nextAltEmail),
          ...(dto.dateOfBirth !== undefined
            ? {
                dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
              }
            : {}),
          ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.customCategoryLabel !== undefined
            ? {
                customCategoryLabel: dto.customCategoryLabel?.trim() || null,
              }
            : {}),
          ...(dto.source !== undefined
            ? { source: dto.source?.trim() || null }
            : {}),
          ...(dto.careOfName !== undefined
            ? { careOfName: dto.careOfName?.trim() || null }
            : {}),
          updatedById: context.userId,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: saved.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: contactChanged ? 'CONTACT_CHANGED' : 'PROFILE_UPDATED',
          title: contactChanged
            ? 'Customer contact details updated'
            : 'Customer profile updated',
          summary: `Updated ${Object.keys(dto).join(', ') || 'profile'}`,
          referenceType: 'Customer',
          referenceId: saved.id,
        },
        tx,
      );

      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      metadata: { updatedFields: Object.keys(dto) },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }

  async updateCustomerStatus(
    context: FullTenantContext,
    customerId: string,
    dto: UpdateCustomerStatusDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const existing = await this.ensureCustomerExists(
      context.organizationId,
      customerId,
    );
    if (existing.status === 'MERGED') {
      throw new ConflictException(
        'Cannot change status of a merged customer record',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.customer.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          deactivatedAt: dto.status === 'INACTIVE' ? new Date() : null,
          deactivatedById: dto.status === 'INACTIVE' ? context.userId : null,
          updatedById: context.userId,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId: saved.id,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'STATUS_CHANGED',
          title: `Customer status changed to ${dto.status}`,
          summary: dto.reason?.trim() || null,
          referenceType: 'Customer',
          referenceId: saved.id,
        },
        tx,
      );

      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action:
        dto.status === 'INACTIVE'
          ? 'CUSTOMER_DEACTIVATED'
          : 'CUSTOMER_REACTIVATED',
      entityType: 'Customer',
      entityId: updated.id,
      metadata: {
        previousStatus: existing.status,
        newStatus: dto.status,
        reason: dto.reason?.trim() || null,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }

  async listAddresses(context: FullTenantContext, customerId: string) {
    await this.ensureCustomerExists(context.organizationId, customerId);
    return this.prisma.customerAddress.findMany({
      where: {
        organizationId: context.organizationId,
        customerId,
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async addAddress(
    context: FullTenantContext,
    customerId: string,
    dto: CustomerAddressDto,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const address = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.customerAddress.updateMany({
          where: {
            organizationId: context.organizationId,
            customerId,
          },
          data: { isDefault: false },
        });
      }

      const existingCount = await tx.customerAddress.count({
        where: {
          organizationId: context.organizationId,
          customerId,
        },
      });

      const created = await tx.customerAddress.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          addressType: dto.addressType ?? 'HOME',
          addressLine1: dto.addressLine1.trim(),
          addressLine2: dto.addressLine2?.trim() || null,
          city: dto.city.trim(),
          district: dto.district?.trim() || null,
          state: dto.state?.trim() || null,
          postalCode: dto.postalCode?.trim() || null,
          country: dto.country?.trim() || 'India',
          isDefault: dto.isDefault ?? existingCount === 0,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'ADDRESS_UPDATED',
          title: `Added ${created.addressType} address`,
          summary: `${created.city}${created.postalCode ? ` (${created.postalCode})` : ''}`,
          referenceType: 'CustomerAddress',
          referenceId: created.id,
        },
        tx,
      );

      return created;
    });

    return address;
  }

  async updateAddress(
    context: FullTenantContext,
    customerId: string,
    addressId: string,
    dto: UpdateCustomerAddressDto,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const existing = await this.prisma.customerAddress.findFirst({
      where: {
        id: addressId,
        customerId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Customer address not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.customerAddress.updateMany({
          where: {
            organizationId: context.organizationId,
            customerId,
            id: { not: addressId },
          },
          data: { isDefault: false },
        });
      }

      const updated = await tx.customerAddress.update({
        where: { id: addressId },
        data: {
          ...(dto.addressType !== undefined
            ? { addressType: dto.addressType }
            : {}),
          ...(dto.addressLine1 !== undefined
            ? { addressLine1: dto.addressLine1.trim() }
            : {}),
          ...(dto.addressLine2 !== undefined
            ? { addressLine2: dto.addressLine2?.trim() || null }
            : {}),
          ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
          ...(dto.district !== undefined
            ? { district: dto.district?.trim() || null }
            : {}),
          ...(dto.state !== undefined
            ? { state: dto.state?.trim() || null }
            : {}),
          ...(dto.postalCode !== undefined
            ? { postalCode: dto.postalCode?.trim() || null }
            : {}),
          ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'ADDRESS_UPDATED',
          title: `Updated ${updated.addressType} address`,
          summary: `${updated.city}`,
          referenceType: 'CustomerAddress',
          referenceId: updated.id,
        },
        tx,
      );

      return updated;
    });
  }

  async deleteAddress(
    context: FullTenantContext,
    customerId: string,
    addressId: string,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const existing = await this.prisma.customerAddress.findFirst({
      where: {
        id: addressId,
        customerId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Customer address not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.delete({ where: { id: addressId } });
      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'ADDRESS_UPDATED',
          title: `Removed ${existing.addressType} address`,
          summary: `${existing.city}`,
          referenceType: 'CustomerAddress',
          referenceId: addressId,
        },
        tx,
      );
    });

    return { deleted: true, addressId };
  }

  async addContact(
    context: FullTenantContext,
    customerId: string,
    dto: CustomerContactDto,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);
    const normalizedValue = this.normalizeContactValue(
      dto.contactType,
      dto.value,
    );

    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.customerContact.updateMany({
          where: {
            organizationId: context.organizationId,
            customerId,
            contactType: dto.contactType,
          },
          data: { isPrimary: false },
        });
      }

      const created = await tx.customerContact.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          contactType: dto.contactType,
          label: dto.label?.trim() || null,
          value: dto.value.trim(),
          normalizedValue,
          isPrimary: dto.isPrimary ?? false,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'CONTACT_CHANGED',
          title: `Added ${dto.contactType} contact`,
          summary: created.label
            ? `${created.label}: ${created.value}`
            : created.value,
          referenceType: 'CustomerContact',
          referenceId: created.id,
        },
        tx,
      );

      return created;
    });
  }

  async deleteContact(
    context: FullTenantContext,
    customerId: string,
    contactId: string,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const existing = await this.prisma.customerContact.findFirst({
      where: {
        id: contactId,
        customerId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Customer contact not found');
    }

    await this.prisma.customerContact.delete({ where: { id: contactId } });
    return { deleted: true, contactId };
  }

  async listOrganizationTags(context: FullTenantContext) {
    return this.prisma.customerTag.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { assignments: true },
        },
      },
    });
  }

  async createTag(context: FullTenantContext, dto: CreateCustomerTagDto) {
    const slug = normalizeTagSlug(dto.name);
    if (!slug) {
      throw new BadRequestException('Tag name must contain letters or digits');
    }

    const existing = await this.prisma.customerTag.findUnique({
      where: {
        organizationId_slug: {
          organizationId: context.organizationId,
          slug,
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        `Tag "${existing.name}" already exists in this organization`,
      );
    }

    return this.prisma.customerTag.create({
      data: {
        organizationId: context.organizationId,
        name: dto.name.trim(),
        slug,
        color: dto.color?.trim() || '#0f2942',
        description: dto.description?.trim() || null,
        createdById: context.userId,
      },
    });
  }

  async assignTagToCustomer(
    context: FullTenantContext,
    customerId: string,
    dto: AssignCustomerTagDto,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    let tagId = dto.tagId;
    if (!tagId) {
      if (!dto.name?.trim()) {
        throw new BadRequestException('Provide either tagId or tag name');
      }
      const slug = normalizeTagSlug(dto.name);
      if (!slug) {
        throw new BadRequestException('Invalid tag name');
      }
      const existingTag = await this.prisma.customerTag.findUnique({
        where: {
          organizationId_slug: {
            organizationId: context.organizationId,
            slug,
          },
        },
      });
      if (existingTag) {
        tagId = existingTag.id;
      } else {
        const createdTag = await this.prisma.customerTag.create({
          data: {
            organizationId: context.organizationId,
            name: dto.name.trim(),
            slug,
            color: dto.color?.trim() || '#0f2942',
            createdById: context.userId,
          },
        });
        tagId = createdTag.id;
      }
    } else {
      const tag = await this.prisma.customerTag.findFirst({
        where: {
          id: tagId,
          organizationId: context.organizationId,
        },
      });
      if (!tag) {
        throw new NotFoundException('Customer tag not found');
      }
    }

    const duplicateAssignment =
      await this.prisma.customerTagAssignment.findUnique({
        where: {
          customerId_tagId: {
            customerId,
            tagId,
          },
        },
      });
    if (duplicateAssignment) {
      throw new ConflictException('Tag is already assigned to this customer');
    }

    return this.prisma.$transaction(async (tx) => {
      const assignment = await tx.customerTagAssignment.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          tagId,
          branchId: context.activeBranchId ?? null,
          assignedById: context.userId,
        },
        include: { tag: true },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'TAG_ADDED',
          title: `Tag added: ${assignment.tag.name}`,
          referenceType: 'CustomerTag',
          referenceId: assignment.tag.id,
        },
        tx,
      );

      return assignment;
    });
  }

  async removeTagFromCustomer(
    context: FullTenantContext,
    customerId: string,
    tagId: string,
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const assignment = await this.prisma.customerTagAssignment.findUnique({
      where: {
        customerId_tagId: {
          customerId,
          tagId,
        },
      },
      include: { tag: true },
    });
    if (!assignment || assignment.organizationId !== context.organizationId) {
      throw new NotFoundException('Tag assignment not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.customerTagAssignment.delete({ where: { id: assignment.id } });
      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'TAG_REMOVED',
          title: `Tag removed: ${assignment.tag.name}`,
          referenceType: 'CustomerTag',
          referenceId: assignment.tag.id,
        },
        tx,
      );
    });

    return { removed: true, tagId };
  }

  async getConsents(context: FullTenantContext, customerId: string) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const [consent, history] = await Promise.all([
      this.prisma.customerConsent.findUnique({
        where: { customerId },
      }),
      this.prisma.customerConsentHistory.findMany({
        where: {
          organizationId: context.organizationId,
          customerId,
        },
        orderBy: { changedAt: 'desc' },
        take: 25,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          actor: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      }),
    ]);

    return {
      consent: consent ?? {
        customerId,
        organizationId: context.organizationId,
        smsTransactional: true,
        emailTransactional: true,
        whatsappTransactional: true,
        smsMarketing: false,
        emailMarketing: false,
        whatsappMarketing: false,
        marketingConsentStatus: 'NOT_GIVEN',
        consentTimestamp: null,
        consentSource: null,
      },
      history,
    };
  }

  async updateConsents(
    context: FullTenantContext,
    customerId: string,
    dto: UpdateCustomerConsentDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    await this.ensureCustomerExists(context.organizationId, customerId);

    const existing = await this.prisma.customerConsent.findUnique({
      where: { customerId },
    });

    const previousState = {
      smsTransactional: existing?.smsTransactional ?? true,
      emailTransactional: existing?.emailTransactional ?? true,
      whatsappTransactional: existing?.whatsappTransactional ?? true,
      smsMarketing: existing?.smsMarketing ?? false,
      emailMarketing: existing?.emailMarketing ?? false,
      whatsappMarketing: existing?.whatsappMarketing ?? false,
      marketingConsentStatus: existing?.marketingConsentStatus ?? 'NOT_GIVEN',
    };

    const nextState = {
      smsTransactional: dto.smsTransactional ?? previousState.smsTransactional,
      emailTransactional:
        dto.emailTransactional ?? previousState.emailTransactional,
      whatsappTransactional:
        dto.whatsappTransactional ?? previousState.whatsappTransactional,
      smsMarketing: dto.smsMarketing ?? previousState.smsMarketing,
      emailMarketing: dto.emailMarketing ?? previousState.emailMarketing,
      whatsappMarketing:
        dto.whatsappMarketing ?? previousState.whatsappMarketing,
    };

    const anyMarketingOptIn =
      nextState.smsMarketing ||
      nextState.emailMarketing ||
      nextState.whatsappMarketing;
    const marketingHadPrior =
      previousState.marketingConsentStatus !== 'NOT_GIVEN';
    const marketingConsentStatus = anyMarketingOptIn
      ? 'OPTED_IN'
      : marketingHadPrior
        ? 'OPTED_OUT'
        : 'NOT_GIVEN';

    const now = new Date();
    const consentSource =
      dto.consentSource?.trim() || existing?.consentSource || 'STAFF_UPDATE';

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.customerConsent.upsert({
        where: { customerId },
        create: {
          organizationId: context.organizationId,
          customerId,
          ...nextState,
          marketingConsentStatus,
          consentTimestamp: anyMarketingOptIn || marketingHadPrior ? now : null,
          consentSource,
          updatedById: context.userId,
        },
        update: {
          ...nextState,
          marketingConsentStatus,
          consentTimestamp: now,
          consentSource,
          updatedById: context.userId,
        },
      });

      await tx.customerConsentHistory.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          previousState: previousState,
          newState: {
            ...nextState,
            marketingConsentStatus,
          },
          consentSource,
          reason: dto.reason?.trim() || null,
        },
      });

      await this.customerActivityService.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'CONSENT_UPDATED',
          title: `Communication consent updated (${marketingConsentStatus})`,
          summary: dto.reason?.trim() || `Source: ${consentSource}`,
          referenceType: 'CustomerConsent',
          referenceId: saved.id,
        },
        tx,
      );

      return saved;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_CONSENT_UPDATED',
      entityType: 'CustomerConsent',
      entityId: updated.id,
      metadata: {
        customerId,
        marketingConsentStatus,
        consentSource,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return updated;
  }
}
