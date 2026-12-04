import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, AppointmentType, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { ClinicNumberService } from './clinic-number.service';
import { ClinicSettingsService } from './clinic-settings.service';
import {
  CancelAppointmentDto,
  CreateAppointmentDto,
  RescheduleAppointmentDto,
} from './dto/clinic.dto';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: ClinicNumberService,
    private readonly settingsService: ClinicSettingsService,
    private readonly auditService: AuditService,
  ) {}

  private async checkClinicianConflictsTx(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      branchId: string;
      startTime: Date;
      endTime: Date;
      assignedOptometristId?: string | null;
      assignedDoctorId?: string | null;
      excludeAppointmentId?: string;
    },
  ) {
    const clinicianIds = [
      params.assignedOptometristId,
      params.assignedDoctorId,
    ].filter((id): id is string => Boolean(id));

    if (clinicianIds.length === 0) return;

    const conflict = await tx.appointment.findFirst({
      where: {
        organizationId: params.organizationId,
        branchId: params.branchId,
        id: params.excludeAppointmentId
          ? { not: params.excludeAppointmentId }
          : undefined,
        status: { notIn: ['CANCELLED', 'NO_SHOW', 'COMPLETED'] },
        startTime: { lt: params.endTime },
        endTime: { gt: params.startTime },
        OR: [
          { assignedOptometristId: { in: clinicianIds } },
          { assignedDoctorId: { in: clinicianIds } },
        ],
      },
      select: { id: true, appointmentNumber: true },
    });

    if (conflict) {
      throw new ConflictException(
        `Clinician has a conflicting appointment (${conflict.appointmentNumber}) in this time slot`,
      );
    }
  }

  async listAppointments(
    context: FullTenantContext,
    query: {
      date?: string;
      status?: AppointmentStatus;
      appointmentType?: AppointmentType;
      clinicianId?: string;
      search?: string;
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
    const where: Prisma.AppointmentWhereInput = {
      organizationId: context.organizationId,
      branchId,
    };
    if (query.date) where.appointmentDate = new Date(query.date);
    if (query.status) where.status = query.status;
    if (query.appointmentType) where.appointmentType = query.appointmentType;
    if (query.clinicianId) {
      where.OR = [
        { assignedOptometristId: query.clinicianId },
        { assignedDoctorId: query.clinicianId },
      ];
    }
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.AND = [
        {
          OR: [
            { appointmentNumber: { contains: s, mode: 'insensitive' } },
            {
              patient: { patientNumber: { contains: s, mode: 'insensitive' } },
            },
            { patient: { firstName: { contains: s, mode: 'insensitive' } } },
            { patient: { lastName: { contains: s, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        include: {
          patient: {
            select: {
              id: true,
              patientNumber: true,
              firstName: true,
              lastName: true,
              preferredName: true,
              primaryContact: true,
            },
          },
          assignedOptometrist: {
            select: { id: true, firstName: true, lastName: true },
          },
          assignedDoctor: {
            select: { id: true, firstName: true, lastName: true },
          },
          queueEntry: {
            select: { id: true, queueNumber: true, status: true },
          },
          encounter: {
            select: { id: true, encounterNumber: true, status: true },
          },
        },
        orderBy: [{ appointmentDate: 'asc' }, { startTime: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.appointment.count({ where }),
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

  async getAppointment(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const appt = await this.prisma.appointment.findFirst({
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
            primaryContact: true,
          },
        },
        assignedOptometrist: {
          select: { id: true, firstName: true, lastName: true },
        },
        assignedDoctor: {
          select: { id: true, firstName: true, lastName: true },
        },
        bookingCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        guardianCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        queueEntry: true,
        encounter: {
          select: { id: true, encounterNumber: true, status: true },
        },
      },
    });
    if (!appt) {
      throw new NotFoundException('Appointment not found');
    }
    return appt;
  }

  async createAppointment(
    context: FullTenantContext,
    dto: CreateAppointmentDto,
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

    const settings = await this.settingsService.getSettings(context);
    const startTime = new Date(dto.startTime);
    const durationMs =
      (dto.durationMinutes ?? settings.defaultAppointmentDurationMin) *
      60 *
      1000;
    const endTime = dto.endTime
      ? new Date(dto.endTime)
      : new Date(startTime.getTime() + durationMs);

    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime <= startTime
    ) {
      throw new BadRequestException('Invalid appointment start/end time');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await this.checkClinicianConflictsTx(tx, {
        organizationId: context.organizationId,
        branchId,
        startTime,
        endTime,
        assignedOptometristId: dto.assignedOptometristId,
        assignedDoctorId: dto.assignedDoctorId,
      });

      const appointmentNumber = await this.numberService.allocateNext(
        context.organizationId,
        `APT:${branchId}`,
        'APT',
        tx,
      );

      return tx.appointment.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          patientId: dto.patientId,
          appointmentNumber,
          appointmentDate: new Date(dto.appointmentDate),
          startTime,
          endTime,
          appointmentType: dto.appointmentType ?? 'ROUTINE_EYE_TEST',
          status: 'REQUESTED',
          reason: dto.reason ?? null,
          assignedOptometristId: dto.assignedOptometristId ?? null,
          assignedDoctorId: dto.assignedDoctorId ?? null,
          bookedById: context.userId,
          bookingCustomerId: dto.bookingCustomerId ?? null,
          guardianCustomerId: dto.guardianCustomerId ?? null,
          notes: dto.notes ?? null,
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
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'clinic.appointment.created',
      entityType: 'Appointment',
      entityId: created.id,
      metadata: {
        appointmentNumber: created.appointmentNumber,
        patientId: created.patientId,
      },
    });

    return created;
  }

  async confirmAppointment(context: FullTenantContext, id: string) {
    const appt = await this.getAppointment(context, id);
    if (appt.status !== 'REQUESTED') {
      throw new BadRequestException(
        `Cannot confirm appointment in status ${appt.status}`,
      );
    }
    return this.prisma.appointment.update({
      where: { id },
      data: { status: 'CONFIRMED' },
    });
  }

  async rescheduleAppointment(
    context: FullTenantContext,
    id: string,
    dto: RescheduleAppointmentDto,
  ) {
    const appt = await this.getAppointment(context, id);
    if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appt.status)) {
      throw new BadRequestException(
        `Appointment in status ${appt.status} cannot be rescheduled`,
      );
    }

    const startTime = new Date(dto.startTime);
    const defaultDurationMs = appt.endTime.getTime() - appt.startTime.getTime();
    const endTime = dto.endTime
      ? new Date(dto.endTime)
      : new Date(
          startTime.getTime() +
            (dto.durationMinutes
              ? dto.durationMinutes * 60 * 1000
              : defaultDurationMs),
        );

    if (endTime <= startTime) {
      throw new BadRequestException('End time must be after start time');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.checkClinicianConflictsTx(tx, {
        organizationId: context.organizationId,
        branchId: appt.branchId,
        startTime,
        endTime,
        assignedOptometristId: appt.assignedOptometristId,
        assignedDoctorId: appt.assignedDoctorId,
        excludeAppointmentId: appt.id,
      });

      return tx.appointment.update({
        where: { id: appt.id },
        data: {
          appointmentDate: new Date(dto.appointmentDate),
          startTime,
          endTime,
          status: 'CONFIRMED',
        },
      });
    });
  }

  async cancelAppointment(
    context: FullTenantContext,
    id: string,
    dto: CancelAppointmentDto,
  ) {
    const appt = await this.getAppointment(context, id);
    if (['COMPLETED', 'CANCELLED'].includes(appt.status)) {
      throw new BadRequestException(
        `Cannot cancel appointment in status ${appt.status}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (appt.queueEntry) {
        await tx.clinicQueueEntry.update({
          where: { id: appt.queueEntry.id },
          data: { status: 'CANCELLED' },
        });
      }
      return tx.appointment.update({
        where: { id: appt.id },
        data: {
          status: 'CANCELLED',
          cancellationReason: dto.reason,
        },
      });
    });
  }

  async markNoShow(context: FullTenantContext, id: string) {
    const appt = await this.getAppointment(context, id);
    if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appt.status)) {
      throw new BadRequestException(
        `Cannot mark no-show in status ${appt.status}`,
      );
    }
    return this.prisma.appointment.update({
      where: { id },
      data: { status: 'NO_SHOW' },
    });
  }

  async checkInAppointment(context: FullTenantContext, id: string) {
    const appt = await this.getAppointment(context, id);
    if (!['REQUESTED', 'CONFIRMED'].includes(appt.status)) {
      throw new BadRequestException(
        `Appointment in status ${appt.status} cannot be checked in`,
      );
    }
    if (appt.queueEntry) {
      throw new ConflictException(
        `Appointment is already checked in (Queue ${appt.queueEntry.queueNumber})`,
      );
    }

    const settings = await this.settingsService.getSettings(context);
    const queueDateStr = appt.appointmentDate.toISOString().slice(0, 10);
    const queueDate = new Date(queueDateStr);

    const updated = await this.prisma.$transaction(async (tx) => {
      const queueNumber = await this.numberService.allocateNext(
        context.organizationId,
        `Q:${appt.branchId}:${queueDateStr}`,
        settings.queuePrefix || 'Q',
        tx,
        3,
      );

      await tx.clinicQueueEntry.create({
        data: {
          organizationId: context.organizationId,
          branchId: appt.branchId,
          patientId: appt.patientId,
          appointmentId: appt.id,
          queueDate,
          queueNumber,
          status: 'WAITING',
          assignedClinicianId:
            appt.assignedOptometristId ?? appt.assignedDoctorId,
        },
      });

      return tx.appointment.update({
        where: { id: appt.id },
        data: {
          status: 'CHECKED_IN',
          checkedInAt: new Date(),
        },
        include: { queueEntry: true },
      });
    });

    return updated;
  }
}
