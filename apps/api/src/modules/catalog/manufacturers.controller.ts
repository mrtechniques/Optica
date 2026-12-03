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
import {
  CreateManufacturerDto,
  UpdateManufacturerDto,
} from './dto/catalog.dto';

@ApiTags('Manufacturers')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@RequireModule(OPTICA_MODULE_KEYS.CATALOG)
@Controller('manufacturers')
export class ManufacturersController {
  constructor(private readonly service: BrandsManufacturersService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_READ)
  @ApiOperation({ summary: 'List organization optical manufacturers' })
  listManufacturers(@TenantContext() context: FullTenantContext) {
    return this.service.listManufacturers(context);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_BRANDS)
  @ApiOperation({ summary: 'Create a manufacturer' })
  createManufacturer(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateManufacturerDto,
  ) {
    return this.service.createManufacturer(context, dto);
  }

  @Patch(':manufacturerId')
  @RequirePermissions(OPTICA_PERMISSIONS.PRODUCTS_MANAGE_BRANDS)
  @ApiOperation({ summary: 'Update a manufacturer' })
  updateManufacturer(
    @TenantContext() context: FullTenantContext,
    @Param('manufacturerId', ParseUUIDPipe) manufacturerId: string,
    @Body() dto: UpdateManufacturerDto,
  ) {
    return this.service.updateManufacturer(context, manufacturerId, dto);
  }
}
