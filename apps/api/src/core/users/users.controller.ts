import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  AssignUserRolesDto,
  ListUsersQueryDto,
  SuspendUserDto,
  UpdateUserDto,
} from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('Users & Employees')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.USERS)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'List, search, and filter employees in the active organization',
  })
  listUsers(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListUsersQueryDto,
  ) {
    return this.usersService.listUsers(context, query);
  }

  @Get(':userId')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary:
      'Get full employee profile, branch access, roles, effective permissions, and audit history',
  })
  getUser(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.usersService.getUserDetails(context, userId);
  }

  @Patch(':userId')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_UPDATE)
  @ApiOperation({ summary: 'Update employee details and default branch' })
  updateUser(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(context, userId, dto);
  }

  @Post(':userId/roles')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES)
  @ApiOperation({
    summary:
      'Assign multiple organization-wide or branch-specific roles to an employee',
  })
  assignRoles(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignUserRolesDto,
  ) {
    return this.usersService.assignUserRoles(context, userId, dto);
  }

  @Delete(':userId/roles/:userRoleId')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES)
  @ApiOperation({ summary: 'Remove an assigned role from an employee' })
  removeRole(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('userRoleId', ParseUUIDPipe) userRoleId: string,
  ) {
    return this.usersService.removeUserRole(context, userId, userRoleId);
  }

  @Get(':userId/effective-permissions')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary:
      'Resolve effective permissions for an employee in organization or branch scope',
  })
  getEffectivePermissions(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.usersService.getEffectivePermissions(context, userId, branchId);
  }

  @Post(':userId/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_SUSPEND)
  @ApiOperation({
    summary: 'Suspend employee access and revoke active sessions',
  })
  suspendUser(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SuspendUserDto,
  ) {
    return this.usersService.suspendUser(context, userId, dto.reason);
  }

  @Post(':userId/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_SUSPEND)
  @ApiOperation({ summary: 'Reactivate a suspended or deactivated membership' })
  reactivateUser(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.usersService.reactivateUser(context, userId);
  }

  @Post(':userId/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_DEACTIVATE)
  @ApiOperation({
    summary: 'Soft-deactivate employee membership and revoke active sessions',
  })
  deactivateUser(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.usersService.deactivateUser(context, userId);
  }
}
