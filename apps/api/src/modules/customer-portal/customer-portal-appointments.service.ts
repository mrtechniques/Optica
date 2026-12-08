import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, AppointmentType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CustomerPortalAccessService } from './customer-portal-access.service';
import {
  PortalBookAppointmentDto,
  PortalCancelAppointmentDto,
  PortalRescheduleAppointmentDto,
} from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalAppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: CustomerPortalAccessService,
  ) {}

  async listBranches(organizationId: string) {
    return this.prisma.branch.findMany({
      where: { organizationId, isActive: true, deletedAt: null },
      orderBy: [{ isHeadquarters: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        code: true,
        city: true,
        state: true,
        phone: true,
      },
    });
  }

  async listAppointments(organizationId: string, customerId: string) {
    const patientIds = await this.accessService.getAuthorizedPatientIds(
      organizationId,
      customerId,
    );

    return this.prisma.appointment.findMany({
      where: {
        organizationId,
        OR: [
          { bookingCustomerId: customerId },
          ...(patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
        ],
      },
      orderBy: [{ appointmentDate: 'desc' }, { startTime: 'desc' }],
      select: {
        id: true,
        appointmentNumber: true,
        appointmentDate: true,
        startTime: true,
        endTime: true,
        appointmentType: true,
        status: true,
        reason: true,
        notes: true,
        cancellationReason: true,
        branch: { select: { id: true, name: true, city: true } },
        patient: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }

  async getAppointment(
    organizationId: string,
    customerId: string,
    appointmentId: string,
  ) {
    const patientIds = await this.accessService.getAuthorizedPatientIds(
      organizationId,
      customerId,
    );

    const apt = await this.prisma.appointment.findFirst({
      where: {
        id: appointmentId,
        organizationId,
        OR: [
          { bookingCustomerId: customerId },
          ...(patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
        ],
      },
      select: {
        id: true,
        appointmentNumber: true,
        appointmentDate: true,
        startTime: true,
        endTime: true,
        appointmentType: true,
        status: true,
        reason: true,
        notes: true,
        cancellationReason: true,
        branch: { select: { id: true, name: true, city: true, phone: true } },
        patient: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    if (!apt) {
      throw new NotFoundException('Appointment not found');
    }
    return apt;
  }

  async bookAppointment(
    organizationId: string,
    customerId: string,
    dto: PortalBookAppointmentDto,
  ) {
    const branch = await this.prisma.branch.findFirst({
      where: {
        id: dto.branchId,
        organizationId,
        isActive: true,
        deletedAt: null,
      },
    });
    if (!branch) {
      throw new NotFoundException(
        'Active branch not found in this organization',
      );
    }

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (endTime <= startTime) {
      throw new BadRequestException(
        'Appointment end time must be after start time',
      );
    }

    let targetPatientId = dto.patientId;
    if (targetPatientId) {
      await this.accessService.assertPatientAccess(
        organizationId,
        customerId,
        targetPatientId,
      );
    } else {
      const ownPatient = await this.prisma.patient.findFirst({
        where: { organizationId, customerId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (ownPatient) {
        targetPatientId = ownPatient.id;
      } else {
        const cust = await this.prisma.customer.findUnique({
          where: { id: customerId },
        });
        if (!cust) {
          throw new NotFoundException('Customer record not found');
        }
        const createdPatient = await this.prisma.patient.create({
          data: {
            organizationId,
            customerId,
            patientNumber: `PAT-${Date.now().toString(36).toUpperCase()}`,
            firstName: cust.firstName,
            lastName: cust.lastName,
            dateOfBirth: cust.dateOfBirth,
            gender: cust.gender,
            primaryContact: cust.primaryPhone,
          },
        });
        targetPatientId = createdPatient.id;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const overlapping = await tx.appointment.findFirst({
        where: {
          organizationId,
          branchId: dto.branchId,
          patientId: targetPatientId,
          status: { in: ['REQUESTED', 'CONFIRMED', 'CHECKED_IN'] },
          startTime: { lt: endTime },
          endTime: { gt: startTime },
        },
      });
      if (overlapping) {
        throw new ConflictException(
          'An overlapping appointment already exists for this time slot',
        );
      }

      const appointmentNumber = `APT-P-${Date.now().toString(36).toUpperCase()}`;
      return tx.appointment.create({
        data: {
          organizationId,
          branchId: dto.branchId,
          patientId: targetPatientId,
          appointmentNumber,
          appointmentDate: new Date(dto.appointmentDate),
          startTime,
          endTime,
          appointmentType:
            (dto.appointmentType as AppointmentType) || 'ROUTINE_EYE_TEST',
          status: 'REQUESTED',
          bookingCustomerId: customerId,
          reason: dto.reason?.trim() ?? null,
          notes: dto.notes?.trim() ?? null,
        },
        select: {
          id: true,
          appointmentNumber: true,
          appointmentDate: true,
          startTime: true,
          endTime: true,
          appointmentType: true,
          status: true,
          branch: { select: { id: true, name: true } },
        },
      });
    });
  }

  async cancelAppointment(
    organizationId: string,
    customerId: string,
    appointmentId: string,
    dto: PortalCancelAppointmentDto,
  ) {
    const apt = await this.getAppointment(
      organizationId,
      customerId,
      appointmentId,
    );
    if (!['REQUESTED', 'CONFIRMED'].includes(apt.status)) {
      throw new BadRequestException(
        `Cannot cancel appointment in status ${apt.status}`,
      );
    }

    return this.prisma.appointment.update({
      where: { id: apt.id },
      data: {
        status: AppointmentStatus.CANCELLED,
        cancellationReason: dto.reason.trim(),
      },
      select: {
        id: true,
        appointmentNumber: true,
        status: true,
        cancellationReason: true,
      },
    });
  }

  async rescheduleAppointment(
    organizationId: string,
    customerId: string,
    appointmentId: string,
    dto: PortalRescheduleAppointmentDto,
  ) {
    const apt = await this.getAppointment(
      organizationId,
      customerId,
      appointmentId,
    );
    if (!['REQUESTED', 'CONFIRMED'].includes(apt.status)) {
      throw new BadRequestException(
        `Cannot reschedule appointment in status ${apt.status}`,
      );
    }

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (endTime <= startTime) {
      throw new BadRequestException('End time must be after start time');
    }

    return this.prisma.appointment.update({
      where: { id: apt.id },
      data: {
        appointmentDate: new Date(dto.appointmentDate),
        startTime,
        endTime,
        status: AppointmentStatus.REQUESTED,
        notes: dto.reason ? `Rescheduled: ${dto.reason.trim()}` : apt.notes,
      },
      select: {
        id: true,
        appointmentNumber: true,
        appointmentDate: true,
        startTime: true,
        endTime: true,
        status: true,
      },
    });
  }
}
