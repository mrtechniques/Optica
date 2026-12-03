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
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateProductCategoryDto,
  UpdateProductCategoryDto,
} from './dto/catalog.dto';
import { ProductCategoriesService } from './product-categories.service';

@ApiTags('Product Categories')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.CATALOG)
@Controller('product-categories')
export class ProductCategoriesController {
  constructor(private readonly categoriesService: ProductCategoriesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'List organization product categories' })
  listCategories(@TenantContext() context: FullTenantContext) {
    return this.categoriesService.listCategories(context);
  }

  @Post('seed-defaults')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_CATEGORIES)
  @ApiOperation({
    summary:
      'Initialize default optical retail categories and subcategories for the organization',
  })
  seedDefaults(@TenantContext() context: FullTenantContext) {
    return this.categoriesService.seedDefaultCategories(context);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_CATEGORIES)
  @ApiOperation({ summary: 'Create a custom category or subcategory' })
  createCategory(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateProductCategoryDto,
  ) {
    return this.categoriesService.createCategory(context, dto);
  }

  @Patch(':categoryId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_CATEGORIES)
  @ApiOperation({ summary: 'Update a product category or hierarchy' })
  updateCategory(
    @TenantContext() context: FullTenantContext,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateProductCategoryDto,
  ) {
    return this.categoriesService.updateCategory(context, categoryId, dto);
  }
}
