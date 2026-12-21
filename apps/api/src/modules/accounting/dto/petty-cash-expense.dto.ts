import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExpensePaymentMethod } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreatePettyCashFundDto {
  @ApiPropertyOptional({ default: 'Branch Petty Cash' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: '5000.00' })
  @IsOptional()
  openingBalance?: string | number;

  @ApiPropertyOptional({
    description: 'Source Cash/Bank ledger account ID if openingBalance > 0',
  })
  @IsOptional()
  @IsUUID()
  sourceAccountId?: string;
}

export class ReplenishPettyCashDto {
  @ApiProperty({ example: '2000.00' })
  @IsNotEmpty()
  amount!: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sourceAccountId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  txnDate?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class RecordPettyCashExpenseDto {
  @ApiProperty({ example: '500.00' })
  @IsNotEmpty()
  amount!: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  txnDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  payee?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  categoryName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  expenseAccountId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Module 19 Document ID for receipt attachment',
  })
  @IsOptional()
  @IsUUID()
  receiptDocumentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class ReconcilePettyCashDto {
  @ApiProperty({ example: '1450.00' })
  @IsNotEmpty()
  physicalCount!: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  reconciliationDate?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  explanation!: string;
}

export class CreateExpenseCategoryDto {
  @ApiProperty({ example: 'COURIER' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @ApiProperty({ example: 'Courier & Delivery' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  ledgerAccountId?: string;
}

export class CreateShopExpenseDto {
  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ example: '2000.00' })
  @IsNotEmpty()
  amount!: string | number;

  @ApiProperty()
  @IsDateString()
  expenseDate!: string;

  @ApiProperty({ example: 'State Electricity Board' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  payee!: string;

  @ApiProperty({ enum: ['CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'PETTY_CASH'] })
  @IsIn(['CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'PETTY_CASH'])
  paymentMethod!: ExpensePaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  paymentAccountId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  receiptDocumentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class ApproveRejectExpenseDto {
  @ApiProperty()
  @IsBoolean()
  approved!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}
