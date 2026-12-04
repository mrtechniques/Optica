import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { ClinicSettingsService } from './clinic-settings.service';
import { UpdateClinicSettingsDto } from './dto/clinic.dto';

@ApiTags('Clinic Settings & Dashboard')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.CLINIC)
@Controller('clinic')
export class ClinicSettingsController {
  constructor(private readonly settingsService: ClinicSettingsService) {}

  @Get('dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get branch clinic dashboard metrics' })
  getDashboard(@TenantContext() context: FullTenantContext) {
    return this.settingsService.getDashboardSummary(context);
  }

  @Get('settings')
  @RequirePermissions(OPTICA_PERMISSIONS.CLINIC_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get branch clinic settings' })
  getSettings(@TenantContext() context: FullTenantContext) {
    return this.settingsService.getSettings(context);
  }

  @Patch('settings')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({ summary: 'Update branch clinic settings' })
  updateSettings(
    @TenantContext() context: FullTenantContext,
    @Body() dto: UpdateClinicSettingsDto,
  ) {
    return this.settingsService.updateSettings(context, dto);
  }
}
