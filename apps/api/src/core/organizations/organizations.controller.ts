import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CONTEXT_HEADERS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type FullTenantContext,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('current')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Get current organization profile, branch usage, and subscription',
  })
  getCurrent(@TenantContext() context: FullTenantContext) {
    return this.organizationsService.getCurrentOrganization(context);
  }

  @Patch('current')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Update current organization business, GST, and regional settings',
  })
  updateCurrent(
    @TenantContext() context: FullTenantContext,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.updateCurrentOrganization(context, dto);
  }

  @Get('current/branches')
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_READ)
  @ApiOperation({
    summary: 'List organization branches visible to current user',
  })
  getBranches(@TenantContext() context: FullTenantContext) {
    return this.organizationsService.getOrganizationBranches(context);
  }

  @Get('current/members')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'List members and branch allocations for current organization',
  })
  getMembers(@TenantContext() context: FullTenantContext) {
    return this.organizationsService.getOrganizationMembers(context);
  }
}
