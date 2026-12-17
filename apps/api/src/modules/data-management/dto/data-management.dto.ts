import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DataExportCategory,
  DataExportFormat,
  DataImportDuplicatePolicy,
  DataImportEntityType,
  DataJobStatus,
} from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateImportJobDto {
  @ApiProperty({ enum: DataImportEntityType })
  @IsEnum(DataImportEntityType)
  entityType!: DataImportEntityType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ enum: DataImportDuplicatePolicy })
  @IsOptional()
  @IsEnum(DataImportDuplicatePolicy)
  duplicatePolicy?: DataImportDuplicatePolicy;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isHistoricalMigration?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  migrationScope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  sourceSystemName?: string;
}

export class UpdateColumnMappingDto {
  @ApiProperty({
    description: 'Map of source column header -> OPTICA field key',
  })
  @IsObject()
  columnMapping!: Record<string, string>;
}

export class SaveMappingProfileDto {
  @ApiProperty({ enum: DataImportEntityType })
  @IsEnum(DataImportEntityType)
  entityType!: DataImportEntityType;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @IsObject()
  columnMapping!: Record<string, string>;
}

export class ConfirmImportJobDto {
  @ApiProperty()
  @IsBoolean()
  confirm!: boolean;

  @ApiPropertyOptional({ enum: DataImportDuplicatePolicy })
  @IsOptional()
  @IsEnum(DataImportDuplicatePolicy)
  duplicatePolicy?: DataImportDuplicatePolicy;
}

export class CreateExportJobDto {
  @ApiProperty({ enum: DataExportCategory })
  @IsEnum(DataExportCategory)
  category!: DataExportCategory;

  @ApiProperty({ enum: DataExportFormat })
  @IsEnum(DataExportFormat)
  format!: DataExportFormat;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedFields?: string[];
}

export class ListJobsQueryDto {
  @ApiPropertyOptional({ enum: DataJobStatus })
  @IsOptional()
  @IsEnum(DataJobStatus)
  status?: DataJobStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  page?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  limit?: string;
}
