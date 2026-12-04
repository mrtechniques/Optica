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
import { ClinicQueueStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { ClinicQueueService } from './clinic-queue.service';

@ApiTags('Clinic Queue')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/queue')
export class ClinicQueueController {
  constructor(private readonly queueService: ClinicQueueService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS)
  @ApiOperation({
    summary: 'List reception queue entries for active branch and date',
  })
  listQueue(
    @TenantContext() context: FullTenantContext,
    @Query('date') date?: string,
    @Query('status') status?: ClinicQueueStatus,
  ) {
    return this.queueService.listQueue(context, { date, status });
  }

  @Post('walk-in')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CHECKIN_PATIENT)
  @ApiOperation({
    summary: 'Register a walk-in patient directly into the reception queue',
  })
  walkInCheckIn(
    @TenantContext() context: FullTenantContext,
    @Body() body: { patientId: string; assignedClinicianId?: string | null },
  ) {
    return this.queueService.walkInCheckIn(context, body);
  }

  @Post(':id/call')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CHECKIN_PATIENT)
  @ApiOperation({ summary: 'Call next patient in queue' })
  callEntry(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queueService.callEntry(context, id);
  }

  @Post(':id/start')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_START_ENCOUNTER)
  @ApiOperation({ summary: 'Start clinical consultation from queue entry' })
  startConsultation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queueService.startConsultation(context, id);
  }

  @Post(':id/complete')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CHECKIN_PATIENT)
  @ApiOperation({ summary: 'Mark queue entry completed' })
  completeEntry(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queueService.completeEntry(context, id);
  }
}
