import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PortalFamilyRequestDto } from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalFamilyService {
  constructor(private readonly prisma: PrismaService) {}

  async getFamily(organizationId: string, customerId: string) {
    const [relationshipsFrom, relationshipsTo, representedPatients] =
      await Promise.all([
        this.prisma.customerRelationship.findMany({
          where: { organizationId, customerId },
          include: {
            relatedCustomer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
          },
        }),
        this.prisma.customerRelationship.findMany({
          where: { organizationId, relatedCustomerId: customerId },
          include: {
            customer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
          },
        }),
        this.prisma.patientRepresentative.findMany({
          where: {
            organizationId,
            representativeCustomerId: customerId,
            status: 'ACTIVE',
          },
          include: {
            patient: {
              select: {
                id: true,
                patientNumber: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        }),
      ]);

    return {
      familyLinks: [
        ...relationshipsFrom.map((r) => ({
          id: r.id,
          direction: 'OUTGOING',
          relationshipType: r.relationshipType,
          isAuthorizedRepresentative: r.isAuthorizedRepresentative,
          member: r.relatedCustomer,
        })),
        ...relationshipsTo.map((r) => ({
          id: r.id,
          direction: 'INCOMING',
          relationshipType: r.relationshipType,
          isAuthorizedRepresentative: r.isAuthorizedRepresentative,
          member: r.customer,
        })),
      ],
      authorizedDependents: representedPatients.map((rp) => ({
        id: rp.id,
        patientId: rp.patientId,
        patientNumber: rp.patient.patientNumber,
        patientName: [rp.patient.firstName, rp.patient.lastName]
          .filter(Boolean)
          .join(' '),
        relationship: rp.relationship,
        isAuthorizedRepresentative: rp.isAuthorizedRepresentative,
        validFrom: rp.validFrom,
        validUntil: rp.validUntil,
      })),
    };
  }

  async requestFamilyAddition(
    organizationId: string,
    customerId: string,
    portalAccountId: string,
    dto: PortalFamilyRequestDto,
  ) {
    const ticketNumber = `FAM-${Date.now().toString(36).toUpperCase()}`;
    return this.prisma.customerPortalSupportTicket.create({
      data: {
        organizationId,
        customerId,
        portalAccountId,
        ticketNumber,
        category: 'GENERAL',
        status: 'OPEN',
        subject: `Family Link Request: ${dto.memberName} (${dto.relationshipType})`,
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderId: portalAccountId,
            body: `Requested to link ${dto.memberName} as ${dto.relationshipType}. Phone: ${dto.phone ?? 'N/A'}. ${dto.notes ?? ''}`,
          },
        },
      },
    });
  }

  async removeFamilyLink(
    organizationId: string,
    customerId: string,
    relationshipId: string,
  ) {
    const rel = await this.prisma.customerRelationship.findFirst({
      where: {
        id: relationshipId,
        organizationId,
        OR: [{ customerId }, { relatedCustomerId: customerId }],
      },
    });
    if (!rel) {
      throw new NotFoundException('Family relationship link not found');
    }
    await this.prisma.customerRelationship.delete({ where: { id: rel.id } });
    return { removed: true };
  }
}
