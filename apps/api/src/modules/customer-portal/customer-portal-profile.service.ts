import { Injectable, NotFoundException } from '@nestjs/common';
import { CustomerGender } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PortalUpdateProfileDto } from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: {
        id: true,
        customerNumber: true,
        firstName: true,
        lastName: true,
        displayName: true,
        primaryPhone: true,
        email: true,
        dateOfBirth: true,
        gender: true,
        careOfName: true,
        addresses: {
          where: { isDefault: true },
          take: 1,
          select: {
            id: true,
            addressLine1: true,
            city: true,
            state: true,
            postalCode: true,
          },
        },
        consent: {
          select: {
            marketingConsentStatus: true,
            smsTransactional: true,
            whatsappTransactional: true,
            emailTransactional: true,
          },
        },
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer profile not found');
    }
    return customer;
  }

  async updateProfile(
    organizationId: string,
    customerId: string,
    dto: PortalUpdateProfileDto,
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Customer profile not found');
    }

    const firstName = dto.firstName?.trim() ?? existing.firstName;
    const lastName =
      dto.lastName !== undefined
        ? dto.lastName.trim() || null
        : existing.lastName;
    const displayName = [firstName, lastName].filter(Boolean).join(' ');

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          firstName,
          lastName,
          displayName,
          ...(dto.dateOfBirth !== undefined
            ? { dateOfBirth: new Date(dto.dateOfBirth) }
            : {}),
          ...(dto.gender !== undefined
            ? { gender: dto.gender as CustomerGender }
            : {}),
        },
      });

      if (
        dto.addressLine1 !== undefined ||
        dto.city !== undefined ||
        dto.state !== undefined ||
        dto.postalCode !== undefined
      ) {
        const defaultAddress = await tx.customerAddress.findFirst({
          where: { customerId, isDefault: true },
        });
        if (defaultAddress) {
          await tx.customerAddress.update({
            where: { id: defaultAddress.id },
            data: {
              ...(dto.addressLine1 !== undefined
                ? { addressLine1: dto.addressLine1 }
                : {}),
              ...(dto.city !== undefined ? { city: dto.city } : {}),
              ...(dto.state !== undefined ? { state: dto.state } : {}),
              ...(dto.postalCode !== undefined
                ? { postalCode: dto.postalCode }
                : {}),
            },
          });
        } else if (dto.addressLine1) {
          await tx.customerAddress.create({
            data: {
              organizationId,
              customerId,
              addressLine1: dto.addressLine1 ?? '',
              city: dto.city ?? '',
              state: dto.state ?? '',
              postalCode: dto.postalCode ?? '',
              isDefault: true,
            },
          });
        }
      }
    });

    return this.getProfile(organizationId, customerId);
  }
}
