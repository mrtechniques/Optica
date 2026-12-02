import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  AssignRolePermissionsDto,
  CreateRoleDto,
  DuplicateRoleDto,
  UpdateRoleDto,
  UpdateRoleStatusDto,
} from './dto/role.dto';
import { RolesService } from './roles.service';

@ApiTags('Roles')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.ROLES)
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_READ)
  @ApiOperation({ summary: 'List all organization and branch roles' })
  listRoles(@TenantContext() context: FullTenantContext) {
    return this.rolesService.listRoles(context);
  }

  @Get(':roleId')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_READ)
  @ApiOperation({
    summary: 'View role details, permissions, and assigned employees',
  })
  getRole(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.rolesService.getRoleDetails(context, roleId);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_CREATE)
  @ApiOperation({ summary: 'Create a custom organization or branch role' })
  createRole(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.createRole(context, dto);
  }

  @Patch(':roleId')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_UPDATE)
  @ApiOperation({ summary: 'Update custom role metadata or permissions' })
  updateRole(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rolesService.updateRole(context, roleId, dto);
  }

  @Post(':roleId/duplicate')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_CREATE)
  @ApiOperation({
    summary: 'Duplicate an existing role into a new custom role',
  })
  duplicateRole(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: DuplicateRoleDto,
  ) {
    return this.rolesService.duplicateRole(context, roleId, dto);
  }

  @Patch(':roleId/status')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_UPDATE)
  @ApiOperation({ summary: 'Activate or deactivate a custom role' })
  updateStatus(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: UpdateRoleStatusDto,
  ) {
    return this.rolesService.updateRoleStatus(context, roleId, dto.isActive);
  }

  @Put(':roleId/permissions')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_ASSIGN_PERMISSIONS)
  @ApiOperation({ summary: 'Replace permissions assigned to a role' })
  assignPermissions(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: AssignRolePermissionsDto,
  ) {
    return this.rolesService.assignPermissions(
      context,
      roleId,
      dto.permissionKeys,
    );
  }

  @Delete(':roleId')
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_DELETE)
  @ApiOperation({ summary: 'Delete an unused custom role' })
  deleteRole(
    @TenantContext() context: FullTenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.rolesService.deleteRole(context, roleId);
  }
}
