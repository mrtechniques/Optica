import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ACCOUNTING_EXPORT_STATUSES,
  GRN_STATUSES,
  INVENTORY_UNITS,
  PO_STATUSES,
  PURCHASE_RETURN_CONDITIONS,
  PURCHASE_RETURN_STATUSES,
  SUPPLIER_INVOICE_STATUSES,
} from '@optica/validators';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ListPurchaseOrdersQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: PO_STATUSES })
  @IsOptional()
  @IsIn(PO_STATUSES)
  status?: (typeof PO_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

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

export class PurchaseOrderItemInputDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  productVariantId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierProductMappingId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnCode?: string;

  @ApiProperty({ example: '10' })
  @IsNumberString()
  orderedQuantity!: string;

  @ApiPropertyOptional({ enum: INVENTORY_UNITS })
  @IsOptional()
  @IsIn(INVENTORY_UNITS)
  unit?: (typeof INVENTORY_UNITS)[number];

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsNumberString()
  unitConversionFactor?: string;

  @ApiProperty({ example: '2500.00' })
  @IsNumberString()
  unitPrice!: string;

  @ApiPropertyOptional({ example: '5.00' })
  @IsOptional()
  @IsNumberString()
  discountPercentage?: string;

  @ApiPropertyOptional({ example: '12.00' })
  @IsOptional()
  @IsNumberString()
  taxRate?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  cgstAmount?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  sgstAmount?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  igstAmount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expectedDeliveryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreatePurchaseOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiPropertyOptional({ example: '2026-12-03' })
  @IsOptional()
  @IsDateString()
  orderDate?: string;

  @ApiPropertyOptional({ example: '2026-12-10' })
  @IsOptional()
  @IsDateString()
  expectedDeliveryDate?: string;

  @ApiPropertyOptional({ default: 'INR' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  shippingCharges?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  otherCharges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  paymentTerms?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @ApiProperty({ type: [PurchaseOrderItemInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemInputDto)
  items!: PurchaseOrderItemInputDto[];
}

export class UpdatePurchaseOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expectedDeliveryDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  shippingCharges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  otherCharges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  paymentTerms?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string | null;

  @ApiPropertyOptional({ type: [PurchaseOrderItemInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemInputDto)
  items?: PurchaseOrderItemInputDto[];
}

export class ApprovalRemarksDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class RejectPurchaseOrderDto {
  @ApiProperty({ example: 'Unit pricing exceeds negotiated vendor rate card' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CancelPurchaseOrderDto {
  @ApiProperty({
    example: 'Supplier out of stock; re-ordering from alternate vendor',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListGrnsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchaseOrderId?: string;

  @ApiPropertyOptional({ enum: GRN_STATUSES })
  @IsOptional()
  @IsIn(GRN_STATUSES)
  status?: (typeof GRN_STATUSES)[number];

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

export class GrnItemInputDto {
  @ApiProperty()
  @IsUUID()
  purchaseOrderItemId!: string;

  @ApiProperty({ example: '10' })
  @IsNumberString()
  receivedQuantity!: string;

  @ApiProperty({ example: '9' })
  @IsNumberString()
  acceptedQuantity!: string;

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsNumberString()
  rejectedQuantity?: string;

  @ApiPropertyOptional({ example: '0' })
  @IsOptional()
  @IsNumberString()
  damagedQuantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  batchNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  manufactureDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  purchaseUnitCost?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class CreateGrnDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsUUID()
  purchaseOrderId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  supplierDeliveryNoteNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  supplierInvoiceReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;

  @ApiProperty({ type: [GrnItemInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GrnItemInputDto)
  items!: GrnItemInputDto[];
}

export class AcceptGrnItemOverrideDto {
  @ApiProperty()
  @IsUUID()
  grnItemId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  acceptedQuantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  rejectedQuantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString()
  damagedQuantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  batchNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  manufactureDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}

export class AcceptGrnDto {
  @ApiPropertyOptional({
    description:
      'Optional idempotency token preventing duplicate stock posting',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;

  @ApiPropertyOptional({ type: [AcceptGrnItemOverrideDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AcceptGrnItemOverrideDto)
  items?: AcceptGrnItemOverrideDto[];
}

export class RejectGrnDto {
  @ApiProperty({ example: 'Wrong optical prescription range supplied' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListPurchaseReturnsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: PURCHASE_RETURN_STATUSES })
  @IsOptional()
  @IsIn(PURCHASE_RETURN_STATUSES)
  status?: (typeof PURCHASE_RETURN_STATUSES)[number];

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

export class PurchaseReturnItemInputDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  productVariantId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  inventoryBatchId?: string;

  @ApiProperty({ example: '2' })
  @IsNumberString()
  quantity!: string;

  @ApiPropertyOptional({ enum: INVENTORY_UNITS })
  @IsOptional()
  @IsIn(INVENTORY_UNITS)
  unit?: (typeof INVENTORY_UNITS)[number];

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsNumberString()
  unitConversionFactor?: string;

  @ApiProperty({ example: '1200.00' })
  @IsNumberString()
  unitCost!: string;

  @ApiProperty({ example: 'Damaged temple hinge upon unpacking' })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  reason!: string;

  @ApiPropertyOptional({
    enum: PURCHASE_RETURN_CONDITIONS,
    default: 'DEFECTIVE',
  })
  @IsOptional()
  @IsIn(PURCHASE_RETURN_CONDITIONS)
  condition?: (typeof PURCHASE_RETURN_CONDITIONS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreatePurchaseReturnDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchaseOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  grnId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  returnDate?: string;

  @ApiProperty({ example: 'Defective frame batch received in shipment' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiProperty({ type: [PurchaseReturnItemInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseReturnItemInputDto)
  items!: PurchaseReturnItemInputDto[];
}

export class RejectPurchaseReturnDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListSupplierInvoicesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: SUPPLIER_INVOICE_STATUSES })
  @IsOptional()
  @IsIn(SUPPLIER_INVOICE_STATUSES)
  status?: (typeof SUPPLIER_INVOICE_STATUSES)[number];

  @ApiPropertyOptional({ enum: ACCOUNTING_EXPORT_STATUSES })
  @IsOptional()
  @IsIn(ACCOUNTING_EXPORT_STATUSES)
  accountingExportStatus?: (typeof ACCOUNTING_EXPORT_STATUSES)[number];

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

export class CreateSupplierInvoiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchaseOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  grnId?: string;

  @ApiProperty({ example: 'INV-LUX-2026-0041' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  supplierInvoiceNumber!: string;

  @ApiProperty({ example: '2026-12-03' })
  @IsDateString()
  invoiceDate!: string;

  @ApiPropertyOptional({ example: '2027-01-02' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiProperty({ example: '10000.00' })
  @IsNumberString()
  taxableAmount!: string;

  @ApiPropertyOptional({ example: '1200.00' })
  @IsOptional()
  @IsNumberString()
  taxAmount?: string;

  @ApiPropertyOptional({ example: '600.00' })
  @IsOptional()
  @IsNumberString()
  cgstAmount?: string;

  @ApiPropertyOptional({ example: '600.00' })
  @IsOptional()
  @IsNumberString()
  sgstAmount?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  igstAmount?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsNumberString()
  discountAmount?: string;

  @ApiProperty({ example: '11200.00' })
  @IsNumberString()
  grandTotal!: string;

  @ApiPropertyOptional({ default: 'INR' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  documentReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateSupplierInvoiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  documentReference?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class DisputeSupplierInvoiceDto {
  @ApiProperty({ example: 'Billed quantity does not match GRN accepted units' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
