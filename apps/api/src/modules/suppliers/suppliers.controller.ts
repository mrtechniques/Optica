import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  type SecurityRequestContext,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateSupplierAddressDto,
  CreateSupplierContactDto,
  CreateSupplierDocumentDto,
  CreateSupplierDto,
  CreateSupplierProductMappingDto,
  ListSuppliersQueryDto,
  UpdateSupplierAddressDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
  UpdateSupplierProductMappingDto,
  UpdateSupplierStatusDto,
} from './dto/suppliers.dto';
import { SupplierAddressesService } from './supplier-addresses.service';
import { SupplierContactsService } from './supplier-contacts.service';
import { SupplierProductsService } from './supplier-products.service';
import { SuppliersService } from './suppliers.service';

@ApiTags('Suppliers')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.SUPPLIERS)
@Controller('suppliers')
export class SuppliersController {
  constructor(
    private readonly suppliersService: SuppliersService,
    private readonly contactsService: SupplierContactsService,
    private readonly addressesService: SupplierAddressesService,
    private readonly productsService: SupplierProductsService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'List and search suppliers for organization' })
  listSuppliers(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListSuppliersQueryDto,
  ) {
    return this.suppliersService.listSuppliers(context, query);
  }

  @Get('summary')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'Get supplier counts and open PO summary' })
  getSummary(@TenantContext() context: FullTenantContext) {
    return this.suppliersService.getSupplierSummary(context);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_CREATE)
  @ApiOperation({ summary: 'Register a new optical vendor / supplier' })
  createSupplier(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateSupplierDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.suppliersService.createSupplier(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'Get full supplier profile, mappings, and history' })
  getSupplier(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliersService.getSupplierDetails(context, id);
  }

  @Patch(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_UPDATE)
  @ApiOperation({ summary: 'Update supplier metadata and commercial terms' })
  updateSupplier(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.suppliersService.updateSupplier(context, id, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Patch(':id/status')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_ACTIVATE)
  @ApiOperation({ summary: 'Activate, deactivate, or block a supplier' })
  updateSupplierStatus(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierStatusDto,
  ) {
    return this.suppliersService.updateSupplierStatus(context, id, dto);
  }

  @Delete(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_DELETE)
  @ApiOperation({ summary: 'Soft delete an unused supplier' })
  deleteSupplier(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliersService.deleteSupplier(context, id);
  }

  @Get(':id/contacts')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'List supplier contact persons' })
  listContacts(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contactsService.listContacts(context, id);
  }

  @Post(':id/contacts')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_CONTACTS)
  @ApiOperation({ summary: 'Add a supplier contact person' })
  createContact(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierContactDto,
  ) {
    return this.contactsService.createContact(context, id, dto);
  }

  @Patch(':id/contacts/:contactId')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_CONTACTS)
  @ApiOperation({ summary: 'Update a supplier contact person' })
  updateContact(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body() dto: UpdateSupplierContactDto,
  ) {
    return this.contactsService.updateContact(context, id, contactId, dto);
  }

  @Delete(':id/contacts/:contactId')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_CONTACTS)
  @ApiOperation({ summary: 'Remove a supplier contact person' })
  deleteContact(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ) {
    return this.contactsService.deleteContact(context, id, contactId);
  }

  @Get(':id/addresses')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'List supplier addresses' })
  listAddresses(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.addressesService.listAddresses(context, id);
  }

  @Post(':id/addresses')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_ADDRESSES)
  @ApiOperation({ summary: 'Add a supplier address' })
  createAddress(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierAddressDto,
  ) {
    return this.addressesService.createAddress(context, id, dto);
  }

  @Patch(':id/addresses/:addressId')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_ADDRESSES)
  @ApiOperation({ summary: 'Update a supplier address' })
  updateAddress(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
    @Body() dto: UpdateSupplierAddressDto,
  ) {
    return this.addressesService.updateAddress(context, id, addressId, dto);
  }

  @Delete(':id/addresses/:addressId')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_ADDRESSES)
  @ApiOperation({ summary: 'Delete a supplier address' })
  deleteAddress(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
  ) {
    return this.addressesService.deleteAddress(context, id, addressId);
  }

  @Get(':id/products')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_VIEW)
  @ApiOperation({ summary: 'List supplier-to-OPTICA product SKU mappings' })
  listProducts(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.listSupplierProducts(context, id);
  }

  @Post(':id/products')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_PRODUCTS)
  @ApiOperation({
    summary:
      'Map supplier SKU, purchase unit, price & lead time to OPTICA variant',
  })
  mapProduct(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierProductMappingDto,
  ) {
    return this.productsService.mapSupplierProduct(context, id, dto);
  }

  @Patch(':id/products/:mappingId')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_PRODUCTS)
  @ApiOperation({ summary: 'Update supplier product mapping' })
  updateMappedProduct(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mappingId', ParseUUIDPipe) mappingId: string,
    @Body() dto: UpdateSupplierProductMappingDto,
  ) {
    return this.productsService.updateSupplierProduct(
      context,
      id,
      mappingId,
      dto,
    );
  }

  @Post(':id/documents')
  @RequirePermissions(OPTICA_PERMISSIONS.SUPPLIERS_UPDATE)
  @ApiOperation({ summary: 'Record supplier document reference' })
  addDocument(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierDocumentDto,
  ) {
    return this.suppliersService.addDocument(context, id, dto);
  }

  @Get(':id/purchase-history')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW_PURCHASE_HISTORY)
  @ApiOperation({
    summary: 'Get supplier procurement, GRN, return & invoice history',
  })
  getPurchaseHistory(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliersService.getPurchaseHistory(context, id);
  }
}
