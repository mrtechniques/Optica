import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { UpdateClinicSettingsDto } from './dto/clinic.dto';

@Injectable()
export class ClinicSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(context: FullTenantContext) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const existing = await this.prisma.clinicSettings.findUnique({
      where: { branchId },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.clinicSettings.create({
      data: {
        organizationId: context.organizationId,
        branchId,
      },
    });
  }

  async updateSettings(
    context: FullTenantContext,
    dto: UpdateClinicSettingsDto,
  ) {
    const current = await this.getSettings(context);
    return this.prisma.clinicSettings.update({
      where: { id: current.id },
      data: {
        defaultAppointmentDurationMin:
          dto.defaultAppointmentDurationMin ??
          current.defaultAppointmentDurationMin,
        defaultPrescriptionValidDays:
          dto.defaultPrescriptionValidDays ??
          current.defaultPrescriptionValidDays,
        requireDoctorReviewForComp:
          dto.requireDoctorReviewForComp ?? current.requireDoctorReviewForComp,
        queuePrefix: dto.queuePrefix ?? current.queuePrefix,
        operatingHours:
          dto.operatingHours !== undefined
            ? (dto.operatingHours as Prisma.InputJsonValue)
            : (current.operatingHours as Prisma.InputJsonValue),
        allowedAppointmentTypes:
          dto.allowedAppointmentTypes !== undefined
            ? (dto.allowedAppointmentTypes as Prisma.InputJsonValue)
            : (current.allowedAppointmentTypes as Prisma.InputJsonValue),
      },
    });
  }

  async getDashboardSummary(context: FullTenantContext) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayDate = new Date(todayStr);

    const [
      todaysAppointments,
      waitingQueue,
      inProgressEncounters,
      completedEncountersToday,
      issuedPrescriptionsToday,
    ] = await Promise.all([
      this.prisma.appointment.count({
        where: {
          organizationId: context.organizationId,
          branchId,
          appointmentDate: todayDate,
        },
      }),
      this.prisma.clinicQueueEntry.count({
        where: {
          organizationId: context.organizationId,
          branchId,
          queueDate: todayDate,
          status: { in: ['WAITING', 'CALLED'] },
        },
      }),
      this.prisma.clinicalEncounter.count({
        where: {
          organizationId: context.organizationId,
          branchId,
          status: { in: ['OPEN', 'IN_PROGRESS', 'REVIEW_PENDING'] },
        },
      }),
      this.prisma.clinicalEncounter.count({
        where: {
          organizationId: context.organizationId,
          branchId,
          status: 'COMPLETED',
          completedAt: { gte: todayDate },
        },
      }),
      this.prisma.prescription.count({
        where: {
          organizationId: context.organizationId,
          branchId,
          status: 'ISSUED',
          issuedDate: todayDate,
        },
      }),
    ]);

    return {
      todaysAppointments,
      waitingQueue,
      inProgressEncounters,
      completedEncountersToday,
      issuedPrescriptionsToday,
    };
  }
}
