import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isValidOpticalAdd,
  isValidOpticalAxis,
  isValidOpticalCylinder,
  isValidOpticalSphere,
} from '@optica/validators';
import { EncounterStatus, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { ClinicNumberService } from './clinic-number.service';
import {
  CreateEncounterDto,
  RecordMeasurementDto,
  RecordRefractionDto,
  RecordVisualAcuityDto,
  UpdateEncounterDto,
} from './dto/clinic.dto';

@Injectable()
export class EncountersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: ClinicNumberService,
    private readonly auditService: AuditService,
  ) {}

  async listEncounters(
    context: FullTenantContext,
    query: {
      status?: EncounterStatus;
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
    const where: Prisma.ClinicalEncounterWhereInput = {
      organizationId: context.organizationId,
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.clinicalEncounter.findMany({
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
          optometrist: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
        orderBy: { encounterDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.clinicalEncounter.count({ where }),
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

  async getEncounter(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const encounter = await this.prisma.clinicalEncounter.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: {
        patient: {
          select: {
            id: true,
            patientNumber: true,
            firstName: true,
            lastName: true,
            preferredName: true,
            dateOfBirth: true,
            gender: true,
            medicalAlertSummary: true,
          },
        },
        appointment: {
          select: {
            id: true,
            appointmentNumber: true,
            appointmentType: true,
          },
        },
        visualAcuities: { orderBy: { recordedAt: 'asc' } },
        refractions: { orderBy: { recordedAt: 'asc' } },
        measurements: { orderBy: { recordedAt: 'asc' } },
        prescriptions: {
          include: { items: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!encounter) {
      throw new NotFoundException('Clinical encounter not found');
    }
    return encounter;
  }

  async createEncounter(context: FullTenantContext, dto: CreateEncounterDto) {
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

    const encounter = await this.prisma.$transaction(async (tx) => {
      const encounterNumber = await this.numberService.allocateNext(
        context.organizationId,
        `ENC:${branchId}`,
        'ENC',
        tx,
      );
      return tx.clinicalEncounter.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          patientId: dto.patientId,
          appointmentId: dto.appointmentId ?? null,
          encounterNumber,
          encounterType: dto.encounterType ?? 'ROUTINE',
          status: 'OPEN',
          chiefComplaint: dto.chiefComplaint ?? null,
          optometristId: dto.optometristId ?? context.userId,
          doctorId: dto.doctorId ?? null,
          createdById: context.userId,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'clinic.encounter.created',
      entityType: 'ClinicalEncounter',
      entityId: encounter.id,
      metadata: {
        encounterNumber: encounter.encounterNumber,
        patientId: encounter.patientId,
      },
    });

    return encounter;
  }

  async updateEncounter(
    context: FullTenantContext,
    id: string,
    dto: UpdateEncounterDto,
  ) {
    const existing = await this.getEncounter(context, id);
    if (['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      throw new BadRequestException(
        `Encounter in status ${existing.status} cannot be modified`,
      );
    }
    return this.prisma.clinicalEncounter.update({
      where: { id },
      data: {
        chiefComplaint:
          dto.chiefComplaint !== undefined
            ? dto.chiefComplaint
            : existing.chiefComplaint,
        clinicalNotes:
          dto.clinicalNotes !== undefined
            ? dto.clinicalNotes
            : existing.clinicalNotes,
        followUpDate:
          dto.followUpDate !== undefined
            ? dto.followUpDate
              ? new Date(dto.followUpDate)
              : null
            : existing.followUpDate,
      },
    });
  }

  async startEncounter(context: FullTenantContext, id: string) {
    const existing = await this.getEncounter(context, id);
    if (existing.status !== 'OPEN') {
      throw new BadRequestException(
        `Cannot start encounter in status ${existing.status}`,
      );
    }
    return this.prisma.clinicalEncounter.update({
      where: { id },
      data: {
        status: 'IN_PROGRESS',
        startedAt: new Date(),
      },
    });
  }

  async completeEncounter(context: FullTenantContext, id: string) {
    const existing = await this.getEncounter(context, id);
    if (['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      throw new BadRequestException(`Encounter is already ${existing.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (existing.appointmentId) {
        await tx.appointment.update({
          where: { id: existing.appointmentId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        await tx.clinicQueueEntry.updateMany({
          where: { appointmentId: existing.appointmentId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      }
      return tx.clinicalEncounter.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: existing.branchId,
      actorUserId: context.userId,
      action: 'clinic.encounter.completed',
      entityType: 'ClinicalEncounter',
      entityId: existing.id,
      metadata: { encounterNumber: existing.encounterNumber },
    });

    return updated;
  }

  async recordVisualAcuity(
    context: FullTenantContext,
    encounterId: string,
    dto: RecordVisualAcuityDto,
  ) {
    const encounter = await this.getEncounter(context, encounterId);
    if (['COMPLETED', 'CANCELLED'].includes(encounter.status)) {
      throw new BadRequestException(
        'Cannot add visual acuity to closed encounter',
      );
    }
    return this.prisma.visualAcuityRecord.create({
      data: {
        organizationId: context.organizationId,
        encounterId,
        eye: dto.eye,
        measurementType: dto.measurementType,
        distanceVision: dto.distanceVision ?? null,
        nearVision: dto.nearVision ?? null,
        aidedVision: dto.aidedVision ?? null,
        unaidedVision: dto.unaidedVision ?? null,
        pinholeVision: dto.pinholeVision ?? null,
        notes: dto.notes ?? null,
        recordedById: context.userId,
      },
    });
  }

  async recordRefraction(
    context: FullTenantContext,
    encounterId: string,
    dto: RecordRefractionDto,
  ) {
    const encounter = await this.getEncounter(context, encounterId);
    if (['COMPLETED', 'CANCELLED'].includes(encounter.status)) {
      throw new BadRequestException(
        'Cannot add refraction to closed encounter',
      );
    }

    if (
      dto.sphere !== undefined &&
      dto.sphere !== null &&
      dto.sphere !== '' &&
      !isValidOpticalSphere(Number(dto.sphere))
    ) {
      throw new BadRequestException('Sphere must be between -30.00 and +30.00');
    }
    if (
      dto.cylinder !== undefined &&
      dto.cylinder !== null &&
      dto.cylinder !== '' &&
      !isValidOpticalCylinder(Number(dto.cylinder))
    ) {
      throw new BadRequestException(
        'Cylinder must be between -12.00 and +12.00',
      );
    }
    if (
      dto.axis !== undefined &&
      dto.axis !== null &&
      !isValidOpticalAxis(dto.axis)
    ) {
      throw new BadRequestException(
        'Axis must be an integer between 1 and 180',
      );
    }
    if (
      dto.add !== undefined &&
      dto.add !== null &&
      dto.add !== '' &&
      !isValidOpticalAdd(Number(dto.add))
    ) {
      throw new BadRequestException('Addition must be between 0.00 and +5.00');
    }

    const toDec = (val: string | number | null | undefined) =>
      val !== undefined && val !== null && String(val).trim() !== ''
        ? new Prisma.Decimal(val)
        : null;

    return this.prisma.refractionRecord.create({
      data: {
        organizationId: context.organizationId,
        encounterId,
        refractionType: dto.refractionType,
        eye: dto.eye,
        sphere: toDec(dto.sphere),
        cylinder: toDec(dto.cylinder),
        axis: dto.axis ?? null,
        add: toDec(dto.add),
        prism: toDec(dto.prism),
        prismBase: dto.prismBase ?? null,
        visualAcuity: dto.visualAcuity ?? null,
        pupillaryDistance: toDec(dto.pupillaryDistance),
        notes: dto.notes ?? null,
        recordedById: context.userId,
      },
    });
  }

  async recordMeasurement(
    context: FullTenantContext,
    encounterId: string,
    dto: RecordMeasurementDto,
  ) {
    const encounter = await this.getEncounter(context, encounterId);
    if (['COMPLETED', 'CANCELLED'].includes(encounter.status)) {
      throw new BadRequestException(
        'Cannot add measurement to closed encounter',
      );
    }
    return this.prisma.examinationMeasurement.create({
      data: {
        organizationId: context.organizationId,
        encounterId,
        measurementCode: dto.measurementCode,
        measurementName: dto.measurementName,
        value: dto.value,
        unit: dto.unit ?? null,
        eye: dto.eye ?? null,
        method: dto.method ?? null,
        notes: dto.notes ?? null,
        recordedById: context.userId,
      },
    });
  }

  async listMeasurements(context: FullTenantContext, encounterId: string) {
    await this.getEncounter(context, encounterId);
    return this.prisma.examinationMeasurement.findMany({
      where: { organizationId: context.organizationId, encounterId },
      orderBy: { recordedAt: 'asc' },
    });
  }
}
