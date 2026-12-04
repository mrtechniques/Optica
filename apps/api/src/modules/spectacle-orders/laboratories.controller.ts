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
import { LaboratoryStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateLaboratoryDto,
  UpdateLaboratoryStatusDto,
} from './dto/spectacle-orders.dto';
import { LaboratoriesService } from './laboratories.service';

@ApiTags('Optical Laboratories')
@ApiBearerAuth()
@RequireModule(OPTICA_MODULE_KEYS.LABORATORIES)
@Controller('laboratories')
export class LaboratoriesController {
  constructor(private readonly labsService: LaboratoriesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'List optical laboratories in organization' })
  listLaboratories(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: LaboratoryStatus,
    @Query('search') search?: string,
  ) {
    return this.labsService.listLaboratories(context, { status, search });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_MANAGE_LABORATORIES)
  @ApiOperation({ summary: 'Register an outsourced optical laboratory' })
  createLaboratory(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateLaboratoryDto,
  ) {
    return this.labsService.createLaboratory(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'Get optical laboratory details' })
  getLaboratory(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.labsService.getLaboratory(context, id);
  }

  @Patch(':id/status')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_MANAGE_LABORATORIES)
  @ApiOperation({
    summary: 'Update optical laboratory active/inactive/blocked status',
  })
  updateStatus(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLaboratoryStatusDto,
  ) {
    return this.labsService.updateStatus(context, id, dto);
  }
}
