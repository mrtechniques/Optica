import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { PrescriptionStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { CreatePrescriptionDto } from './dto/clinic.dto';
import { PrescriptionsService } from './prescriptions.service';

@ApiTags('Clinic Prescriptions')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic/prescriptions')
export class PrescriptionsController {
  constructor(private readonly prescriptionsService: PrescriptionsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'List prescriptions in active branch' })
  listPrescriptions(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: PrescriptionStatus,
    @Query('patientId') patientId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.prescriptionsService.listPrescriptions(context, {
      status,
      patientId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_CREATE_PRESCRIPTION)
  @ApiOperation({ summary: 'Create a draft optical prescription' })
  createDraft(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreatePrescriptionDto,
  ) {
    return this.prescriptionsService.createDraft(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @ApiOperation({ summary: 'Get prescription details' })
  getPrescription(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.prescriptionsService.getPrescription(context, id);
  }

  @Post(':id/issue')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_ISSUE_PRESCRIPTION)
  @ApiOperation({ summary: 'Issue a draft prescription (makes it immutable)' })
  issuePrescription(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.prescriptionsService.issuePrescription(context, id);
  }

  @Post(':id/amend')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_AMEND_PRESCRIPTION)
  @ApiOperation({
    summary: 'Amend an issued prescription by creating a replacement',
  })
  amendPrescription(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePrescriptionDto,
  ) {
    return this.prescriptionsService.amendPrescription(context, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_AMEND_PRESCRIPTION)
  @ApiOperation({ summary: 'Cancel a prescription' })
  cancelPrescription(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.prescriptionsService.cancelPrescription(context, id);
  }

  @Get(':id/print')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiOperation({ summary: 'Render printable HTML optical prescription' })
  async printPrescription(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const rx = await this.prescriptionsService.getPrescription(context, id);
    return this.prescriptionsService.renderPrintableHtml(rx);
  }
}
