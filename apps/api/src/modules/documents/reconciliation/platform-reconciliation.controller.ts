import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  StorageReconciliationIssueCategory,
  StorageReconciliationSeverity,
} from '@prisma/client';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import { Public } from '../../../common/decorators/security.decorators';
import { RequirePlatformPermissions } from '../../platform/decorators/platform-security.decorators';
import { PlatformAuthGuard } from '../../platform/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../../platform/guards/platform-permissions.guard';
import { PlatformRolesGuard } from '../../platform/guards/platform-roles.guard';
import { ReconciliationReportService } from './reconciliation-report.service';

@ApiTags('Platform Document Reconciliation')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/documents/reconciliation')
export class PlatformReconciliationController {
  constructor(private readonly reportService: ReconciliationReportService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Aggregate platform-wide storage reconciliation overview',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  getOverview(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.reportService.getPlatformOverview(
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Inspect reconciliation report metadata' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RECONCILIATION_VIEW)
  getReport(@Param('id', ParseUUIDPipe) id: string) {
    return this.reportService.getPlatformReport(id);
  }

  @Get(':id/issues')
  @ApiOperation({ summary: 'List paginated reconciliation issues' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RECONCILIATION_VIEW)
  listIssues(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('category') category?: StorageReconciliationIssueCategory,
    @Query('severity') severity?: StorageReconciliationSeverity,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportService.listPlatformReportIssues({
      reportId: id,
      category,
      severity,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }
}
