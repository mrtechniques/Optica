import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { DataImportEntityType } from '@prisma/client';
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import type { Request, Response } from 'express';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { MAX_IMPORT_UPLOAD_BYTES } from './data-management.types';
import {
  ConfirmImportJobDto,
  CreateExportJobDto,
  CreateImportJobDto,
  ListJobsQueryDto,
  SaveMappingProfileDto,
  UpdateColumnMappingDto,
} from './dto/data-management.dto';
import { DataExportService } from './export/data-export.service';
import { DataImportService } from './import/data-import.service';
import { HistoricalMigrationService } from './migration/historical-migration.service';

@ApiTags('Data Management (Import, Export & Migration)')
@ApiBearerAuth()
@ApiHeader({ name: CONTEXT_HEADERS.ORGANIZATION_ID, required: false })
@ApiHeader({ name: CONTEXT_HEADERS.BRANCH_ID, required: false })
@RequireModule(OPTICA_MODULE_KEYS.DATA_MANAGEMENT)
@Controller('data-management')
export class DataManagementController {
  constructor(
    private readonly importService: DataImportService,
    private readonly exportService: DataExportService,
    private readonly migrationService: HistoricalMigrationService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get Module 20 import/export overview metrics' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_VIEW)
  getOverview(@TenantContext() context: FullTenantContext) {
    return this.importService.getOverview(context);
  }

  // ==================== TEMPLATES ====================

  @Get('import-templates/:entityType')
  @ApiOperation({ summary: 'Get import template schema and field definitions' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  getTemplateDefinition(
    @Param('entityType')
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
  ) {
    return this.importService.getTemplateDefinition(entityType);
  }

  @Get('import-templates/:entityType/download')
  @ApiOperation({ summary: 'Download official XLSX or JSON import template' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  async downloadTemplate(
    @Param('entityType')
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
    @Query('format') format: 'XLSX' | 'JSON' = 'XLSX',
    @Res() res: Response,
  ) {
    const out = await this.importService.generateTemplateFile(
      entityType,
      format === 'JSON' ? 'JSON' : 'XLSX',
    );
    res.setHeader('Content-Type', out.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${out.fileName}"`,
    );
    res.send(out.buffer);
  }

  // ==================== IMPORT WORKFLOW ====================

  @Get('imports')
  @ApiOperation({ summary: 'List import jobs in organization' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  listImports(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListJobsQueryDto,
  ) {
    return this.importService.listImportJobs(context, query);
  }

  @Post('imports')
  @ApiOperation({ summary: 'Create a new import job' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_CREATE)
  createImport(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateImportJobDto,
  ) {
    return this.importService.createImportJob(context, dto);
  }

  @Get('imports/mapping-profiles')
  @ApiOperation({ summary: 'List saved column mapping profiles' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  listMappingProfiles(
    @TenantContext() context: FullTenantContext,
    @Query('entityType') entityType?: DataImportEntityType,
  ) {
    return this.importService.listMappingProfiles(context, entityType);
  }

  @Post('imports/mapping-profiles')
  @ApiOperation({ summary: 'Save a reusable column mapping profile' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_CREATE)
  saveMappingProfile(
    @TenantContext() context: FullTenantContext,
    @Body() dto: SaveMappingProfileDto,
  ) {
    return this.importService.saveMappingProfile(context, dto);
  }

  @Get('imports/:id')
  @ApiOperation({ summary: 'Get import job status and summary' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  getImport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.importService.getImportJob(context, id);
  }

  @Post('imports/:id/upload')
  @ApiOperation({ summary: 'Upload XLSX or JSON source file for import job' })
  @ApiConsumes('multipart/form-data')
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_CREATE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMPORT_UPLOAD_BYTES },
    }),
  )
  uploadImportFile(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile()
    file?: { buffer: Buffer; originalname: string; mimetype: string },
  ) {
    if (!file) {
      throw new BadRequestException('Multipart form field "file" is required');
    }
    return this.importService.uploadSourceFile(
      context,
      id,
      file.buffer,
      file.originalname,
      file.mimetype,
    );
  }

  @Put('imports/:id/mapping')
  @ApiOperation({ summary: 'Update column mapping for an uploaded import job' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VALIDATE)
  updateMapping(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateColumnMappingDto,
  ) {
    return this.importService.updateColumnMapping(context, id, dto);
  }

  @Post('imports/:id/validate')
  @ApiOperation({ summary: 'Validate mapped rows and detect duplicates' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VALIDATE)
  validateImport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.importService.validateImportJob(context, id);
  }

  @Get('imports/:id/preview')
  @ApiOperation({
    summary: 'Preview validated rows, warnings, duplicates and errors',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  previewImport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.importService.previewImportJob(context, id);
  }

  @Post('imports/:id/confirm')
  @ApiOperation({
    summary: 'Confirm and execute validated import job in batches',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_EXECUTE)
  confirmImport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmImportJobDto,
    @Req() req: Request,
  ) {
    return this.importService.confirmAndExecuteImportJob(
      context,
      id,
      dto,
      req.ip,
    );
  }

  @Post('imports/:id/cancel')
  @ApiOperation({ summary: 'Cancel a pending/validated import job' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_CANCEL)
  cancelImport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.importService.cancelImportJob(context, id);
  }

  @Get('imports/:id/error-report')
  @ApiOperation({
    summary: 'Download XLSX validation & execution error report',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW)
  async downloadErrorReport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const report = await this.importService.generateErrorReport(context, id);
    res.setHeader('Content-Type', report.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${report.fileName}"`,
    );
    res.send(report.buffer);
  }

  // ==================== EXPORT WORKFLOW ====================

  @Get('exports')
  @ApiOperation({ summary: 'List export jobs in organization' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_VIEW)
  listExports(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListJobsQueryDto,
  ) {
    return this.exportService.listExportJobs(context, query);
  }

  @Post('exports')
  @ApiOperation({ summary: 'Create and generate a business data export' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_CREATE)
  createExport(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateExportJobDto,
    @Req() req: Request,
  ) {
    return this.exportService.createAndExecuteExport(context, dto, req.ip);
  }

  @Get('exports/:id')
  @ApiOperation({ summary: 'Get export job status and metadata' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_VIEW)
  getExport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.exportService.getExportJob(context, id);
  }

  @Get('exports/:id/download')
  @ApiOperation({
    summary: 'Download generated export file (PDF, XLSX, JSON, CSV)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_DOWNLOAD)
  async downloadExport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const prepared = await this.exportService.prepareExportDownload(
      context,
      id,
    );
    res.setHeader('Content-Type', prepared.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${prepared.fileName}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    prepared.stream.pipe(res);
  }

  // ==================== HISTORICAL MIGRATION ====================

  @Get('migrations')
  @ApiOperation({ summary: 'List controlled historical migration batches' })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_MIGRATION_VIEW)
  listMigrations(@TenantContext() context: FullTenantContext) {
    return this.migrationService.listMigrationBatches(context);
  }

  @Post('migrations')
  @ApiOperation({
    summary:
      'Create a controlled historical migration batch (guards against live financial corruption)',
  })
  @RequirePermissions(OPTICA_PERMISSIONS.DATA_MANAGEMENT_MIGRATION_EXECUTE)
  createMigration(
    @TenantContext() context: FullTenantContext,
    @Body()
    body: {
      migrationScope:
        | 'CUSTOMERS'
        | 'PRODUCTS'
        | 'INVENTORY_OPENING'
        | 'HISTORICAL_INVOICES'
        | 'OPENING_BALANCES';
      sourceSystemName: string;
      branchId?: string;
      idempotencyKey?: string;
    },
  ) {
    return this.migrationService.createHistoricalMigrationBatch(context, body);
  }
}
