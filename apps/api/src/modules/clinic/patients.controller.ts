import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { PatientStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  AddMedicalHistoryDto,
  AddRepresentativeDto,
  CreateClinicalDocumentDto,
  CreatePatientDto,
  UpdatePatientDto,
} from './dto/clinic.dto';
import { PatientsService } from './patients.service';

@ApiTags('Clinic Patients')
@ApiBearerAuth()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_BASIC)
  @ApiOperation({ summary: 'List clinic patients in organization' })
  listPatients(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: PatientStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.patientsService.listPatients(context, {
      status,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_REGISTER_PATIENT)
  @ApiOperation({ summary: 'Register a new clinical patient profile' })
  createPatient(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreatePatientDto,
  ) {
    return this.patientsService.createPatient(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_BASIC)
  @ApiOperation({
    summary: 'Get patient profile (clinical fields gated by permission)',
  })
  getPatient(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.getPatient(context, id);
  }

  @Patch(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_REGISTER_PATIENT)
  @ApiOperation({ summary: 'Update patient profile' })
  updatePatient(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patientsService.updatePatient(context, id, dto);
  }

  @Get(':id/representatives')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_BASIC)
  @ApiOperation({
    summary: 'List patient guardians & authorized representatives',
  })
  listRepresentatives(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.listRepresentatives(context, id);
  }

  @Post(':id/representatives')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_REGISTER_PATIENT)
  @ApiOperation({
    summary: 'Link an authorized representative or guardian to a patient',
  })
  addRepresentative(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddRepresentativeDto,
  ) {
    return this.patientsService.addRepresentative(context, id, dto);
  }

  @Delete(':id/representatives/:representativeId')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_REGISTER_PATIENT)
  @ApiOperation({ summary: 'Revoke a patient representative authorization' })
  removeRepresentative(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('representativeId', ParseUUIDPipe) representativeId: string,
  ) {
    return this.patientsService.removeRepresentative(
      context,
      id,
      representativeId,
    );
  }

  @Get(':id/history')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_MEDICAL_HISTORY)
  @ApiOperation({ summary: 'View structured patient medical & ocular history' })
  listHistory(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.listMedicalHistory(context, id);
  }

  @Post(':id/history')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_MANAGE_MEDICAL_HISTORY)
  @ApiOperation({ summary: 'Add a medical history entry for a patient' })
  addHistory(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMedicalHistoryDto,
  ) {
    return this.patientsService.addMedicalHistory(context, id, dto);
  }

  @Get(':id/appointments')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS)
  @ApiOperation({ summary: 'List patient appointments' })
  getAppointments(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.getPatientAppointments(context, id);
  }

  @Get(':id/prescriptions')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'List patient in-house and external prescriptions' })
  getPrescriptions(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.getPatientPrescriptions(context, id);
  }

  @Get(':id/documents')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_DOCUMENTS)
  @ApiOperation({ summary: 'List patient clinical document references' })
  listDocuments(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.listDocuments(context, id);
  }

  @Post(':id/documents')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_UPLOAD_DOCUMENTS)
  @ApiOperation({
    summary: 'Register a clinical document reference for a patient',
  })
  addDocument(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateClinicalDocumentDto,
  ) {
    return this.patientsService.addDocument(context, id, dto);
  }
}
