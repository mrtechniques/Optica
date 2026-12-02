import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { CustomerActivityService } from './customer-activity.service';
import { CustomerDuplicateService } from './customer-duplicate.service';
import { CustomerExportService } from './customer-export.service';
import { CustomerFamilyService } from './customer-family.service';
import { CustomerImportService } from './customer-import.service';
import { CustomerMergeService } from './customer-merge.service';
import { CustomerSearchService } from './customer-search.service';
import { CustomersService } from './customers.service';
import {
  AssignCustomerTagDto,
  CheckDuplicateCustomerDto,
  CreateCustomerDto,
  CreateCustomerNoteDto,
  CreateCustomerTagDto,
  CustomerActivityQueryDto,
  CustomerAddressDto,
  CustomerContactDto,
  ExecuteCustomerImportDto,
  LinkFamilyMemberDto,
  MergeCustomerDto,
  PreviewCustomerImportDto,
  RecordBranchInteractionDto,
  RegisterFamilyMemberDto,
  SearchCustomersQueryDto,
  UpdateCustomerAddressDto,
  UpdateCustomerConsentDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
  UpdatePrimaryAccountHolderDto,
} from './dto/customer.dto';

@ApiTags('Customers & CRM')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@ApiHeader({
  name: CONTEXT_HEADERS.BRANCH_ID,
  required: false,
  description: 'Optional active branch UUID for branch-aware CRM interactions',
})
@RequireModule(OPTICA_MODULE_KEYS.CUSTOMERS)
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly customerSearchService: CustomerSearchService,
    private readonly customerDuplicateService: CustomerDuplicateService,
    private readonly customerActivityService: CustomerActivityService,
    private readonly customerImportService: CustomerImportService,
    private readonly customerExportService: CustomerExportService,
    private readonly customerMergeService: CustomerMergeService,
    private readonly customerFamilyService: CustomerFamilyService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({
    summary: 'List, search, sort, and paginate organization customers',
  })
  listCustomers(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchCustomersQueryDto,
  ) {
    return this.customerSearchService.searchCustomers(context, query);
  }

  @Get('search')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'Fast server-side search for customers' })
  searchCustomers(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchCustomersQueryDto,
  ) {
    return this.customerSearchService.searchCustomers(context, query);
  }

  @Get('tags')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'List all customer CRM tags in the organization' })
  listOrganizationTags(@TenantContext() context: FullTenantContext) {
    return this.customersService.listOrganizationTags(context);
  }

  @Post('tags')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_TAGS)
  @ApiOperation({ summary: 'Create an organization customer CRM tag' })
  createTag(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateCustomerTagDto,
  ) {
    return this.customersService.createTag(context, dto);
  }

  @Post('check-duplicates')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({
    summary: 'Check for potential duplicate customers within organization',
  })
  checkDuplicates(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CheckDuplicateCustomerDto,
  ) {
    return this.customerDuplicateService.findPotentialDuplicates(
      context.organizationId,
      dto,
    );
  }

  @Get('export')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_EXPORT)
  @ApiOperation({
    summary:
      'Export filtered organization customers to CSV (formula-injection safe, excludes internal notes)',
  })
  async exportCustomers(
    @TenantContext() context: FullTenantContext,
    @Query() query: SearchCustomersQueryDto,
    @Req() req: SecurityRequestContext,
    @Res() res: Response,
  ) {
    const result = await this.customerExportService.exportCustomersCsv(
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
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_IMPORT)
  @ApiOperation({
    summary: 'Parse, validate, and preview (or execute) CSV customer import',
  })
  previewImport(
    @TenantContext() context: FullTenantContext,
    @Body() dto: PreviewCustomerImportDto,
  ) {
    return this.customerImportService.previewImport(context, dto);
  }

  @Get('import/:jobId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_IMPORT)
  @ApiOperation({ summary: 'Inspect customer CSV import job summary & errors' })
  getImportJob(
    @TenantContext() context: FullTenantContext,
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ) {
    return this.customerImportService.getImportJob(context, jobId);
  }

  @Post('import/:jobId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_IMPORT)
  @ApiOperation({
    summary:
      'Confirm and commit validated rows from a previewed CSV import job',
  })
  confirmImport(
    @TenantContext() context: FullTenantContext,
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() dto: ExecuteCustomerImportDto,
  ) {
    return this.customerImportService.executeImport(context, jobId, dto);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_CREATE)
  @ApiOperation({ summary: 'Register a new organization customer' })
  createCustomer(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateCustomerDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customersService.createCustomer(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':customerId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'Get full customer CRM profile and timeline' })
  getCustomer(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customersService.getCustomerDetails(context, customerId);
  }

  @Patch(':customerId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Update customer profile and contact fields' })
  updateCustomer(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customersService.updateCustomer(context, customerId, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Patch(':customerId/status')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_DEACTIVATE)
  @ApiOperation({
    summary: 'Deactivate or reactivate a customer while preserving history',
  })
  updateCustomerStatus(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdateCustomerStatusDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customersService.updateCustomerStatus(
      context,
      customerId,
      dto,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );
  }

  @Get(':customerId/addresses')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'List customer addresses' })
  listAddresses(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customersService.listAddresses(context, customerId);
  }

  @Post(':customerId/addresses')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Add an address to a customer' })
  addAddress(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: CustomerAddressDto,
  ) {
    return this.customersService.addAddress(context, customerId, dto);
  }

  @Patch(':customerId/addresses/:addressId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Update an individual customer address' })
  updateAddress(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
    @Body() dto: UpdateCustomerAddressDto,
  ) {
    return this.customersService.updateAddress(
      context,
      customerId,
      addressId,
      dto,
    );
  }

  @Delete(':customerId/addresses/:addressId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Delete a customer address' })
  deleteAddress(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
  ) {
    return this.customersService.deleteAddress(context, customerId, addressId);
  }

  @Post(':customerId/contacts')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Add an additional contact method to a customer' })
  addContact(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: CustomerContactDto,
  ) {
    return this.customersService.addContact(context, customerId, dto);
  }

  @Delete(':customerId/contacts/:contactId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({ summary: 'Remove an additional customer contact method' })
  deleteContact(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ) {
    return this.customersService.deleteContact(context, customerId, contactId);
  }

  @Get(':customerId/activity')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({
    summary: 'List branch-aware customer interaction timeline',
  })
  listActivity(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Query() query: CustomerActivityQueryDto,
  ) {
    return this.customerActivityService.listActivity(
      context,
      customerId,
      query,
    );
  }

  @Post(':customerId/interactions')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_ADD_NOTES)
  @ApiOperation({
    summary: 'Record a branch visit or general CRM interaction on customer',
  })
  recordInteraction(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: RecordBranchInteractionDto,
  ) {
    return this.customerActivityService.recordBranchInteraction(
      context,
      customerId,
      dto,
    );
  }

  @Get(':customerId/notes')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_ADD_NOTES)
  @ApiOperation({ summary: 'Read internal customer CRM notes' })
  listNotes(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customerActivityService.listNotes(context, customerId);
  }

  @Post(':customerId/notes')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_ADD_NOTES)
  @ApiOperation({ summary: 'Add an internal or CRM note to a customer' })
  addNote(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: CreateCustomerNoteDto,
  ) {
    return this.customerActivityService.addNote(context, customerId, dto);
  }

  @Post(':customerId/tags')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_TAGS)
  @ApiOperation({ summary: 'Assign a CRM tag to a customer' })
  assignTag(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: AssignCustomerTagDto,
  ) {
    return this.customersService.assignTagToCustomer(context, customerId, dto);
  }

  @Delete(':customerId/tags/:tagId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_TAGS)
  @ApiOperation({ summary: 'Remove a CRM tag from a customer' })
  removeTag(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
  ) {
    return this.customersService.removeTagFromCustomer(
      context,
      customerId,
      tagId,
    );
  }

  @Get(':customerId/consents')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({
    summary: 'Get customer communication consent preferences and audit history',
  })
  getConsents(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customersService.getConsents(context, customerId);
  }

  @Patch(':customerId/consents')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_CONSENTS)
  @ApiOperation({
    summary:
      'Update customer transactional and marketing communication consent preferences',
  })
  updateConsents(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdateCustomerConsentDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customersService.updateConsents(context, customerId, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':customerId/merge-preview')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MERGE)
  @ApiOperation({
    summary: 'Compare surviving and source customers before confirming merge',
  })
  previewMerge(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Query('sourceCustomerId', ParseUUIDPipe) sourceCustomerId: string,
  ) {
    return this.customerMergeService.previewMerge(
      context,
      customerId,
      sourceCustomerId,
    );
  }

  @Post(':customerId/merge')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_MERGE)
  @ApiOperation({
    summary:
      'Transactionally merge a duplicate customer into the surviving customer record',
  })
  mergeCustomer(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: MergeCustomerDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customerMergeService.mergeCustomers(context, customerId, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':customerId/family')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({
    summary:
      'Get customer family relationships, C/O metadata, primary account holder, and dependents',
  })
  getFamilyOverview(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customerFamilyService.getFamilyOverview(context, customerId);
  }

  @Post(':customerId/family/link')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({
    summary: 'Link an existing organization customer as a family member',
  })
  linkFamilyMember(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: LinkFamilyMemberDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customerFamilyService.linkExistingFamilyMember(
      context,
      customerId,
      dto,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );
  }

  @Post(':customerId/family/register')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_CREATE)
  @ApiOperation({
    summary:
      'Register a new independent customer profile and link as a family member',
  })
  registerFamilyMember(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: RegisterFamilyMemberDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customerFamilyService.registerFamilyMember(
      context,
      customerId,
      dto,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );
  }

  @Patch(':customerId/primary-account-holder')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({
    summary:
      'Assign, change, or detach primary account holder (promote dependent to independent holder)',
  })
  updatePrimaryAccountHolder(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdatePrimaryAccountHolderDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customerFamilyService.updatePrimaryAccountHolder(
      context,
      customerId,
      dto,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );
  }

  @Delete(':customerId/family/:relationshipId')
  @RequirePermissions(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE)
  @ApiOperation({
    summary:
      'Remove a family relationship link while preserving both customer profiles',
  })
  removeFamilyRelationship(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Req() req: SecurityRequestContext,
  ) {
    return this.customerFamilyService.removeRelationship(
      context,
      customerId,
      relationshipId,
      {
        ipAddress: req.ip ?? req.socket?.remoteAddress,
        requestId: req.requestId,
      },
    );
  }
}
