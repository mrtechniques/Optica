import { Injectable, NotFoundException } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSupplierContactDto,
  UpdateSupplierContactDto,
} from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

@Injectable()
export class SupplierContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly suppliersService: SuppliersService,
  ) {}

  async listContacts(context: FullTenantContext, supplierId: string) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );
    return this.prisma.supplierContact.findMany({
      where: { organizationId: context.organizationId, supplierId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createContact(
    context: FullTenantContext,
    supplierId: string,
    dto: CreateSupplierContactDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.supplierContact.updateMany({
          where: { supplierId, organizationId: context.organizationId },
          data: { isPrimary: false },
        });
      }

      return tx.supplierContact.create({
        data: {
          organizationId: context.organizationId,
          supplierId,
          name: dto.name.trim(),
          designation: dto.designation?.trim() || null,
          email: dto.email?.trim().toLowerCase() || null,
          phone: dto.phone?.trim() || null,
          alternatePhone: dto.alternatePhone?.trim() || null,
          isPrimary: dto.isPrimary ?? false,
          notes: dto.notes?.trim() || null,
        },
      });
    });
  }

  async updateContact(
    context: FullTenantContext,
    supplierId: string,
    contactId: string,
    dto: UpdateSupplierContactDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const existing = await this.prisma.supplierContact.findFirst({
      where: {
        id: contactId,
        supplierId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Supplier contact not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.supplierContact.updateMany({
          where: {
            supplierId,
            organizationId: context.organizationId,
            id: { not: contactId },
          },
          data: { isPrimary: false },
        });
      }

      return tx.supplierContact.update({
        where: { id: contactId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.designation !== undefined
            ? { designation: dto.designation?.trim() || null }
            : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim().toLowerCase() || null }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone?.trim() || null }
            : {}),
          ...(dto.alternatePhone !== undefined
            ? { alternatePhone: dto.alternatePhone?.trim() || null }
            : {}),
          ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
      });
    });
  }

  async deleteContact(
    context: FullTenantContext,
    supplierId: string,
    contactId: string,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const existing = await this.prisma.supplierContact.findFirst({
      where: {
        id: contactId,
        supplierId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Supplier contact not found');
    }

    await this.prisma.supplierContact.delete({ where: { id: contactId } });
    return { id: contactId, deleted: true };
  }
}
