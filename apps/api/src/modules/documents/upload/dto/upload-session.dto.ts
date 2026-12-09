import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { GLOBAL_MAX_UPLOAD_BYTES } from '../../validation/file-type-policy';

export class CreateUploadSessionDto {
  @ApiProperty({ example: 'Patient Refraction Report' })
  @IsString()
  @MaxLength(255)
  title!: string;

  @ApiProperty({ example: 'CLINICAL_REPORT' })
  @IsString()
  @MaxLength(80)
  categoryCode!: string;

  @ApiProperty({ example: 'REFRACTION_REPORT' })
  @IsString()
  @MaxLength(80)
  documentType!: string;

  @ApiProperty({ example: 'refraction-report.pdf' })
  @IsString()
  @MaxLength(255)
  originalFileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  @MaxLength(160)
  declaredMimeType!: string;

  @ApiProperty({ example: 102400 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(GLOBAL_MAX_UPLOAD_BYTES)
  declaredSizeBytes!: number;

  @ApiPropertyOptional({
    description: 'Optional 64-char hex SHA-256 checksum for integrity check',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-fA-F]{64}$/)
  expectedSha256?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @ApiPropertyOptional({
    enum: [
      'PRIVATE',
      'BRANCH',
      'ORGANIZATION',
      'CLINICAL_RESTRICTED',
      'PORTAL_SHARED',
    ],
  })
  @IsOptional()
  @IsEnum([
    'PRIVATE',
    'BRANCH',
    'ORGANIZATION',
    'CLINICAL_RESTRICTED',
    'PORTAL_SHARED',
  ])
  visibility?:
    | 'PRIVATE'
    | 'BRANCH'
    | 'ORGANIZATION'
    | 'CLINICAL_RESTRICTED'
    | 'PORTAL_SHARED';

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  prescriptionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  encounterId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  spectacleOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  salesInvoiceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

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
  @IsUUID()
  opticalCalculationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supportTicketId?: string;
}
