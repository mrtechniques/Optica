import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ExternalPrescriptionStatus, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateExternalPrescriptionDto,
  RejectExternalPrescriptionDto,
} from './dto/clinic.dto';

@Injectable()
export class ExternalPrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listExternalPrescriptions(
    context: FullTenantContext,
    query: {
      verificationStatus?: ExternalPrescriptionStatus;
      patientId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const where: Prisma.ExternalPrescriptionWhereInput = {
      organizationId: context.organizationId,
      branchId,
      ...(query.verificationStatus
        ? { verificationStatus: query.verificationStatus }
        : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.externalPrescription.findMany({
        where,
        include: {
          patient: {
            select: {
              id: true,
              patientNumber: true,
              firstName: true,
              lastName: true,
              preferredName: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.externalPrescription.count({ where }),
    ]);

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

  async getExternalPrescription(context: FullTenantContext, id: string) {
    const record = await this.prisma.externalPrescription.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
      },
      include: {
        patient: {
          select: {
            id: true,
            patientNumber: true,
            firstName: true,
            lastName: true,
            preferredName: true,
          },
        },
        enteredBy: { select: { id: true, firstName: true, lastName: true } },
        verifiedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!record) {
      throw new NotFoundException('External prescription not found');
    }
    return record;
  }

  async registerExternalPrescription(
    context: FullTenantContext,
    dto: CreateExternalPrescriptionDto,
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: dto.patientId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }

    const created = await this.prisma.externalPrescription.create({
      data: {
        organizationId: context.organizationId,
        branchId,
        patientId: dto.patientId,
        externalPrescriberName: dto.externalPrescriberName,
        clinicOrHospitalName: dto.clinicOrHospitalName ?? null,
        registrationNumber: dto.registrationNumber ?? null,
        prescriptionDate: new Date(dto.prescriptionDate),
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        measurements: dto.measurements as Prisma.InputJsonValue,
        documentReference: dto.documentReference ?? null,
        verificationStatus: 'UNVERIFIED',
        enteredById: context.userId,
        notes: dto.notes ?? null,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'clinic.external_prescription.registered',
      entityType: 'ExternalPrescription',
      entityId: created.id,
      metadata: {
        patientId: created.patientId,
        externalPrescriberName: created.externalPrescriberName,
      },
    });

    return created;
  }

  async verifyExternalPrescription(context: FullTenantContext, id: string) {
    const record = await this.getExternalPrescription(context, id);
    if (record.verificationStatus === 'VERIFIED') {
      throw new BadRequestException(
        'External prescription is already verified',
      );
    }

    const updated = await this.prisma.externalPrescription.update({
      where: { id },
      data: {
        verificationStatus: 'VERIFIED',
        verifiedById: context.userId,
        verifiedAt: new Date(),
        rejectionReason: null,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: record.branchId,
      actorUserId: context.userId,
      action: 'clinic.external_prescription.verified',
      entityType: 'ExternalPrescription',
      entityId: updated.id,
      metadata: { patientId: updated.patientId },
    });

    return updated;
  }

  async rejectExternalPrescription(
    context: FullTenantContext,
    id: string,
    dto: RejectExternalPrescriptionDto,
  ) {
    const record = await this.getExternalPrescription(context, id);
    if (record.verificationStatus === 'REJECTED') {
      throw new BadRequestException(
        'External prescription is already rejected',
      );
    }

    const updated = await this.prisma.externalPrescription.update({
      where: { id },
      data: {
        verificationStatus: 'REJECTED',
        verifiedById: context.userId,
        verifiedAt: new Date(),
        rejectionReason: dto.reason,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: record.branchId,
      actorUserId: context.userId,
      action: 'clinic.external_prescription.rejected',
      entityType: 'ExternalPrescription',
      entityId: updated.id,
      metadata: { reason: dto.reason },
    });

    return updated;
  }
}
