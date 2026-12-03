import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateBrandDto,
  CreateManufacturerDto,
  UpdateBrandDto,
  UpdateManufacturerDto,
} from './dto/catalog.dto';

@Injectable()
export class BrandsManufacturersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listManufacturers(context: FullTenantContext) {
    return this.prisma.manufacturer.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { brands: true, products: true } },
      },
    });
  }

  async createManufacturer(
    context: FullTenantContext,
    dto: CreateManufacturerDto,
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.manufacturer.findUnique({
      where: {
        organizationId_code: { organizationId: context.organizationId, code },
      },
    });
    if (existing) {
      throw new ConflictException(`Manufacturer code "${code}" already exists`);
    }

    const created = await this.prisma.manufacturer.create({
      data: {
        organizationId: context.organizationId,
        code,
        name: dto.name.trim(),
        website: dto.website?.trim() || null,
        contactEmail: dto.contactEmail?.trim().toLowerCase() || null,
        countryOfOrigin: dto.countryOfOrigin?.trim() || null,
        description: dto.description?.trim() || null,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'MANUFACTURER_CREATED',
      entityType: 'Manufacturer',
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
    });

    return created;
  }

  async updateManufacturer(
    context: FullTenantContext,
    manufacturerId: string,
    dto: UpdateManufacturerDto,
  ) {
    const existing = await this.prisma.manufacturer.findFirst({
      where: { id: manufacturerId, organizationId: context.organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Manufacturer not found');
    }

    return this.prisma.manufacturer.update({
      where: { id: manufacturerId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.website !== undefined
          ? { website: dto.website?.trim() || null }
          : {}),
        ...(dto.contactEmail !== undefined
          ? { contactEmail: dto.contactEmail?.trim().toLowerCase() || null }
          : {}),
        ...(dto.countryOfOrigin !== undefined
          ? { countryOfOrigin: dto.countryOfOrigin?.trim() || null }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async listBrands(context: FullTenantContext) {
    return this.prisma.brand.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { name: 'asc' },
      include: {
        manufacturer: { select: { id: true, code: true, name: true } },
        _count: { select: { products: true } },
      },
    });
  }

  async createBrand(context: FullTenantContext, dto: CreateBrandDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.brand.findUnique({
      where: {
        organizationId_code: { organizationId: context.organizationId, code },
      },
    });
    if (existing) {
      throw new ConflictException(`Brand code "${code}" already exists`);
    }

    if (dto.manufacturerId) {
      const mfg = await this.prisma.manufacturer.findFirst({
        where: {
          id: dto.manufacturerId,
          organizationId: context.organizationId,
        },
      });
      if (!mfg) {
        throw new NotFoundException('Manufacturer not found in organization');
      }
    }

    const created = await this.prisma.brand.create({
      data: {
        organizationId: context.organizationId,
        manufacturerId: dto.manufacturerId ?? null,
        code,
        name: dto.name.trim(),
        website: dto.website?.trim() || null,
        description: dto.description?.trim() || null,
        logoUrl: dto.logoUrl?.trim() || null,
      },
      include: {
        manufacturer: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'BRAND_CREATED',
      entityType: 'Brand',
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
    });

    return created;
  }

  async updateBrand(
    context: FullTenantContext,
    brandId: string,
    dto: UpdateBrandDto,
  ) {
    const existing = await this.prisma.brand.findFirst({
      where: { id: brandId, organizationId: context.organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Brand not found');
    }

    if (dto.manufacturerId) {
      const mfg = await this.prisma.manufacturer.findFirst({
        where: {
          id: dto.manufacturerId,
          organizationId: context.organizationId,
        },
      });
      if (!mfg) {
        throw new NotFoundException('Manufacturer not found in organization');
      }
    }

    return this.prisma.brand.update({
      where: { id: brandId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.manufacturerId !== undefined
          ? { manufacturerId: dto.manufacturerId }
          : {}),
        ...(dto.website !== undefined
          ? { website: dto.website?.trim() || null }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.logoUrl !== undefined
          ? { logoUrl: dto.logoUrl?.trim() || null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }
}
