import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import { Public } from '../../../common/decorators/security.decorators';
import {
  type PlatformRequestUser,
  RequirePlatformPermissions,
} from '../../platform/decorators/platform-security.decorators';
import { PlatformAuthGuard } from '../../platform/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../../platform/guards/platform-permissions.guard';
import { PlatformRolesGuard } from '../../platform/guards/platform-roles.guard';
import {
  ExecuteScanBackfillDto,
  PreviewScanBackfillDto,
} from './scan-backfill.dto';
import { ScanBackfillService } from './scan-backfill.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Document Malware Scan Backfill')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/documents/scan-backfill')
export class PlatformScanBackfillController {
  constructor(private readonly backfillService: ScanBackfillService) {}

  @Post('preview')
  @ApiOperation({
    summary:
      'Preview historical unscanned document versions eligible for malware scan backfill',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  preview(
    @Req() req: PlatformHttpRequest,
    @Body() dto: PreviewScanBackfillDto,
  ) {
    return this.backfillService.previewBackfill({
      organizationId: dto.organizationId,
      includeFailed: dto.includeFailed,
      batchSize: dto.batchSize,
      cursor: dto.cursor,
      actor: req.platformAdmin!,
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    });
  }

  @Post('execute')
  @ApiOperation({
    summary:
      'Execute cursor-paginated malware scan backfill batch for an organization (SUPER_ADMIN / PLATFORM_ADMIN only)',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.QUOTA_RECONCILE)
  execute(
    @Req() req: PlatformHttpRequest,
    @Body() dto: ExecuteScanBackfillDto,
  ) {
    return this.backfillService.executeBackfill({
      organizationId: dto.organizationId,
      confirmBackfill: dto.confirmBackfill,
      reason: dto.reason,
      batchSize: dto.batchSize,
      maxBatches: dto.maxBatches,
      cursor: dto.cursor,
      includeFailed: dto.includeFailed,
      actor: req.platformAdmin!,
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    });
  }

  @Get('status/:organizationId')
  @ApiOperation({
    summary:
      'Get historical malware scan backfill progress and failure summary for an organization',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  status(@Param('organizationId', ParseUUIDPipe) organizationId: string) {
    return this.backfillService.getBackfillStatus(organizationId);
  }
}
