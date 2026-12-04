import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClinicQueueStatus } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { ClinicNumberService } from './clinic-number.service';
import { ClinicSettingsService } from './clinic-settings.service';

@Injectable()
export class ClinicQueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: ClinicNumberService,
    private readonly settingsService: ClinicSettingsService,
  ) {}

  async listQueue(
    context: FullTenantContext,
    query: { date?: string; status?: ClinicQueueStatus },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const dateStr = query.date ?? new Date().toISOString().slice(0, 10);
    const items = await this.prisma.clinicQueueEntry.findMany({
      where: {
        organizationId: context.organizationId,
        branchId,
        queueDate: new Date(dateStr),
        ...(query.status ? { status: query.status } : {}),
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
        appointment: {
          select: {
            id: true,
            appointmentNumber: true,
            appointmentType: true,
            startTime: true,
          },
        },
        assignedClinician: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { checkedInAt: 'asc' },
    });
    return { items };
  }

  async walkInCheckIn(
    context: FullTenantContext,
    input: { patientId: string; assignedClinicianId?: string | null },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: input.patientId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const queueDate = new Date(dateStr);

    const existingActive = await this.prisma.clinicQueueEntry.findFirst({
      where: {
        organizationId: context.organizationId,
        branchId,
        patientId: input.patientId,
        queueDate,
        status: { in: ['WAITING', 'CALLED', 'IN_CONSULTATION'] },
      },
    });
    if (existingActive) {
      throw new ConflictException(
        `Patient already has an active queue entry (${existingActive.queueNumber}) today`,
      );
    }

    const settings = await this.settingsService.getSettings(context);
    return this.prisma.$transaction(async (tx) => {
      const queueNumber = await this.numberService.allocateNext(
        context.organizationId,
        `Q:${branchId}:${dateStr}`,
        settings.queuePrefix || 'Q',
        tx,
        3,
      );
      return tx.clinicQueueEntry.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          patientId: input.patientId,
          queueDate,
          queueNumber,
          status: 'WAITING',
          assignedClinicianId: input.assignedClinicianId ?? null,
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
  }

  async callEntry(context: FullTenantContext, id: string) {
    const entry = await this.prisma.clinicQueueEntry.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId: context.activeBranchId!,
      },
    });
    if (!entry) {
      throw new NotFoundException('Queue entry not found');
    }
    if (entry.status !== 'WAITING') {
      throw new BadRequestException(
        `Cannot call queue entry in status ${entry.status}`,
      );
    }
    return this.prisma.clinicQueueEntry.update({
      where: { id },
      data: { status: 'CALLED', calledAt: new Date() },
    });
  }

  async startConsultation(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId!;
    const entry = await this.prisma.clinicQueueEntry.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: { appointment: true },
    });
    if (!entry) {
      throw new NotFoundException('Queue entry not found');
    }
    if (!['WAITING', 'CALLED'].includes(entry.status)) {
      throw new BadRequestException(
        `Cannot start consultation from status ${entry.status}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedEntry = await tx.clinicQueueEntry.update({
        where: { id: entry.id },
        data: { status: 'IN_CONSULTATION', startedAt: new Date() },
      });

      if (entry.appointmentId) {
        await tx.appointment.update({
          where: { id: entry.appointmentId },
          data: { status: 'IN_PROGRESS' },
        });
      }

      let encounter = entry.appointmentId
        ? await tx.clinicalEncounter.findUnique({
            where: { appointmentId: entry.appointmentId },
          })
        : null;

      if (!encounter) {
        const encounterNumber = await this.numberService.allocateNext(
          context.organizationId,
          `ENC:${branchId}`,
          'ENC',
          tx,
        );
        encounter = await tx.clinicalEncounter.create({
          data: {
            organizationId: context.organizationId,
            branchId,
            patientId: entry.patientId,
            appointmentId: entry.appointmentId ?? null,
            encounterNumber,
            encounterType: entry.appointmentId ? 'ROUTINE' : 'WALK_IN',
            status: 'IN_PROGRESS',
            optometristId: entry.assignedClinicianId ?? context.userId,
            startedAt: new Date(),
            createdById: context.userId,
          },
        });
      }

      return { queueEntry: updatedEntry, encounter };
    });
  }

  async completeEntry(context: FullTenantContext, id: string) {
    const entry = await this.prisma.clinicQueueEntry.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId: context.activeBranchId!,
      },
    });
    if (!entry) {
      throw new NotFoundException('Queue entry not found');
    }
    return this.prisma.$transaction(async (tx) => {
      if (entry.appointmentId) {
        await tx.appointment.update({
          where: { id: entry.appointmentId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      }
      return tx.clinicQueueEntry.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    });
  }
}
