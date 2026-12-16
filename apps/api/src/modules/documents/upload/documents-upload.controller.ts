import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Body,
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
import { DocumentUploadService } from './document-upload.service';
import { CreateUploadSessionDto } from './dto/upload-session.dto';
import { UploadSessionService } from './upload-session.service';

@ApiTags('Document Upload Pipeline')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@ApiHeader({
  name: CONTEXT_HEADERS.BRANCH_ID,
  required: false,
})
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents/upload-sessions')
export class DocumentsUploadController {
  constructor(
    private readonly uploadSessionService: UploadSessionService,
    private readonly documentUploadService: DocumentUploadService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Create an upload session with atomic quota reservation',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD)
  createSession(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUploadSessionDto,
    @Req() req: Request,
  ) {
    return this.uploadSessionService.createSession({
      organizationId: context.organizationId,
      branchId: context.activeBranchId ?? null,
      actorUserId: user.userId,
      dto,
      requestId: req.header(CONTEXT_HEADERS.REQUEST_ID) ?? undefined,
      ipAddress: req.ip,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get upload session status' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VIEW)
  getSession(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.uploadSessionService.getSession(context.organizationId, id);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel upload session and release reserved quota' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD)
  cancelSession(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.uploadSessionService.cancelSession({
      organizationId: context.organizationId,
      actorUserId: user.userId,
      sessionId: id,
      requestId: req.header(CONTEXT_HEADERS.REQUEST_ID) ?? undefined,
      ipAddress: req.ip,
    });
  }

  @Post(':id/upload')
  @ApiOperation({ summary: 'Stream file bytes into a reserved upload session' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD)
  uploadToSession(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const rawContentLength = req.header('content-length');
    let parsedContentLength: number | undefined;
    if (rawContentLength !== undefined) {
      const trimmed = rawContentLength.trim();
      if (!/^\d+$/.test(trimmed)) {
        throw new BadRequestException('Invalid Content-Length header');
      }
      const num = Number(trimmed);
      if (!Number.isSafeInteger(num) || num < 0) {
        throw new BadRequestException('Invalid Content-Length header');
      }
      parsedContentLength = num;
    }

    return this.documentUploadService.uploadToSession({
      organizationId: context.organizationId,
      branchId: context.activeBranchId ?? null,
      actorUserId: user.userId,
      sessionId: id,
      stream: req,
      contentLength: parsedContentLength,
      requestId: req.header(CONTEXT_HEADERS.REQUEST_ID) ?? undefined,
      ipAddress: req.ip,
    });
  }
}
