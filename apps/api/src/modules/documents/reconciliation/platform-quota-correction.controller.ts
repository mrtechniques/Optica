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
  ExecuteQuotaCorrectionDto,
  PreviewQuotaCorrectionDto,
} from './quota-correction.dto';
import { QuotaCorrectionService } from './quota-correction.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Document Quota Reconciliation')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/documents/quota-reconciliation')
export class PlatformQuotaCorrectionController {
  constructor(private readonly correctionService: QuotaCorrectionService) {}

  @Post('preview')
  @ApiOperation({
    summary:
      'Generate non-destructive quota correction preview for organization',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.QUOTA_RECONCILE)
  preview(
    @Req() req: PlatformHttpRequest,
    @Body() dto: PreviewQuotaCorrectionDto,
  ) {
    return this.correctionService.previewCorrection({
      organizationId: dto.organizationId,
      actor: req.platformAdmin!,
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    });
  }

  @Post('execute')
  @ApiOperation({
    summary:
      'Execute explicitly confirmed authoritative quota correction (SUPER_ADMIN / PLATFORM_ADMIN only)',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.QUOTA_RECONCILE)
  execute(
    @Req() req: PlatformHttpRequest,
    @Body() dto: ExecuteQuotaCorrectionDto,
  ) {
    return this.correctionService.executeCorrection({
      organizationId: dto.organizationId,
      previewReportId: dto.previewReportId,
      dryRun: dto.dryRun,
      confirmCorrection: dto.confirmCorrection,
      reason: dto.reason,
      idempotencyKey: dto.idempotencyKey,
      actor: req.platformAdmin!,
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get quota correction or preview record by ID' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.QUOTA_RECONCILE)
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.correctionService.getCorrection(id);
  }
}
