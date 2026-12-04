import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LaboratoryStatus, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateLaboratoryDto,
  UpdateLaboratoryStatusDto,
} from './dto/spectacle-orders.dto';
import { OrderNumberService } from './order-number.service';

@Injectable()
export class LaboratoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: OrderNumberService,
  ) {}

  async listLaboratories(
    context: FullTenantContext,
    query: { status?: LaboratoryStatus; search?: string },
  ) {
    const where: Prisma.OpticalLaboratoryWhereInput = {
      organizationId: context.organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
    };
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { laboratoryCode: { contains: s, mode: 'insensitive' } },
        { name: { contains: s, mode: 'insensitive' } },
        { city: { contains: s, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.opticalLaboratory.findMany({
      where,
      include: {
        supplier: {
          select: { id: true, supplierCode: true, supplierName: true },
        },
        _count: { select: { laboratoryOrders: true } },
      },
      orderBy: { name: 'asc' },
    });
    return { items };
  }

  async getLaboratory(context: FullTenantContext, id: string) {
    const lab = await this.prisma.opticalLaboratory.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        supplier: {
          select: { id: true, supplierCode: true, supplierName: true },
        },
        laboratoryOrders: {
          orderBy: { createdAt: 'desc' },
          take: 25,
        },
      },
    });
    if (!lab) {
      throw new NotFoundException('Optical laboratory not found');
    }
    return lab;
  }

  async createLaboratory(context: FullTenantContext, dto: CreateLaboratoryDto) {
    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: {
          id: dto.supplierId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      });
      if (!supplier) {
        throw new BadRequestException('Referenced supplier does not exist');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const laboratoryCode = await this.numberService.allocateNext(
        context.organizationId,
        'LAB',
        'LAB',
        tx,
        4,
      );
      return tx.opticalLaboratory.create({
        data: {
          organizationId: context.organizationId,
          supplierId: dto.supplierId ?? null,
          laboratoryCode,
          name: dto.name.trim(),
          legalName: dto.legalName ?? null,
          contactPerson: dto.contactPerson ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          address: dto.address ?? null,
          city: dto.city ?? null,
          state: dto.state ?? null,
          gstin: dto.gstin ?? null,
          supportedLensTypes: dto.supportedLensTypes ?? [],
          supportedServices: dto.supportedServices ?? [],
          standardTurnaroundDays: dto.standardTurnaroundDays ?? 5,
          paymentTermsDays: dto.paymentTermsDays ?? 30,
          notes: dto.notes ?? null,
          status: 'ACTIVE',
        },
      });
    });
  }

  async updateStatus(
    context: FullTenantContext,
    id: string,
    dto: UpdateLaboratoryStatusDto,
  ) {
    await this.getLaboratory(context, id);
    return this.prisma.opticalLaboratory.update({
      where: { id },
      data: { status: dto.status },
    });
  }
}
