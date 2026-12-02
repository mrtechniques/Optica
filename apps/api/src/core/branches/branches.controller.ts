import {
  Body,
  Controller,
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
  RequireBranch,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';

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
  listBranches(@TenantContext() context: FullTenantContext) {
    return this.branchesService.listAuthorizedBranches(context);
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
