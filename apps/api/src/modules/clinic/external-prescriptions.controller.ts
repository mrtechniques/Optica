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
import { ExternalPrescriptionStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateExternalPrescriptionDto,
  RejectExternalPrescriptionDto,
} from './dto/clinic.dto';
import { ExternalPrescriptionsService } from './external-prescriptions.service';

@ApiTags('Clinic External Prescriptions')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/external-prescriptions')
export class ExternalPrescriptionsController {
  constructor(
    private readonly externalRxService: ExternalPrescriptionsService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'List external prescriptions in active branch' })
  list(
    @TenantContext() context: FullTenantContext,
    @Query('verificationStatus')
    verificationStatus?: ExternalPrescriptionStatus,
    @Query('patientId') patientId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.externalRxService.listExternalPrescriptions(context, {
      verificationStatus,
      patientId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CREATE_PRESCRIPTION)
  @ApiOperation({ summary: 'Register an external prescription' })
  register(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateExternalPrescriptionDto,
  ) {
    return this.externalRxService.registerExternalPrescription(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'Get external prescription details' })
  getOne(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.externalRxService.getExternalPrescription(context, id);
  }

  @Post(':id/verify')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VERIFY_EXTERNAL_PRESCRIPTION)
  @ApiOperation({ summary: 'Verify an external prescription for dispensing' })
  verify(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.externalRxService.verifyExternalPrescription(context, id);
  }

  @Post(':id/reject')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VERIFY_EXTERNAL_PRESCRIPTION)
  @ApiOperation({ summary: 'Reject an invalid external prescription' })
  reject(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectExternalPrescriptionDto,
  ) {
    return this.externalRxService.rejectExternalPrescription(context, id, dto);
  }
}
