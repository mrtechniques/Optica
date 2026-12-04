import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ASSEMBLY_FITTING_STATUSES,
  DELIVERY_METHODS,
  EYE_LATERALITIES,
  LABORATORY_ORDER_STATUSES,
  LABORATORY_STATUSES,
  LENS_CATEGORIES,
  QUALITY_CHECK_ITEM_STATUSES,
  QUALITY_INSPECTION_OVERALL_STATUSES,
  REMAKE_REASONS,
  REMAKE_RESPONSIBILITIES,
  SPECTACLE_ORDER_SOURCES,
  SPECTACLE_ORDER_TYPES,
  type AssemblyFittingStatus,
  type DeliveryMethod,
  type EyeLaterality,
  type LaboratoryOrderStatus,
  type LaboratoryStatus,
  type LensCategory,
  type QualityCheckItemStatus,
  type QualityInspectionOverallStatus,
  type RemakeReason,
  type RemakeResponsibility,
  type SpectacleOrderSource,
  type SpectacleOrderType,
} from '@optica/validators';

export class CreateSpectacleOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  saleId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  invoiceId?: string | null;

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
  orderingCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  wearerCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  patientId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  prescriptionId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  externalPrescriptionId?: string | null;

  @ApiPropertyOptional({ enum: SPECTACLE_ORDER_TYPES })
  @IsOptional()
  @IsIn(SPECTACLE_ORDER_TYPES)
  orderType?: SpectacleOrderType;

  @ApiPropertyOptional({ enum: SPECTACLE_ORDER_SOURCES })
  @IsOptional()
  @IsIn(SPECTACLE_ORDER_SOURCES)
  orderSource?: SpectacleOrderSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  priority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedCompletionDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalNotes?: string | null;
}

export class SelectFrameDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  productVariantId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reserveStock?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class AddLensConfigDto {
  @ApiProperty({ enum: EYE_LATERALITIES })
  @IsIn(EYE_LATERALITIES)
  eye!: EyeLaterality;

  @ApiProperty({ enum: LENS_CATEGORIES })
  @IsIn(LENS_CATEGORIES)
  lensCategory!: LensCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lensDesign?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lensMaterial?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  refractiveIndex?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lensBrand?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lensModel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  coating?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  tint?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  photochromic?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  blueFilter?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  polarised?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  labId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  purchaseCost?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  sellingPrice?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class AddFittingMeasurementDto {
  @ApiPropertyOptional({ enum: EYE_LATERALITIES })
  @IsOptional()
  @IsIn(EYE_LATERALITIES)
  eye?: EyeLaterality | null;

  @ApiProperty({ example: 'BINOCULAR_PD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  measurementCode!: string;

  @ApiProperty({ example: '62' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  measurementValue!: string;

  @ApiPropertyOptional({ example: 'mm' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  measurementMethod?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateLaboratoryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  contactPerson?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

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
  @MaxLength(20)
  gstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  supportedLensTypes?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  supportedServices?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  standardTurnaroundDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(180)
  paymentTermsDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class UpdateLaboratoryStatusDto {
  @ApiProperty({ enum: LABORATORY_STATUSES })
  @IsIn(LABORATORY_STATUSES)
  status!: LaboratoryStatus;
}

export class CreateLaboratoryOrderDto {
  @ApiProperty()
  @IsUUID()
  orderId!: string;

  @ApiProperty()
  @IsUUID()
  labId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedReturnDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchaseOrderId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  lensConfigurationIds?: string[];
}

export class UpdateLabOrderStatusDto {
  @ApiProperty({ enum: LABORATORY_ORDER_STATUSES })
  @IsIn(LABORATORY_ORDER_STATUSES)
  status!: LaboratoryOrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string | null;
}

export class ReceiveLabOrderItemDto {
  @ApiProperty()
  @IsUUID()
  laboratoryOrderItemId!: string;

  @ApiProperty({ example: '1' })
  @IsNotEmpty()
  receivedQuantity!: string | number;

  @ApiPropertyOptional({ example: '0' })
  @IsOptional()
  rejectedQuantity?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string | null;
}

export class ReceiveLabOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryReference?: string | null;

  @ApiProperty({ type: [ReceiveLabOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveLabOrderItemDto)
  items!: ReceiveLabOrderItemDto[];
}

export class QualityCheckItemInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  checkCode!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  checkLabel!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  expectedValue?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  measuredValue?: string | null;

  @ApiProperty({ enum: QUALITY_CHECK_ITEM_STATUSES })
  @IsIn(QUALITY_CHECK_ITEM_STATUSES)
  status!: QualityCheckItemStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  remarks?: string | null;
}

export class CreateQualityInspectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  laboratoryOrderId?: string | null;

  @ApiProperty({ enum: QUALITY_INSPECTION_OVERALL_STATUSES })
  @IsIn(QUALITY_INSPECTION_OVERALL_STATUSES)
  overallStatus!: QualityInspectionOverallStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  remarks?: string | null;

  @ApiProperty({ type: [QualityCheckItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QualityCheckItemInputDto)
  checkItems!: QualityCheckItemInputDto[];
}

export class OverrideQualityInspectionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class UpdateAssemblyDto {
  @ApiProperty({ enum: ASSEMBLY_FITTING_STATUSES })
  @IsIn(ASSEMBLY_FITTING_STATUSES)
  fittingStatus!: AssemblyFittingStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adjustmentNotes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  finalInspectionNotes?: string | null;
}

export class CompleteDeliveryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  deliveredToCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  deliveredToRepresentativeId?: string | null;

  @ApiProperty({ enum: DELIVERY_METHODS })
  @IsIn(DELIVERY_METHODS)
  deliveryMethod!: DeliveryMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  receivedByName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  customerAcknowledgement?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateRemakeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  originalLaboratoryOrderId?: string | null;

  @ApiProperty({ enum: REMAKE_REASONS })
  @IsIn(REMAKE_REASONS)
  remakeReason!: RemakeReason;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  defectCategory?: string | null;

  @ApiProperty({ enum: REMAKE_RESPONSIBILITIES })
  @IsIn(REMAKE_RESPONSIBILITIES)
  responsibility!: RemakeResponsibility;

  @ApiPropertyOptional()
  @IsOptional()
  cost?: string | number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;
}
