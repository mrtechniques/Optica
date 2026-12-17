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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DocumentRetentionDomain } from '@prisma/client';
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
  CreatePlatformRetentionFloorDto,
  DeactivateRetentionPolicyDto,
  UpdatePlatformRetentionFloorDto,
} from './retention.dto';
import { RetentionPolicyService } from './retention-policy.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Document Retention Floors')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/documents/retention-floors')
export class PlatformRetentionController {
  constructor(private readonly retentionService: RetentionPolicyService) {}

  @Get()
  @ApiOperation({
    summary: 'List platform-managed document retention floor templates',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RETENTION_FLOORS_VIEW)
  listFloors(@Query('domain') domain?: DocumentRetentionDomain) {
    return this.retentionService.listPlatformFloors(domain);
  }

  @Post()
  @ApiOperation({
    summary:
      'Create a platform-managed retention minimum floor template (no clinical tenant data exposed)',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RETENTION_FLOORS_MANAGE)
  createFloor(
    @Req() req: PlatformHttpRequest,
    @Body() dto: CreatePlatformRetentionFloorDto,
  ) {
    return this.retentionService.createPlatformFloor(req.platformAdmin!, dto, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent') ?? undefined,
    });
  }

  @Patch(':policyId')
  @ApiOperation({
    summary:
      'Update a platform-managed retention floor by creating a new policy version',
  })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RETENTION_FLOORS_MANAGE)
  updateFloor(
    @Req() req: PlatformHttpRequest,
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Body() dto: UpdatePlatformRetentionFloorDto,
  ) {
    return this.retentionService.updatePlatformFloor(
      req.platformAdmin!,
      policyId,
      dto,
      {
        ipAddress: req.ip,
        userAgent: req.header('user-agent') ?? undefined,
      },
    );
  }

  @Post(':policyId/deactivate')
  @ApiOperation({ summary: 'Deactivate a platform-managed retention floor' })
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.RETENTION_FLOORS_MANAGE)
  deactivateFloor(
    @Req() req: PlatformHttpRequest,
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Body() dto: DeactivateRetentionPolicyDto,
  ) {
    return this.retentionService.deactivatePlatformFloor(
      req.platformAdmin!,
      policyId,
      dto.reason,
      {
        ipAddress: req.ip,
        userAgent: req.header('user-agent') ?? undefined,
      },
    );
  }
}
