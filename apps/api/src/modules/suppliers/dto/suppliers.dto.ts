import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  GSTIN_REGEX,
  INDIAN_STATE_CODE_REGEX,
  INVENTORY_UNITS,
  PAN_REGEX,
  SUPPLIER_ADDRESS_TYPES,
  SUPPLIER_STATUSES,
  SUPPLIER_TYPES,
} from '@optica/validators';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ListSuppliersQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: SUPPLIER_STATUSES })
  @IsOptional()
  @IsIn(SUPPLIER_STATUSES)
  status?: (typeof SUPPLIER_STATUSES)[number];

  @ApiPropertyOptional({ enum: SUPPLIER_TYPES })
  @IsOptional()
  @IsIn(SUPPLIER_TYPES)
  supplierType?: (typeof SUPPLIER_TYPES)[number];

  @ApiPropertyOptional({
    enum: ['supplierName', 'supplierCode', 'createdAt'],
    default: 'createdAt',
  })
  @IsOptional()
  @IsIn(['supplierName', 'supplierCode', 'createdAt'])
  sortBy?: 'supplierName' | 'supplierCode' | 'createdAt' = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';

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
}

export class CreateSupplierDto {
  @ApiPropertyOptional({ example: 'SUP-000001' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  supplierCode?: string;

  @ApiProperty({ example: 'EssilorLuxottica India Pvt Ltd' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  supplierName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  legalName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;

  @ApiPropertyOptional({ enum: SUPPLIER_TYPES, default: 'DISTRIBUTOR' })
  @IsOptional()
  @IsIn(SUPPLIER_TYPES)
  supplierType?: (typeof SUPPLIER_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  primaryContactName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  alternatePhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  website?: string;

  @ApiPropertyOptional({ example: '27AAACE1234F1Z5' })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'Enter a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'AAACE1234F' })
  @IsOptional()
  @IsString()
  @Matches(PAN_REGEX, {
    message: 'Enter a valid 10-character Indian PAN',
  })
  pan?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  businessRegistrationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shippingAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional({ example: '29' })
  @IsOptional()
  @IsString()
  @Matches(INDIAN_STATE_CODE_REGEX, {
    message: 'Enter a valid 2-digit Indian state code (e.g. 27, 29)',
  })
  stateCode?: string;

  @ApiPropertyOptional({ example: '560001' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  pincode?: string;

  @ApiPropertyOptional({ default: 'India' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  paymentTermsDays?: number;

  @ApiPropertyOptional({ example: '500000.00' })
  @IsOptional()
  @IsNumberString()
  creditLimit?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  openingBalance?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Set true only when explicitly permitting another supplier with the same GSTIN',
  })
  @IsOptional()
  @IsBoolean()
  allowDuplicateGstin?: boolean;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  supplierName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  legalName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string | null;

  @ApiPropertyOptional({ enum: SUPPLIER_TYPES })
  @IsOptional()
  @IsIn(SUPPLIER_TYPES)
  supplierType?: (typeof SUPPLIER_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  primaryContactName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  alternatePhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  website?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'Enter a valid 15-character Indian GSTIN',
  })
  gstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(PAN_REGEX, {
    message: 'Enter a valid 10-character Indian PAN',
  })
  pan?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  businessRegistrationNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shippingAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(INDIAN_STATE_CODE_REGEX, {
    message: 'Enter a valid 2-digit Indian state code (e.g. 27, 29)',
  })
  stateCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  pincode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  paymentTermsDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  creditLimit?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowDuplicateGstin?: boolean;
}

export class UpdateSupplierStatusDto {
  @ApiProperty({ enum: SUPPLIER_STATUSES })
  @IsIn(SUPPLIER_STATUSES)
  status!: (typeof SUPPLIER_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateSupplierContactDto {
  @ApiProperty({ example: 'Rohan Sharma' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({ example: 'Key Account Manager' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  designation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  alternatePhone?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateSupplierContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  designation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  alternatePhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateSupplierAddressDto {
  @ApiPropertyOptional({ enum: SUPPLIER_ADDRESS_TYPES, default: 'BILLING' })
  @IsOptional()
  @IsIn(SUPPLIER_ADDRESS_TYPES)
  addressType?: (typeof SUPPLIER_ADDRESS_TYPES)[number];

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  addressLine1!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  state!: string;

  @ApiPropertyOptional({ example: '27' })
  @IsOptional()
  @IsString()
  @Matches(INDIAN_STATE_CODE_REGEX, {
    message: 'Enter a valid 2-digit Indian state code',
  })
  stateCode?: string;

  @ApiProperty({ example: '400001' })
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  pincode!: string;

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

export class UpdateSupplierAddressDto {
  @ApiPropertyOptional({ enum: SUPPLIER_ADDRESS_TYPES })
  @IsOptional()
  @IsIn(SUPPLIER_ADDRESS_TYPES)
  addressType?: (typeof SUPPLIER_ADDRESS_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(3)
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
  @MinLength(2)
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(INDIAN_STATE_CODE_REGEX, {
    message: 'Enter a valid 2-digit Indian state code',
  })
  stateCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  pincode?: string;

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

export class CreateSupplierProductMappingDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productVariantId?: string;

  @ApiProperty({ example: 'LUX-RB3025-G58' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  supplierProductCode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  supplierProductName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  supplierBarcode?: string;

  @ApiPropertyOptional({ enum: INVENTORY_UNITS, default: 'PIECE' })
  @IsOptional()
  @IsIn(INVENTORY_UNITS)
  purchaseUnit?: (typeof INVENTORY_UNITS)[number];

  @ApiPropertyOptional({
    example: '1',
    description:
      'Explicit multiplier converting purchaseUnit to product inventoryUnit (required when purchaseUnit != inventoryUnit)',
  })
  @IsOptional()
  @IsNumberString()
  unitConversionFactor?: string;

  @ApiPropertyOptional({ example: '1', default: '1' })
  @IsOptional()
  @IsNumberString()
  minimumOrderQuantity?: string;

  @ApiPropertyOptional({ example: '2800.00' })
  @IsOptional()
  @IsNumberString()
  standardPurchasePrice?: string;

  @ApiPropertyOptional({ example: '2750.00' })
  @IsOptional()
  @IsNumberString()
  lastPurchasePrice?: string;

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leadTimeDays?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPreferred?: boolean;
}

export class UpdateSupplierProductMappingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  supplierProductCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  supplierProductName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  supplierBarcode?: string | null;

  @ApiPropertyOptional({ enum: INVENTORY_UNITS })
  @IsOptional()
  @IsIn(INVENTORY_UNITS)
  purchaseUnit?: (typeof INVENTORY_UNITS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  unitConversionFactor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  minimumOrderQuantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  standardPurchasePrice?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  lastPurchasePrice?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leadTimeDays?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPreferred?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateSupplierDocumentDto {
  @ApiProperty({ example: 'GST Registration Certificate' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ example: 'GST_CERTIFICATE' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  documentType!: string;

  @ApiProperty({ example: 'DOC-2026-001' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  documentReference!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  externalUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
