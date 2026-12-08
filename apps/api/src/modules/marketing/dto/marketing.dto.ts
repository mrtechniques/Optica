import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpsertLoyaltyProgramDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsBoolean()
  isActive!: boolean;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  spendPerPoint!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  pointsPerUnit!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.01)
  pointMonetaryValue!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minPurchaseAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minRedemptionPoints?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(100)
  maxRedemptionPercent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxPointsPerTx?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expiryDays?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  earningBasis?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  eligibleBranchIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  eligibleCategories?: string[];
}

export class ManualLoyaltyAdjustmentDto {
  @IsUUID()
  customerId!: string;

  @Type(() => Number)
  @IsInt()
  pointsDelta!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class ReservePointsDto {
  @IsUUID()
  customerId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  points!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  eligibleInvoiceAmount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class CreateLoyaltyTierDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minLifetimeSpend!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  minLifetimePoints!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  earningMultiplier?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  birthdayBonusPoints?: number;

  @IsOptional()
  @IsBoolean()
  priorityService?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

export class CreateLoyaltyRewardDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  rewardType?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  pointsRequired!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monetaryValue?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  totalLimit?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  perCustomerLimit?: number | null;

  @IsOptional()
  @IsDateString()
  validUntil?: string | null;
}

export class RedeemRewardDto {
  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class CreateMarketingCouponDto {
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @IsEnum([
    'PERCENTAGE',
    'FIXED_AMOUNT',
    'FRAME_DISCOUNT',
    'LENS_DISCOUNT',
    'CONTACT_LENS_DISCOUNT',
    'ACCESSORY_DISCOUNT',
  ])
  discountType!:
    | 'PERCENTAGE'
    | 'FIXED_AMOUNT'
    | 'FRAME_DISCOUNT'
    | 'LENS_DISCOUNT'
    | 'CONTACT_LENS_DISCOUNT'
    | 'ACCESSORY_DISCOUNT';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  discountValue!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  maxDiscount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minPurchaseAmount?: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  totalUsageLimit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  perCustomerLimit?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  eligibleBranchIds?: string[];

  @IsOptional()
  @IsBoolean()
  isStackable?: boolean;
}

export class ValidateCouponDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  code!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  purchaseAmount!: number;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class UpsertReferralProgramDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsBoolean()
  isActive!: boolean;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minQualifyingSpend!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  referrerBonusPoints!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  referredBonusPoints!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxReferralsPerUser?: number;
}

export class CreateReferralDto {
  @IsUUID()
  referrerCustomerId!: string;

  @IsUUID()
  referredCustomerId!: string;
}

export class CreateSegmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @IsObject()
  filterRules!: {
    minPointsBalance?: number;
    tierCode?: string;
    branchId?: string;
    hasConsentEmail?: boolean;
    hasConsentSms?: boolean;
  };
}

export class CreateCampaignDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsEnum([
    'PROMOTIONAL',
    'LOYALTY',
    'BIRTHDAY',
    'ANNIVERSARY',
    'REFERRAL',
    'WIN_BACK',
    'NEW_CUSTOMER',
    'SEASONAL',
    'PRESCRIPTION_RENEWAL',
    'PRODUCT_LAUNCH',
  ])
  campaignType!:
    | 'PROMOTIONAL'
    | 'LOYALTY'
    | 'BIRTHDAY'
    | 'ANNIVERSARY'
    | 'REFERRAL'
    | 'WIN_BACK'
    | 'NEW_CUSTOMER'
    | 'SEASONAL'
    | 'PRESCRIPTION_RENEWAL'
    | 'PRODUCT_LAUNCH';

  @IsOptional()
  @IsUUID()
  segmentId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  branchIds?: string[];

  @IsEnum(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP'])
  channel!: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  messageSubject?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  messageBody!: string;
}
