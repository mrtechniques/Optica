import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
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
} from '../../common/decorators/security.decorators';
import { StaffAccessContext } from './access/document-access.service';
import { DocumentAuditService } from './audit/document-audit.service';
import { DocumentLifecycleService } from './lifecycle/document-lifecycle.service';
import {
  DocumentRetrievalService,
  PreparedDocumentStream,
} from './retrieval/document-retrieval.service';
import { DocumentVersionService } from './versioning/document-version.service';

@ApiTags('Documents')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@ApiHeader({ name: CONTEXT_HEADERS.BRANCH_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly retrievalService: DocumentRetrievalService,
    private readonly versionService: DocumentVersionService,
    private readonly lifecycleService: DocumentLifecycleService,
    private readonly auditService: DocumentAuditService,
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

  private pipePreparedStream(
    prepared: PreparedDocumentStream,
    res: Response,
  ): void {
    res.setHeader('Content-Type', prepared.mimeType);
    res.setHeader('Content-Disposition', prepared.contentDisposition);
    res.setHeader('Content-Length', String(prepared.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (prepared.isPreview) {
      res.setHeader(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; img-src 'self'",
      );
    }

    res.on('close', () => {
      if (!res.writableEnded) {
        prepared.stream.destroy();
      }
    });
    prepared.stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Failed to stream document' });
      } else {
        res.end();
      }
    });
    prepared.stream.pipe(res);
  }

  @Get('overview')
  @ApiOperation({ summary: 'Get tenant-scoped document & storage overview' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VIEW)
  getOverview(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.retrievalService.getOverview(this.buildCtx(context, user, req));
  }

  @Get()
  @ApiOperation({ summary: 'List authorized documents in organization' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VIEW)
  listDocuments(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Query('categoryCode') categoryCode?: string,
    @Query('status') status?: string,
    @Query('retentionStatus') retentionStatus?: string,
    @Query('mimeType') mimeType?: string,
    @Query('uploadedById') uploadedById?: string,
    @Query('customerId') customerId?: string,
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.retrievalService.listDocuments(
      this.buildCtx(context, user, req),
      {
        categoryCode,
        status,
        retentionStatus,
        mimeType,
        uploadedById,
        customerId,
        branchId,
        dateFrom,
        dateTo,
        search,
        sortBy,
        sortOrder,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
      },
    );
  }

  @Get('audit')
  @ApiOperation({ summary: 'List document access audit logs' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_AUDIT_VIEW)
  listAuditLogs(
    @TenantContext() context: FullTenantContext,
    @Query('documentId') documentId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.listAccessLogs(context.organizationId, {
      documentId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document metadata' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VIEW)
  getDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.retrievalService.getDocumentMetadata(
      this.buildCtx(context, user, req),
      id,
    );
  }

  @Get(':id/download')
  @ApiOperation({
    summary: 'Stream authorized download of current document version',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD)
  async downloadDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const prepared = await this.retrievalService.prepareDownload(
      this.buildCtx(context, user, req),
      id,
    );
    this.pipePreparedStream(prepared, res);
  }

  @Get(':id/preview')
  @ApiOperation({ summary: 'Stream safe inline preview of supported formats' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_PREVIEW)
  async previewDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const prepared = await this.retrievalService.preparePreview(
      this.buildCtx(context, user, req),
      id,
    );
    this.pipePreparedStream(prepared, res);
  }

  @Get(':id/versions')
  @ApiOperation({ summary: 'List immutable version history for a document' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VERSION_HISTORY_VIEW)
  listVersions(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.versionService.listVersions(
      this.buildCtx(context, user, req),
      id,
    );
  }

  @Post(':id/versions')
  @ApiOperation({
    summary: 'Upload a new immutable version of an existing document',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_REPLACE)
  uploadNewVersion(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Query('fileName') fileName?: string,
    @Query('mimeType') mimeType?: string,
    @Query('sizeBytes') sizeBytes?: string,
    @Query('expectedSha256') expectedSha256?: string,
    @Query('changeReason') changeReason?: string,
  ) {
    const declaredSize = Number(sizeBytes ?? req.header('content-length') ?? 0);
    const declaredMime =
      mimeType ?? req.header('content-type') ?? 'application/octet-stream';
    const origName = fileName ?? 'version.bin';
    if (!Number.isFinite(declaredSize) || declaredSize <= 0) {
      throw new BadRequestException('Valid positive sizeBytes is required');
    }

    return this.versionService.uploadNewVersion(
      this.buildCtx(context, user, req),
      id,
      {
        originalFileName: origName,
        declaredMimeType: declaredMime,
        declaredSizeBytes: declaredSize,
        expectedSha256,
        changeReason,
        stream: req,
      },
    );
  }

  @Post(':id/versions/:versionNumber/restore')
  @ApiOperation({
    summary: 'Restore a historical version as a new immutable version',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_VERSION_RESTORE)
  restoreVersion(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
    @Req() req: Request,
    @Body('reason') reason?: string,
  ) {
    return this.versionService.restoreVersion(
      this.buildCtx(context, user, req),
      id,
      versionNumber,
      reason,
    );
  }

  @Get(':id/versions/:versionNumber/download')
  @ApiOperation({ summary: 'Download a specific historical document version' })
  @RequirePermissions(
    OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD,
    OPTICA_PERMISSIONS.DOCUMENTS_VERSION_HISTORY_VIEW,
  )
  async downloadVersion(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const prepared = await this.retrievalService.prepareDownload(
      this.buildCtx(context, user, req),
      id,
      versionNumber,
    );
    this.pipePreparedStream(prepared, res);
  }

  @Post(':id/archive')
  @ApiOperation({ summary: 'Archive an available document' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_ARCHIVE)
  archiveDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body('reason') reason?: string,
  ) {
    return this.lifecycleService.archiveDocument(
      this.buildCtx(context, user, req),
      id,
      reason,
    );
  }

  @Post(':id/restore')
  @ApiOperation({ summary: 'Restore an archived document' })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_ARCHIVE)
  restoreDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body('reason') reason?: string,
  ) {
    return this.lifecycleService.restoreFromArchive(
      this.buildCtx(context, user, req),
      id,
      reason,
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Soft-delete a document respecting legal hold and retention',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DOCUMENTS_DELETE)
  deleteDocument(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body('reason') reason?: string,
  ) {
    return this.lifecycleService.deleteDocument(
      this.buildCtx(context, user, req),
      id,
      reason,
    );
  }
}
