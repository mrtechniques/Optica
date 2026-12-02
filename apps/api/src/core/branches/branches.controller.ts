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
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CONTEXT_HEADERS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type FullTenantContext,
  RequireBranch,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import {
  AssignBranchManagerDto,
  UpdateBranchDto,
  UpdateBranchStatusDto,
} from './dto/update-branch.dto';

@ApiTags('Branches')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_READ)
  @ApiOperation({
    summary: 'List branches authorized for current user in active organization',
  })
  listBranches(
    @TenantContext() context: FullTenantContext,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.branchesService.listAuthorizedBranches(
      context,
      includeInactive === 'true',
    );
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_CREATE)
  @ApiOperation({
    summary: 'Create a new branch subject to subscription branch limit',
  })
  createBranch(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateBranchDto,
  ) {
    return this.branchesService.createBranch(context, dto);
  }

  @Get(':branchId')
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_READ)
  @ApiOperation({ summary: 'Get branch details within active organization' })
  getBranch(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.branchesService.getBranchDetails(context, branchId);
  }

  @Patch(':branchId')
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_UPDATE)
  @ApiOperation({ summary: 'Update branch profile and configuration' })
  updateBranch(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.branchesService.updateBranch(context, branchId, dto);
  }

  @Patch(':branchId/status')
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_UPDATE)
  @ApiOperation({ summary: 'Activate or deactivate a branch' })
  updateStatus(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: UpdateBranchStatusDto,
  ) {
    return this.branchesService.updateBranchStatus(
      context,
      branchId,
      dto.isActive,
    );
  }

  @Post(':branchId/manager')
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_UPDATE)
  @ApiOperation({ summary: 'Assign or change the primary branch manager' })
  assignManager(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: AssignBranchManagerDto,
  ) {
    return this.branchesService.assignBranchManager(
      context,
      branchId,
      dto.userId,
    );
  }

  @Get(':branchId/employees')
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_READ)
  @ApiOperation({ summary: 'List employees allocated to a branch' })
  getBranchEmployees(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.branchesService.getBranchEmployees(context, branchId);
  }

  @Get(':branchId/context')
  @RequireBranch()
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_READ)
  @ApiHeader({
    name: CONTEXT_HEADERS.BRANCH_ID,
    required: true,
    description: 'Target branch UUID',
  })
  @ApiOperation({
    summary: 'Resolve and verify branch-scoped access and permissions',
  })
  getBranchContext(
    @TenantContext() context: FullTenantContext,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.branchesService.getBranchContext(context, branchId);
  }
}
