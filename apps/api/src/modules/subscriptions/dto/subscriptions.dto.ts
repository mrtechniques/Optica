import {
  IsArray,
  IsBoolean,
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

export class CreateSubscriptionPlanDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBranches?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxUsers?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxStorageMb?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  monthlyTransactionLimit?: number | null;

  @IsArray()
  @IsString({ each: true })
  includedModules!: string[];

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monthlyPrice!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  annualPrice!: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  trialDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsBoolean()
  isCustom?: boolean;

  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;
}

export class UpdateSubscriptionPlanDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBranches?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxUsers?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxStorageMb?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  monthlyTransactionLimit?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  includedModules?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  annualPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  trialDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;
}

export class StartSubscriptionCheckoutDto {
  @IsUUID()
  planId!: string;

  @IsEnum(['MONTHLY', 'ANNUAL'])
  billingCycle!: 'MONTHLY' | 'ANNUAL';

  @IsOptional()
  @IsEnum(['MOCK_SANDBOX', 'RAZORPAY', 'CASHFREE'])
  gateway?: 'MOCK_SANDBOX' | 'RAZORPAY' | 'CASHFREE';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class VerifyPaymentDto {
  @IsString()
  @MinLength(4)
  providerOrderId!: string;

  @IsString()
  @MinLength(4)
  providerPaymentId!: string;

  @IsString()
  @MinLength(4)
  signature!: string;
}

export class ChangePlanPreviewDto {
  @IsUUID()
  targetPlanId!: string;

  @IsEnum(['MONTHLY', 'ANNUAL'])
  targetBillingCycle!: 'MONTHLY' | 'ANNUAL';
}

export class CancelSubscriptionDto {
  @IsBoolean()
  immediate!: boolean;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class UpdateBillingDetailsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  billingName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  billingEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  billingPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  billingStateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  billingGstin?: string;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}

export class RequestRefundDto {
  @IsUUID()
  paymentId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class ExtendTrialDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  additionalDays!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class UpdateBillingConfigDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  platformLegalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  platformStateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  platformGstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnSacCode?: string;

  @IsOptional()
  @IsBoolean()
  gstEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(28)
  gstRatePercent?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  invoicePrefix?: string;

  @IsOptional()
  @IsEnum(['MOCK_SANDBOX', 'RAZORPAY', 'CASHFREE'])
  activeGateway?: 'MOCK_SANDBOX' | 'RAZORPAY' | 'CASHFREE';

  @IsOptional()
  @IsBoolean()
  trialsEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  defaultTrialDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  gracePeriodDays?: number;

  @IsOptional()
  @IsBoolean()
  allowImmediateDowngrade?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRefunds?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  refundWindowDays?: number;
}

export class ConfigurePaymentProviderDto {
  @IsEnum(['MOCK_SANDBOX', 'RAZORPAY', 'CASHFREE'])
  gateway!: 'MOCK_SANDBOX' | 'RAZORPAY' | 'CASHFREE';

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  displayName!: string;

  @IsBoolean()
  isEnabled!: boolean;

  @IsBoolean()
  isSandbox!: boolean;

  @IsOptional()
  @IsObject()
  credentials?: Record<string, string>;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  webhookSecret?: string;
}
