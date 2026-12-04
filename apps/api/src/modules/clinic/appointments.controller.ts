import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { AppointmentStatus, AppointmentType } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { AppointmentsService } from './appointments.service';
import {
  CancelAppointmentDto,
  CreateAppointmentDto,
  RescheduleAppointmentDto,
} from './dto/clinic.dto';

@ApiTags('Clinic Appointments')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS)
  @ApiOperation({ summary: 'List clinic appointments in active branch' })
  listAppointments(
    @TenantContext() context: FullTenantContext,
    @Query('date') date?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('appointmentType') appointmentType?: AppointmentType,
    @Query('clinicianId') clinicianId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.appointmentsService.listAppointments(context, {
      date,
      status,
      appointmentType,
      clinicianId,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CREATE_APPOINTMENT)
  @ApiOperation({
    summary: 'Schedule a clinic appointment with conflict detection',
  })
  createAppointment(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateAppointmentDto,
  ) {
    return this.appointmentsService.createAppointment(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS)
  @ApiOperation({ summary: 'Get clinic appointment details' })
  getAppointment(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.getAppointment(context, id);
  }

  @Post(':id/confirm')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_UPDATE_APPOINTMENT)
  @ApiOperation({ summary: 'Confirm a requested appointment' })
  confirmAppointment(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.confirmAppointment(context, id);
  }

  @Post(':id/reschedule')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_UPDATE_APPOINTMENT)
  @ApiOperation({
    summary: 'Reschedule an appointment with clinician conflict check',
  })
  rescheduleAppointment(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleAppointmentDto,
  ) {
    return this.appointmentsService.rescheduleAppointment(context, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CANCEL_APPOINTMENT)
  @ApiOperation({ summary: 'Cancel an appointment' })
  cancelAppointment(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.appointmentsService.cancelAppointment(context, id, dto);
  }

  @Post(':id/no-show')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CANCEL_APPOINTMENT)
  @ApiOperation({ summary: 'Mark an appointment as no-show' })
  markNoShow(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.markNoShow(context, id);
  }

  @Post(':id/check-in')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CHECKIN_PATIENT)
  @ApiOperation({
    summary: 'Check in an appointment and add to reception queue',
  })
  checkInAppointment(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.checkInAppointment(context, id);
  }
}
