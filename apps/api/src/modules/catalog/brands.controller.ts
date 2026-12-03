import {
  Body,
  Controller,
  Get,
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
import { BrandsManufacturersService } from './brands-manufacturers.service';
import { CreateBrandDto, UpdateBrandDto } from './dto/catalog.dto';

@ApiTags('Brands')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@RequireModule(OPTICA_MODULE_KEYS.CATALOG)
@Controller('brands')
export class BrandsController {
  constructor(private readonly service: BrandsManufacturersService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'List organization optical brands' })
  listBrands(@TenantContext() context: FullTenantContext) {
    return this.service.listBrands(context);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_BRANDS)
  @ApiOperation({ summary: 'Create a brand for the organization catalogue' })
  createBrand(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateBrandDto,
  ) {
    return this.service.createBrand(context, dto);
  }

  @Patch(':brandId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_BRANDS)
  @ApiOperation({ summary: 'Update an optical brand' })
  updateBrand(
    @TenantContext() context: FullTenantContext,
    @Param('brandId', ParseUUIDPipe) brandId: string,
    @Body() dto: UpdateBrandDto,
  ) {
    return this.service.updateBrand(context, brandId, dto);
  }
}
