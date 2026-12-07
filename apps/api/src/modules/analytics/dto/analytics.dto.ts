import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';
import {
  ANALYTICS_DATE_PRESETS,
  REPORT_CATEGORIES,
  REPORT_EXPORT_FORMATS,
  SCHEDULED_REPORT_FREQUENCIES,
  type AnalyticsDatePreset,
  type ReportCategory,
  type ReportExportFormat,
  type ScheduledReportFrequency,
} from '@optica/validators';

export class AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ANALYTICS_DATE_PRESETS })
  @IsOptional()
  @IsIn(ANALYTICS_DATE_PRESETS)
  preset?: AnalyticsDatePreset;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class CreateSavedReportDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: REPORT_CATEGORIES })
  @IsIn(REPORT_CATEGORIES)
  category!: ReportCategory;

  @ApiProperty()
  @IsObject()
  configuration!: {
    columns?: string[];
    preset?: AnalyticsDatePreset;
    fromDate?: string;
    toDate?: string;
    branchId?: string;
    groupBy?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  };

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isShared?: boolean;
}

export class CreateExportJobDto {
  @ApiProperty({ enum: REPORT_CATEGORIES })
  @IsIn(REPORT_CATEGORIES)
  category!: ReportCategory;

  @ApiProperty({ enum: REPORT_EXPORT_FORMATS })
  @IsIn(REPORT_EXPORT_FORMATS)
  format!: ReportExportFormat;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}

export class CreateScheduledReportDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  savedReportId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ enum: REPORT_CATEGORIES })
  @IsIn(REPORT_CATEGORIES)
  category!: ReportCategory;

  @ApiPropertyOptional({ enum: REPORT_EXPORT_FORMATS, default: 'CSV' })
  @IsOptional()
  @IsIn(REPORT_EXPORT_FORMATS)
  format?: ReportExportFormat;

  @ApiProperty({ enum: SCHEDULED_REPORT_FREQUENCIES })
  @IsIn(SCHEDULED_REPORT_FREQUENCIES)
  frequency!: ScheduledReportFrequency;

  @ApiPropertyOptional({ default: 'EMAIL' })
  @IsOptional()
  @IsIn(['EMAIL', 'IN_APP'])
  deliveryChannel?: 'EMAIL' | 'IN_APP';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recipientEmails?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}

export class UpdateScheduledReportDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPaused?: boolean;

  @ApiPropertyOptional({ enum: SCHEDULED_REPORT_FREQUENCIES })
  @IsOptional()
  @IsIn(SCHEDULED_REPORT_FREQUENCIES)
  frequency?: ScheduledReportFrequency;
}
