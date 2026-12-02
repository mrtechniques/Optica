import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  CUSTOMER_ADDRESS_TYPES,
  CUSTOMER_CATEGORIES,
  CUSTOMER_CONTACT_TYPES,
  CUSTOMER_GENDERS,
  CUSTOMER_RELATIONSHIP_TYPES,
} from '@optica/validators';

export class CustomerAddressDto {
  @ApiPropertyOptional({ enum: CUSTOMER_ADDRESS_TYPES, default: 'HOME' })
  @IsOptional()
  @IsIn(CUSTOMER_ADDRESS_TYPES)
  addressType?: (typeof CUSTOMER_ADDRESS_TYPES)[number];

  @ApiProperty({ example: '12 MG Road, Near Clock Tower' })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  addressLine1!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string;

  @ApiProperty({ example: 'Mangalore' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @ApiPropertyOptional({ example: 'Dakshina Kannada' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @ApiPropertyOptional({ example: 'Karnataka' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional({ example: '575001' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiPropertyOptional({ default: 'India' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateCustomerAddressDto {
  @ApiPropertyOptional({ enum: CUSTOMER_ADDRESS_TYPES })
  @IsOptional()
  @IsIn(CUSTOMER_ADDRESS_TYPES)
  addressType?: (typeof CUSTOMER_ADDRESS_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  addressLine1?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class CustomerContactDto {
  @ApiProperty({ enum: CUSTOMER_CONTACT_TYPES })
  @IsIn(CUSTOMER_CONTACT_TYPES)
  contactType!: (typeof CUSTOMER_CONTACT_TYPES)[number];

  @ApiPropertyOptional({ example: 'Personal' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;

  @ApiProperty({ example: '+91 9876543210' })
  @IsString()
  @MinLength(3)
  @MaxLength(320)
  value!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateCustomerConsentDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  smsTransactional?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  emailTransactional?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  whatsappTransactional?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  smsMarketing?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  emailMarketing?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  whatsappMarketing?: boolean;

  @ApiPropertyOptional({ example: 'IN_STORE_FORM' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  consentSource?: string;

  @ApiPropertyOptional({ example: 'Customer signed promotional opt-in' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class CreateCustomerDto {
  @ApiProperty({ example: 'Mohammed' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  firstName!: string;

  @ApiPropertyOptional({ example: 'Sheikh' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @ApiPropertyOptional({ example: 'Mohammed Sheikh' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  displayName?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  secondaryPhone?: string;

  @ApiPropertyOptional({ example: 'mohammed@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  alternativeEmail?: string;

  @ApiPropertyOptional({ example: '1992-06-15' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_GENDERS })
  @IsOptional()
  @IsIn(CUSTOMER_GENDERS)
  gender?: (typeof CUSTOMER_GENDERS)[number];

  @ApiPropertyOptional({ enum: CUSTOMER_CATEGORIES, default: 'REGULAR' })
  @IsOptional()
  @IsIn(CUSTOMER_CATEGORIES)
  category?: (typeof CUSTOMER_CATEGORIES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  customCategoryLabel?: string;

  @ApiPropertyOptional({ example: 'WALK_IN' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiPropertyOptional({ example: 'C/O Mohammed Sheikh' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  careOfName?: string;

  @ApiPropertyOptional({ description: 'Optional primary account holder UUID' })
  @IsOptional()
  @IsUUID()
  primaryAccountHolderId?: string;

  @ApiPropertyOptional({ type: CustomerAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CustomerAddressDto)
  address?: CustomerAddressDto;

  @ApiPropertyOptional({ type: [CustomerContactDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomerContactDto)
  contacts?: CustomerContactDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  initialNote?: string;

  @ApiPropertyOptional({ type: UpdateCustomerConsentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateCustomerConsentDto)
  consents?: UpdateCustomerConsentDto;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  blockIfDuplicate?: boolean;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(240)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  secondaryPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  alternativeEmail?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string | null;

  @ApiPropertyOptional({ enum: CUSTOMER_GENDERS })
  @IsOptional()
  @IsIn(CUSTOMER_GENDERS)
  gender?: (typeof CUSTOMER_GENDERS)[number] | null;

  @ApiPropertyOptional({ enum: CUSTOMER_CATEGORIES })
  @IsOptional()
  @IsIn(CUSTOMER_CATEGORIES)
  category?: (typeof CUSTOMER_CATEGORIES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  customCategoryLabel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  careOfName?: string | null;
}

export class UpdateCustomerStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  status!: 'ACTIVE' | 'INACTIVE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class CheckDuplicateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  secondaryPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(320)
  alternativeEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  excludeCustomerId?: string;
}

export class SearchCustomersQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'MERGED', 'ALL'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'MERGED', 'ALL'])
  status?: 'ACTIVE' | 'INACTIVE' | 'MERGED' | 'ALL';

  @ApiPropertyOptional({ enum: CUSTOMER_CATEGORIES })
  @IsOptional()
  @IsIn(CUSTOMER_CATEGORIES)
  category?: (typeof CUSTOMER_CATEGORIES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tagId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  createdFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  createdTo?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    enum: ['createdAt', 'displayName', 'customerNumber', 'lastInteractionAt'],
    default: 'createdAt',
  })
  @IsOptional()
  @IsIn(['createdAt', 'displayName', 'customerNumber', 'lastInteractionAt'])
  sortBy?:
    'createdAt' | 'displayName' | 'customerNumber' | 'lastInteractionAt' =
    'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}

export class CreateCustomerNoteDto {
  @ApiProperty({ example: 'Prefers lightweight rimless titanium frames.' })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  content!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class RecordBranchInteractionDto {
  @ApiPropertyOptional({ default: 'BRANCH_VISIT' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  eventType?: string;

  @ApiProperty({ example: 'Visited Mangalore branch for frame adjustment' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class CustomerActivityQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

export class CreateCustomerTagDto {
  @ApiProperty({ example: 'Frequent customer' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: '#0f766e' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
}

export class AssignCustomerTagDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tagId?: string;

  @ApiPropertyOptional({ example: 'VIP Priority' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;
}

export class PreviewCustomerImportDto {
  @ApiPropertyOptional({ example: 'customers.csv' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fileName?: string;

  @ApiProperty({ description: 'Raw CSV payload including header row' })
  @IsString()
  @MinLength(3)
  csvContent!: string;

  @ApiPropertyOptional({
    description: 'Optional map of CSV header -> customer field name',
  })
  @IsOptional()
  @IsObject()
  columnMapping?: Record<string, string>;

  @ApiPropertyOptional({
    description: 'Set true to immediately commit valid non-duplicate rows',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  executeImmediately?: boolean;
}

export class ExecuteCustomerImportDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  skipDuplicates?: boolean;

  @ApiPropertyOptional({ enum: CUSTOMER_CATEGORIES, default: 'REGULAR' })
  @IsOptional()
  @IsIn(CUSTOMER_CATEGORIES)
  defaultCategory?: (typeof CUSTOMER_CATEGORIES)[number];

  @ApiPropertyOptional({ default: 'CSV_IMPORT' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  defaultSource?: string;
}

export class MergeCustomerDto {
  @ApiProperty({ description: 'Duplicate customer UUID to merge into target' })
  @IsUUID()
  sourceCustomerId!: string;

  @ApiPropertyOptional({
    description: 'Explicit field overrides selected by user for survivor',
  })
  @IsOptional()
  @IsObject()
  retainedFields?: Record<string, unknown>;

  @ApiProperty({ default: true })
  @IsBoolean()
  confirm!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class LinkFamilyMemberDto {
  @ApiProperty({ description: 'Existing customer UUID in same organization' })
  @IsUUID()
  relatedCustomerId!: string;

  @ApiProperty({ enum: CUSTOMER_RELATIONSHIP_TYPES })
  @IsIn(CUSTOMER_RELATIONSHIP_TYPES)
  relationshipType!: (typeof CUSTOMER_RELATIONSHIP_TYPES)[number];

  @ApiPropertyOptional({
    description:
      'Required free-text description when relationshipType is OTHER',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  relationshipDescription?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimaryContact?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAuthorizedRepresentative?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  linkAsPrimaryAccountDependent?: boolean;
}

export class RegisterFamilyMemberDto {
  @ApiProperty({ example: 'Ahmed' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  firstName!: string;

  @ApiPropertyOptional({ example: 'Sheikh' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_GENDERS })
  @IsOptional()
  @IsIn(CUSTOMER_GENDERS)
  gender?: (typeof CUSTOMER_GENDERS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional({ example: 'Mohammed Sheikh' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  careOfName?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_CATEGORIES, default: 'FAMILY' })
  @IsOptional()
  @IsIn(CUSTOMER_CATEGORIES)
  category?: (typeof CUSTOMER_CATEGORIES)[number];

  @ApiProperty({ enum: CUSTOMER_RELATIONSHIP_TYPES })
  @IsIn(CUSTOMER_RELATIONSHIP_TYPES)
  relationshipType!: (typeof CUSTOMER_RELATIONSHIP_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  relationshipDescription?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  setAsPrimaryAccountDependent?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimaryContact?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAuthorizedRepresentative?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

export class UpdatePrimaryAccountHolderDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'Target primary account holder UUID, or null to become an independent account holder',
  })
  @IsOptional()
  @IsUUID()
  primaryAccountHolderId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Optional C/O name override or null to clear',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  careOfName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
