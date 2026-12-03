import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import type { Response } from 'express';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  type SecurityRequestContext,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateProductDto,
  ExecuteProductImportDto,
  PreviewProductImportDto,
  ProductVariantInputDto,
  SearchProductsQueryDto,
  SetBranchProductPriceDto,
  UpdateProductDto,
  UpdateProductStatusDto,
  UpdateProductVariantDto,
} from './dto/catalog.dto';
import { ProductImportExportService } from './product-import-export.service';
import { ProductsService } from './products.service';

@ApiTags('Products & Optical Catalogue')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@ApiHeader({
  name: CONTEXT_HEADERS.BRANCH_ID,
  required: false,
  description: 'Optional active branch for branch-specific price & stock view',
})
@RequireModule(OPTICA_MODULE_KEYS.CATALOG)
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly importExportService: ProductImportExportService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'List, search, and filter organization products' })
  listProducts(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchProductsQueryDto,
  ) {
    return this.productsService.searchProducts(context, query);
  }

  @Get('search')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({
    summary: 'Search products by name, product code, SKU, or barcode',
  })
  searchProducts(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchProductsQueryDto,
  ) {
    return this.productsService.searchProducts(context, query);
  }

  @Get('export')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_EXPORT)
  @ApiOperation({
    summary:
      'Export filtered organization products & variants to CSV (formula-safe)',
  })
  async exportProducts(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchProductsQueryDto,
    @Req() req: SecurityRequestContext,
    @Res() res: Response,
  ) {
    const result = await this.importExportService.exportProductsCsv(
      context,
      query,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    res.status(HttpStatus.OK).send(result.csvContent);
  }

  @Post('import')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_IMPORT)
  @ApiOperation({ summary: 'Parse, validate, and preview product CSV import' })
  previewImport(
    @TenantContext() context: FullTenantContext,
    @Body() dto: PreviewProductImportDto,
  ) {
    return this.importExportService.previewImport(context, dto);
  }

  @Get('import/:jobId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_IMPORT)
  @ApiOperation({ summary: 'Inspect product import job status and summary' })
  getImportJob(
    @TenantContext() context: FullTenantContext,
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ) {
    return this.importExportService.getImportJob(context, jobId);
  }

  @Post('import/:jobId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_IMPORT)
  @ApiOperation({ summary: 'Commit validated product import rows' })
  confirmImport(
    @TenantContext() context: FullTenantContext,
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() dto: ExecuteProductImportDto,
  ) {
    return this.importExportService.confirmImport(context, jobId, dto);
  }

  @Get('variants/:variantId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'Get variant details with branch stock & pricing' })
  getVariant(
    @TenantContext() context: FullTenantContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.productsService.getVariantById(context, variantId);
  }

  @Put('variants/:variantId/branch-price')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_PRICES)
  @ApiOperation({
    summary: 'Set or update branch-specific selling price override for variant',
  })
  setBranchPrice(
    @TenantContext() context: FullTenantContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetBranchProductPriceDto,
  ) {
    return this.productsService.setBranchPriceOverride(context, variantId, dto);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_CREATE)
  @ApiOperation({
    summary:
      'Create an organization-wide optical product with type-specific specifications and variants',
  })
  createProduct(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateProductDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.productsService.createProduct(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':productId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'Get product details, optical specs, and variants' })
  getProduct(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productsService.getProductDetails(context, productId);
  }

  @Patch(':productId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_UPDATE)
  @ApiOperation({ summary: 'Update product metadata, specs, or tax info' })
  updateProduct(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.productsService.updateProduct(context, productId, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Patch(':productId/status')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_DEACTIVATE)
  @ApiOperation({ summary: 'Activate or deactivate a product' })
  updateStatus(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductStatusDto,
  ) {
    return this.productsService.updateProductStatus(
      context,
      productId,
      dto.isActive,
    );
  }

  @Get(':productId/variants')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'List variants for a product' })
  listVariants(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productsService.listProductVariants(context, productId);
  }

  @Post(':productId/variants')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_CREATE)
  @ApiOperation({ summary: 'Add a sellable variant and SKU to a product' })
  addVariant(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: ProductVariantInputDto,
  ) {
    return this.productsService.addProductVariant(context, productId, dto);
  }

  @Patch(':productId/variants/:variantId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_UPDATE)
  @ApiOperation({ summary: 'Update variant pricing, barcode, or attributes' })
  updateVariant(
    @TenantContext() context: FullTenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateProductVariantDto,
  ) {
    return this.productsService.updateProductVariant(
      context,
      productId,
      variantId,
      dto,
    );
  }
}
