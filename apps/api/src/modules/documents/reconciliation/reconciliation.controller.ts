import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
  StorageReconciliationIssueCategory,
  StorageReconciliationSeverity,
} from '@prisma/client';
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
import { AuditService } from '../../../core/audit/audit.service';
import { ReconciliationEngineService } from './reconciliation-engine.service';
import { ReconciliationReportService } from './reconciliation-report.service';

@ApiTags('Document Storage Reconciliation')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents/reconciliation')
export class ReconciliationController {
  constructor(
    private readonly engine: ReconciliationEngineService,
    private readonly reportService: ReconciliationReportService,
    private readonly auditService: AuditService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Run non-destructive storage reconciliation for organization',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_MANAGE)
  async triggerReconciliation(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body?: {
      orphanGraceHours?: number;
      batchSize?: number;
      checksumSampleRate?: number;
      fullChecksumVerification?: boolean;
    },
  ) {
    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: user.userId,
      action: 'DOCUMENT_RECONCILIATION_REQUESTED',
      entityType: 'StorageReconciliationReport',
      metadata: { dryRun: true },
    });

    return this.engine.runOrganizationReconciliation({
      organizationId: context.organizationId,
      dryRun: true,
      orphanGraceHours: body?.orphanGraceHours,
      batchSize: body?.batchSize,
      checksumSampleRate: body?.checksumSampleRate,
      fullChecksumVerification: body?.fullChecksumVerification,
      initiatedBy: user.userId,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List organization storage reconciliation reports' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_VIEW)
  listReports(
    @TenantContext() context: FullTenantContext,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportService.listOrganizationReports(
      context.organizationId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get organization reconciliation report' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_VIEW)
  getReport(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportService.getOrganizationReport(
      context.organizationId,
      id,
      user.userId,
    );
  }

  @Get(':id/issues')
  @ApiOperation({
    summary: 'List paginated issues for a reconciliation report',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_VIEW)
  listIssues(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('category') category?: StorageReconciliationIssueCategory,
    @Query('severity') severity?: StorageReconciliationSeverity,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportService.listOrganizationReportIssues({
      organizationId: context.organizationId,
      reportId: id,
      category,
      severity,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      actorUserId: user.userId,
    });
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel a running reconciliation report' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_CANCEL)
  cancelReport(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportService.cancelOrganizationReport(
      context.organizationId,
      id,
      user.userId,
    );
  }
}
