import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ACCOUNT_NATURES,
  ACCOUNT_SUBTYPES,
  DEPRECIATION_METHODS,
  GST_ENTRY_DIRECTIONS,
  VOUCHER_TYPES,
  type AccountNature,
  type AccountSubtype,
  type DepreciationMethod,
  type GstEntryDirection,
  type VoucherType,
} from '@optica/validators';

export class SetupAccountingDto {
  @ApiPropertyOptional({ default: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  financialYearStartMonth?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireVoucherApproval?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowVoucherSelfApproval?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  voucherApprovalThreshold?: number;
}

export class UpdateAccountingSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireVoucherApproval?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowVoucherSelfApproval?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  voucherApprovalThreshold?: number;
}

export class CreateAccountGroupDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: ACCOUNT_NATURES })
  @IsIn(ACCOUNT_NATURES)
  nature!: AccountNature;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentGroupId?: string;
}

export class CreateLedgerAccountDto {
  @ApiProperty()
  @IsUUID()
  groupId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ enum: ACCOUNT_NATURES })
  @IsIn(ACCOUNT_NATURES)
  nature!: AccountNature;

  @ApiProperty({ enum: ACCOUNT_SUBTYPES })
  @IsIn(ACCOUNT_SUBTYPES)
  subtype!: AccountSubtype;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateLedgerAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class SetOpeningBalanceDto {
  @ApiProperty()
  @IsUUID()
  fiscalYearId!: string;

  @ApiProperty()
  @IsUUID()
  ledgerAccountId!: string;

  @ApiProperty({ default: 0 })
  @IsNumber()
  @Min(0)
  debitBalance!: number;

  @ApiProperty({ default: 0 })
  @IsNumber()
  @Min(0)
  creditBalance!: number;
}

export class CreateFiscalYearDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiProperty()
  @IsDateString()
  startDate!: string;

  @ApiProperty()
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class PeriodLockActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CreateCostCentreDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ default: 'BRANCH' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;
}

export class VoucherLineInputDto {
  @ApiProperty()
  @IsUUID()
  ledgerAccountId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  costCentreId?: string;

  @ApiProperty({ default: 0 })
  @IsNumber()
  @Min(0)
  debitAmount!: number;

  @ApiProperty({ default: 0 })
  @IsNumber()
  @Min(0)
  creditAmount!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  partyType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  partyId?: string;
}

export class CreateVoucherDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty({ enum: VOUCHER_TYPES })
  @IsIn(VOUCHER_TYPES)
  voucherType!: VoucherType;

  @ApiProperty()
  @IsDateString()
  voucherDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  narration?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  postImmediately?: boolean;

  @ApiProperty({ type: [VoucherLineInputDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => VoucherLineInputDto)
  lines!: VoucherLineInputDto[];
}

export class UpdateDraftVoucherDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  voucherDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  narration?: string;

  @ApiPropertyOptional({ type: [VoucherLineInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => VoucherLineInputDto)
  lines?: VoucherLineInputDto[];
}

export class ReverseVoucherDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  reversalDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  narration?: string;
}

export class CreateGstEntryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty({ enum: GST_ENTRY_DIRECTIONS })
  @IsIn(GST_ENTRY_DIRECTIONS)
  direction!: GstEntryDirection;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  sourceModule!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  sourceRecordId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  documentNumber!: string;

  @ApiProperty()
  @IsDateString()
  documentDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  partyGstin?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isInterState?: boolean;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  taxableAmount!: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  cgstAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  sgstAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  igstAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  cessAmount?: number;
}

export class CreateBankAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  ledgerAccountId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  accountName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  bankName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  accountNumber!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ifscCode?: string;
}

export class CreateBankTransactionDto {
  @ApiProperty()
  @IsDateString()
  transactionDate!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  withdrawalAmount?: number;
}

export class ReconcileBankLineDto {
  @ApiProperty()
  @IsUUID()
  bankTransactionId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  matchedVoucherId?: string;
}

export class CreateBankReconciliationDto {
  @ApiProperty()
  @IsUUID()
  bankAccountId!: string;

  @ApiProperty()
  @IsDateString()
  statementDate!: string;

  @ApiProperty()
  @IsNumber()
  statementBalance!: number;

  @ApiProperty({ type: [ReconcileBankLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReconcileBankLineDto)
  lines!: ReconcileBankLineDto[];
}

export class CreateFixedAssetCategoryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: DEPRECIATION_METHODS })
  @IsIn(DEPRECIATION_METHODS)
  depreciationMethod!: DepreciationMethod;

  @ApiProperty({ default: 5 })
  @IsInt()
  @Min(1)
  @Max(100)
  usefulLifeYears!: number;
}

export class CreateFixedAssetDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  assetCode!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty()
  @IsDateString()
  acquisitionDate!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  purchaseValue!: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  residualValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  usefulLifeYears?: number;

  @ApiPropertyOptional({ enum: DEPRECIATION_METHODS })
  @IsOptional()
  @IsIn(DEPRECIATION_METHODS)
  depreciationMethod?: DepreciationMethod;
}

export class RunDepreciationDto {
  @ApiProperty()
  @IsDateString()
  depreciationDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class PostSourceRecordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sourceModule!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sourceRecordId!: string;
}
