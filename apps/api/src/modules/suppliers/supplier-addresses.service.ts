import { Injectable, NotFoundException } from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSupplierAddressDto,
  UpdateSupplierAddressDto,
} from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

@Injectable()
export class SupplierAddressesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly suppliersService: SuppliersService,
  ) {}

  async listAddresses(context: FullTenantContext, supplierId: string) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );
    return this.prisma.supplierAddress.findMany({
      where: { organizationId: context.organizationId, supplierId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createAddress(
    context: FullTenantContext,
    supplierId: string,
    dto: CreateSupplierAddressDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.supplierAddress.updateMany({
          where: { supplierId, organizationId: context.organizationId },
          data: { isDefault: false },
        });
      }

      return tx.supplierAddress.create({
        data: {
          organizationId: context.organizationId,
          supplierId,
          addressType: dto.addressType ?? 'BILLING',
          addressLine1: dto.addressLine1.trim(),
          addressLine2: dto.addressLine2?.trim() || null,
          city: dto.city.trim(),
          district: dto.district?.trim() || null,
          state: dto.state.trim(),
          stateCode: dto.stateCode?.trim() || null,
          pincode: dto.pincode.trim(),
          country: dto.country?.trim() || 'India',
          isDefault: dto.isDefault ?? false,
        },
      });
    });
  }

  async updateAddress(
    context: FullTenantContext,
    supplierId: string,
    addressId: string,
    dto: UpdateSupplierAddressDto,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const existing = await this.prisma.supplierAddress.findFirst({
      where: {
        id: addressId,
        supplierId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Supplier address not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.supplierAddress.updateMany({
          where: {
            supplierId,
            organizationId: context.organizationId,
            id: { not: addressId },
          },
          data: { isDefault: false },
        });
      }

      return tx.supplierAddress.update({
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
          ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
          ...(dto.stateCode !== undefined
            ? { stateCode: dto.stateCode?.trim() || null }
            : {}),
          ...(dto.pincode !== undefined ? { pincode: dto.pincode.trim() } : {}),
          ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
      });
    });
  }

  async deleteAddress(
    context: FullTenantContext,
    supplierId: string,
    addressId: string,
  ) {
    await this.suppliersService.ensureSupplierInOrg(
      context.organizationId,
      supplierId,
    );

    const existing = await this.prisma.supplierAddress.findFirst({
      where: {
        id: addressId,
        supplierId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Supplier address not found');
    }

    await this.prisma.supplierAddress.delete({ where: { id: addressId } });
    return { id: addressId, deleted: true };
  }
}
