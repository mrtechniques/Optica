import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PreviewQuotaCorrectionDto {
  @IsUUID()
  organizationId!: string;
}

export class ExecuteQuotaCorrectionDto {
  @IsUUID()
  organizationId!: string;

  @IsUUID()
  previewReportId!: string;

  @IsBoolean()
  @IsOptional()
  dryRun?: boolean;

  @IsBoolean()
  @IsOptional()
  confirmCorrection?: boolean;

  @IsString()
  @IsOptional()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;

  @IsString()
  @IsOptional()
  @MinLength(4)
  @MaxLength(120)
  idempotencyKey?: string;
}
