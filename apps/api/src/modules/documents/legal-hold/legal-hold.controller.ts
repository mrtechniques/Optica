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
  ExtendLegalHoldDto,
  ListLegalHoldsQueryDto,
  PlaceLegalHoldDto,
  ReleaseLegalHoldDto,
} from './legal-hold.dto';
import { LegalHoldService } from './legal-hold.service';

@ApiTags('Document Legal Holds')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@ApiHeader({ name: CONTEXT_HEADERS.BRANCH_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents/legal-holds')
export class LegalHoldController {
  constructor(private readonly legalHoldService: LegalHoldService) {}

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

  @Get()
  @ApiOperation({ summary: 'List legal hold cases in organization' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_VIEW)
  listHolds(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListLegalHoldsQueryDto,
  ) {
    return this.legalHoldService.listHolds(context.organizationId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Place a scoped legal hold case' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_MANAGE)
  placeHold(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Body() dto: PlaceLegalHoldDto,
  ) {
    return this.legalHoldService.placeHold(
      this.buildCtx(context, user, req),
      dto,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get legal hold case details and event history' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_VIEW)
  getHold(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.legalHoldService.getHoldById(context.organizationId, id);
  }

  @Post(':id/extend')
  @ApiOperation({ summary: 'Extend an active legal hold case' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_MANAGE)
  extendHold(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: ExtendLegalHoldDto,
  ) {
    return this.legalHoldService.extendHold(
      this.buildCtx(context, user, req),
      id,
      dto,
    );
  }

  @Post(':id/release')
  @ApiOperation({ summary: 'Release an active legal hold case' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_RELEASE)
  releaseHold(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: ReleaseLegalHoldDto,
  ) {
    return this.legalHoldService.releaseHold(
      this.buildCtx(context, user, req),
      id,
      dto,
    );
  }

  @Get(':id/events')
  @ApiOperation({ summary: 'List append-only legal hold events for a case' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_VIEW)
  listHoldEvents(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.legalHoldService.listHoldEvents(context.organizationId, id);
  }
}
