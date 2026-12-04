import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { EncounterStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateEncounterDto,
  RecordMeasurementDto,
  RecordRefractionDto,
  RecordVisualAcuityDto,
  UpdateEncounterDto,
} from './dto/clinic.dto';
import { EncountersService } from './encounters.service';

@ApiTags('Clinic Encounters')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/encounters')
export class EncountersController {
  constructor(private readonly encountersService: EncountersService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'List clinical encounters in active branch' })
  listEncounters(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: EncounterStatus,
    @Query('patientId') patientId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.encountersService.listEncounters(context, {
      status,
      patientId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_START_ENCOUNTER)
  @ApiOperation({ summary: 'Create a new clinical encounter' })
  createEncounter(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateEncounterDto,
  ) {
    return this.encountersService.createEncounter(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({
    summary:
      'Get clinical encounter with visual acuity, refraction, and measurements',
  })
  getEncounter(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.encountersService.getEncounter(context, id);
  }

  @Patch(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_UPDATE_ENCOUNTER)
  @ApiOperation({
    summary: 'Update draft clinical encounter notes and chief complaint',
  })
  updateEncounter(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEncounterDto,
  ) {
    return this.encountersService.updateEncounter(context, id, dto);
  }

  @Post(':id/start')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_START_ENCOUNTER)
  @ApiOperation({ summary: 'Start clinical encounter' })
  startEncounter(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.encountersService.startEncounter(context, id);
  }

  @Post(':id/complete')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_COMPLETE_ENCOUNTER)
  @ApiOperation({ summary: 'Complete clinical encounter' })
  completeEncounter(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.encountersService.completeEncounter(context, id);
  }

  @Post(':id/visual-acuity')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_RECORD_VISUAL_ACUITY)
  @ApiOperation({ summary: 'Record OD/OS/OU visual acuity measurements' })
  recordVisualAcuity(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordVisualAcuityDto,
  ) {
    return this.encountersService.recordVisualAcuity(context, id, dto);
  }

  @Post(':id/refraction')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_RECORD_REFRACTION)
  @ApiOperation({
    summary: 'Record objective, subjective, or final refraction',
  })
  recordRefraction(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordRefractionDto,
  ) {
    return this.encountersService.recordRefraction(context, id, dto);
  }

  @Post(':id/measurements')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_RECORD_MEASUREMENTS)
  @ApiOperation({
    summary: 'Record IOP, pupil, motility, or segment measurement',
  })
  recordMeasurement(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordMeasurementDto,
  ) {
    return this.encountersService.recordMeasurement(context, id, dto);
  }

  @Get(':id/measurements')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'List examination measurements for an encounter' })
  listMeasurements(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.encountersService.listMeasurements(context, id);
  }
}
