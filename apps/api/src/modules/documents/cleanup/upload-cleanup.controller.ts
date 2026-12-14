import {
  Body,
  Controller,
  Get,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import { Public } from '../../../common/decorators/security.decorators';
import { QUEUE_NAMES } from '../../../infrastructure/queue/queue.constants';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import {
  RequirePlatformPermissions,
  type PlatformRequestUser,
} from '../../platform/decorators/platform-security.decorators';
import { PlatformAuthGuard } from '../../platform/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../../platform/guards/platform-permissions.guard';
import { PlatformRolesGuard } from '../../platform/guards/platform-roles.guard';
import { UploadCleanupOrchestratorService } from './upload-cleanup-orchestrator.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Document Upload Cleanup')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/documents/upload-cleanup')
export class UploadCleanupController {
  constructor(
    private readonly orchestrator: UploadCleanupOrchestratorService,
    private readonly queueRegistry: QueueRegistryService,
  ) {}

  @Get('eligibility')
  @ApiOperation({ summary: 'Inspect upload cleanup eligibility counts' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  inspectEligibility(
    @Query('organizationId', new ParseUUIDPipe({ optional: true }))
    organizationId?: string,
    @Query('gracePeriodMinutes') gracePeriodMinutes?: string,
  ) {
    return this.orchestrator.inspectEligibility({
      organizationId,
      gracePeriodMinutes: gracePeriodMinutes
        ? Number(gracePeriodMinutes)
        : undefined,
    });
  }

  @Post('dry-run')
  @ApiOperation({ summary: 'Execute non-destructive upload cleanup dry-run' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RECONCILIATION_VIEW)
  runDryRun(
    @Req() req: PlatformHttpRequest,
    @Body()
    body?: {
      organizationId?: string;
      gracePeriodMinutes?: number;
    },
  ) {
    return this.orchestrator.runDryRun({
      organizationId: body?.organizationId,
      gracePeriodMinutes: body?.gracePeriodMinutes,
      actorAdminId: req.platformAdmin?.id,
      actorRole: req.platformAdmin?.role,
    });
  }

  @Post('enqueue')
  @ApiOperation({
    summary: 'Enqueue a bounded upload cleanup batch via BullMQ',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SETTINGS_UPDATE)
  enqueueBatch(
    @Req() req: PlatformHttpRequest,
    @Body()
    body?: {
      organizationId?: string;
      batchSize?: number;
      gracePeriodMinutes?: number;
    },
  ) {
    return this.orchestrator.enqueueCleanupBatch({
      organizationId: body?.organizationId,
      batchSize: body?.batchSize,
      gracePeriodMinutes: body?.gracePeriodMinutes,
      requestedByAdminId: req.platformAdmin!.id,
    });
  }

  @Get('failed')
  @ApiOperation({
    summary: 'List payload-redacted failed upload cleanup jobs',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  listFailed(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.queueRegistry.getFailedJobs(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }
}
