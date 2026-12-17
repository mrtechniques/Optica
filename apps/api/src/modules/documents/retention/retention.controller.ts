import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import {
  type AuthenticatedUser,
  CurrentUser,
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../../common/decorators/security.decorators';
import { StaffAccessContext } from '../access/document-access.service';
import {
  CreateOrgRetentionPolicyDto,
  DeactivateRetentionPolicyDto,
  RecomputeDocumentRetentionDto,
  UpdateOrgRetentionPolicyDto,
} from './retention.dto';
import { RetentionPolicyService } from './retention-policy.service';

@ApiTags('Document Retention')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@ApiHeader({ name: CONTEXT_HEADERS.BRANCH_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents')
export class RetentionController {
  constructor(private readonly retentionService: RetentionPolicyService) {}

  private buildCtx(
    context: FullTenantContext,
    user: AuthenticatedUser,
    req: Request,
  ): StaffAccessContext {
    return {
      organizationId: context.organizationId,
      branchId: context.activeBranchId ?? null,
      userId: user.userId,
      permissions: context.permissions ?? [],
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    };
  }

  @Get('retention-policies')
  @ApiOperation({ summary: 'List organization document retention policies' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_VIEW)
  listPolicies(
    @TenantContext() context: FullTenantContext,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.retentionService.listOrgPolicies(
      context.organizationId,
      includeInactive === 'true',
    );
  }

  @Post('retention-policies')
  @ApiOperation({
    summary:
      'Create an organization document retention policy (enforcing platform minimum floors)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_MANAGE)
  createPolicy(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Body() dto: CreateOrgRetentionPolicyDto,
  ) {
    return this.retentionService.createOrgPolicy(
      this.buildCtx(context, user, req),
      dto,
    );
  }

  @Patch('retention-policies/:policyId')
  @ApiOperation({
    summary:
      'Update an organization retention policy by creating a new policy version',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_MANAGE)
  updatePolicy(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Req() req: Request,
    @Body() dto: UpdateOrgRetentionPolicyDto,
  ) {
    return this.retentionService.updateOrgPolicy(
      this.buildCtx(context, user, req),
      policyId,
      dto,
    );
  }

  @Post('retention-policies/:policyId/deactivate')
  @ApiOperation({ summary: 'Deactivate an organization retention policy' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_MANAGE)
  deactivatePolicy(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Req() req: Request,
    @Body() dto: DeactivateRetentionPolicyDto,
  ) {
    return this.retentionService.deactivateOrgPolicy(
      this.buildCtx(context, user, req),
      policyId,
      dto.reason,
    );
  }

  @Post(':documentId/retention/recompute')
  @ApiOperation({
    summary:
      'Explicitly recompute document retention snapshot against current policies (never shortens locked baseline)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_RECOMPUTE)
  recomputeDocumentRetention(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
    @Body() dto: RecomputeDocumentRetentionDto,
  ) {
    return this.retentionService.recomputeDocumentRetention(
      this.buildCtx(context, user, req),
      documentId,
      dto.reason,
      dto.approvedAnchorDate ? new Date(dto.approvedAnchorDate) : null,
    );
  }
}
