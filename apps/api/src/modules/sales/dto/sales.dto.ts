import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  SALE_PAYMENT_METHODS,
  SALE_TYPES,
  SALES_DISCOUNT_TYPES,
  SALES_RETURN_REASONS,
  type SalePaymentMethod,
  type SalesDiscountType,
  type SalesReturnReason,
  type SaleType,
} from '@optica/validators';

export class SalesLineItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  variantId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @ApiProperty({ example: '1' })
  @IsNotEmpty()
  quantity!: string | number;

  @ApiPropertyOptional({ example: '1500.00' })
  @IsOptional()
  unitPriceOverride?: string | number | null;

  @ApiPropertyOptional({ enum: SALES_DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(SALES_DISCOUNT_TYPES)
  discountType?: SalesDiscountType | null;

  @ApiPropertyOptional({ example: '0' })
  @IsOptional()
  discountValue?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  discountReason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  wearerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class SalePaymentInputDto {
  @ApiProperty({ enum: SALE_PAYMENT_METHODS })
  @IsIn(SALE_PAYMENT_METHODS)
  paymentMethod!: SalePaymentMethod;

  @ApiProperty({ example: '1500.00' })
  @IsNotEmpty()
  amount!: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGatewayConfirmed?: boolean;
}

export class CreateQuotationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  payerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  wearerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderingCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validUntil?: string | null;

  @ApiPropertyOptional({ enum: SALES_DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(SALES_DISCOUNT_TYPES)
  discountType?: SalesDiscountType | null;

  @ApiPropertyOptional()
  @IsOptional()
  discountValue?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  discountReason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerState?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerGstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [SalesLineItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesLineItemDto)
  items!: SalesLineItemDto[];
}

export class UpdateQuotationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  payerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  wearerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderingCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validUntil?: string | null;

  @ApiPropertyOptional({ enum: SALES_DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(SALES_DISCOUNT_TYPES)
  discountType?: SalesDiscountType | null;

  @ApiPropertyOptional()
  @IsOptional()
  discountValue?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  discountReason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerState?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerGstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional({ type: [SalesLineItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesLineItemDto)
  items?: SalesLineItemDto[];
}

export class CreateDraftSaleDto {
  @ApiPropertyOptional({ enum: SALE_TYPES })
  @IsOptional()
  @IsIn(SALE_TYPES)
  saleType?: SaleType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  payerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  wearerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderingCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  walkInName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  walkInPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerState?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerGstin?: string | null;

  @ApiPropertyOptional({ enum: SALES_DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(SALES_DISCOUNT_TYPES)
  discountType?: SalesDiscountType | null;

  @ApiPropertyOptional()
  @IsOptional()
  discountValue?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  discountReason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string | null;

  @ApiProperty({ type: [SalesLineItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesLineItemDto)
  items!: SalesLineItemDto[];
}

export class CheckoutSaleDto extends CreateDraftSaleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  saleId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowCreditSale?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dueDate?: string | null;

  @ApiPropertyOptional({ type: [SalePaymentInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalePaymentInputDto)
  payments?: SalePaymentInputDto[];
}

export class AddSalePaymentDto extends SalePaymentInputDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string | null;
}

export class VoidSaleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class SalesReturnItemInputDto {
  @ApiProperty()
  @IsUUID()
  saleItemId!: string;

  @ApiProperty({ example: '1' })
  @IsNotEmpty()
  quantity!: string | number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isRestockable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  conditionNote?: string | null;
}

export class CreateSalesReturnDto {
  @ApiProperty()
  @IsUUID()
  saleId!: string;

  @ApiProperty({ enum: SALES_RETURN_REASONS })
  @IsIn(SALES_RETURN_REASONS)
  reason!: SalesReturnReason;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reasonDetails?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isExchange?: boolean;

  @ApiProperty({ type: [SalesReturnItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesReturnItemInputDto)
  items!: SalesReturnItemInputDto[];
}

export class IssueRefundDto {
  @ApiProperty({ enum: SALE_PAYMENT_METHODS })
  @IsIn(SALE_PAYMENT_METHODS)
  paymentMethod!: SalePaymentMethod;

  @ApiProperty({ example: '500.00' })
  @IsNotEmpty()
  amount!: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}
