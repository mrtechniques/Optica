import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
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
import { AssignEmployeeBranchesDto } from './dto/employee-branch.dto';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'List organization employees and their branch allocations',
  })
  listEmployees(@TenantContext() context: FullTenantContext) {
    return this.employeesService.listEmployees(context);
  }

  @Get(':userId/branches')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary:
      'View all branches assigned to an employee in current organization',
  })
  getEmployeeBranches(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.employeesService.getEmployeeBranches(context, userId);
  }

  @Post(':userId/branches')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_UPDATE)
  @ApiOperation({
    summary:
      'Assign an employee to one or multiple branches in current organization',
  })
  assignBranches(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignEmployeeBranchesDto,
  ) {
    return this.employeesService.assignEmployeeBranches(context, userId, dto);
  }

  @Delete(':userId/branches/:branchId')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_UPDATE)
  @ApiOperation({
    summary: 'Remove an employee from a branch in current organization',
  })
  removeBranch(
    @TenantContext() context: FullTenantContext,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.employeesService.removeEmployeeBranch(
      context,
      userId,
      branchId,
    );
  }
}
