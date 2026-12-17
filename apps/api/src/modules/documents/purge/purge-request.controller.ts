import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import type { StaffAccessContext } from '../access/document-access.service';
import {
  CreatePurgeRequestDto,
  DecidePurgeRequestDto,
  ListPurgeRequestsQueryDto,
} from './purge-request.dto';
import { PurgeRequestService } from './purge-request.service';
import { PurgeTaskService } from './purge-task.service';
import { StorageConfigService } from '../storage/storage-config.service';

@ApiTags('Document Purge Requests')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@ApiHeader({ name: CONTEXT_HEADERS.BRANCH_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents')
export class PurgeRequestController {
  constructor(
    private readonly purgeRequestService: PurgeRequestService,
    private readonly purgeTaskService: PurgeTaskService,
    private readonly storageConfig: StorageConfigService,
  ) {}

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

  @Post(':documentId/purge-requests')
  @ApiOperation({
    summary:
      'Create a durable permanent-deletion approval request for a soft-deleted document (no physical deletion)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_CREATE)
  createPurgeRequest(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
    @Body() dto: CreatePurgeRequestDto,
  ) {
    return this.purgeRequestService.createPurgeRequest(
      this.buildCtx(context, user, req),
      documentId,
      dto,
    );
  }

  @Get('purge-requests')
  @ApiOperation({ summary: 'List document purge requests in organization' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW)
  listPurgeRequests(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListPurgeRequestsQueryDto,
  ) {
    return this.purgeRequestService.listPurgeRequests(
      context.organizationId,
      query,
    );
  }

  @Get('purge-requests/:id')
  @ApiOperation({ summary: 'Get document purge request details' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW)
  getPurgeRequest(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.purgeRequestService.getPurgeRequest(context.organizationId, id);
  }

  @Post('purge-requests/:id/approve')
  @ApiOperation({
    summary:
      'Approve a document purge request after revalidating eligibility (transitions document to DELETION_PENDING; no physical deletion)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE)
  approvePurgeRequest(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: DecidePurgeRequestDto,
  ) {
    return this.purgeRequestService.approvePurgeRequest(
      this.buildCtx(context, user, req),
      id,
      dto,
    );
  }

  @Post('purge-requests/:id/reject')
  @ApiOperation({ summary: 'Reject a pending document purge request' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_REJECT)
  rejectPurgeRequest(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: DecidePurgeRequestDto,
  ) {
    return this.purgeRequestService.rejectPurgeRequest(
      this.buildCtx(context, user, req),
      id,
      dto,
    );
  }

  @Post('purge-requests/:id/cancel')
  @ApiOperation({
    summary:
      'Cancel a pending or pre-execution approved document purge request',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_CANCEL)
  cancelPurgeRequest(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: DecidePurgeRequestDto,
  ) {
    return this.purgeRequestService.cancelPurgeRequest(
      this.buildCtx(context, user, req),
      id,
      dto,
    );
  }

  @Post('purge-requests/:id/tasks')
  @ApiOperation({
    summary: 'Create a durable purge task for an approved purge request',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE)
  createPurgeTask(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.purgeTaskService.createTaskForApprovedRequest(
      context.organizationId,
      id,
      { actorUserId: user.userId },
    );
  }

  @Get('purge-tasks')
  @ApiOperation({
    summary: 'List durable document purge tasks in organization',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW)
  listPurgeTasks(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: string,
    @Query('documentId') documentId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.purgeTaskService.listPurgeTasks(context.organizationId, {
      status,
      documentId,
      page,
      limit,
    });
  }

  @Get('purge-tasks/:taskId')
  @ApiOperation({
    summary: 'Get durable document purge task details and per-version outcomes',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW)
  getPurgeTask(
    @TenantContext() context: FullTenantContext,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    return this.purgeTaskService.getPurgeTask(context.organizationId, taskId);
  }

  @Post('purge-tasks/:taskId/execute')
  @ApiOperation({
    summary:
      'Claim and execute a durable purge task when DOCUMENT_PURGE_EXECUTION_ENABLED is true',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE)
  async executePurgeTask(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    if (!this.storageConfig.isPurgeExecutionEnabled()) {
      return {
        executed: false,
        disabledReason: 'DOCUMENT_PURGE_EXECUTION_ENABLED is false',
      };
    }
    await this.purgeTaskService.getPurgeTask(context.organizationId, taskId);
    const claimed = await this.purgeTaskService.claimTaskById(
      taskId,
      `api-${user.userId}`,
    );
    if (!claimed) {
      return { executed: false, reason: 'Task is not eligible to claim' };
    }
    const outcome = await this.purgeTaskService.executeClaimedTask(
      claimed.id,
      claimed.claimToken,
    );
    return { executed: true, taskId: claimed.id, outcome };
  }
}
