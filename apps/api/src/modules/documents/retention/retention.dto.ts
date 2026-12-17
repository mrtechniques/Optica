import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DocumentRetentionAnchorType,
  DocumentRetentionDomain,
} from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  type ValidationArguments,
} from 'class-validator';
import { isDomainAnchorCompatible } from './retention-calculation.util';

@ValidatorConstraint({ name: 'DomainAnchorCompatibility', async: false })
export class DomainAnchorCompatibilityConstraint implements ValidatorConstraintInterface {
  validate(anchorType: DocumentRetentionAnchorType, args: ValidationArguments) {
    const obj = args.object as { domain?: DocumentRetentionDomain };
    if (!obj.domain || !anchorType) return true;
    return isDomainAnchorCompatible(obj.domain, anchorType);
  }

  defaultMessage(args: ValidationArguments) {
    const obj = args.object as {
      domain?: DocumentRetentionDomain;
      anchorType?: DocumentRetentionAnchorType;
    };
    return `Anchor type ${obj.anchorType ?? 'unknown'} is incompatible with retention domain ${obj.domain ?? 'unknown'}`;
  }
}

export class CreatePlatformRetentionFloorDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  policyCode!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: DocumentRetentionDomain })
  @IsEnum(DocumentRetentionDomain)
  domain!: DocumentRetentionDomain;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  categoryCode?: string;

  @ApiProperty({ enum: DocumentRetentionAnchorType })
  @IsEnum(DocumentRetentionAnchorType)
  @Validate(DomainAnchorCompatibilityConstraint)
  anchorType!: DocumentRetentionAnchorType;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(36500)
  minimumRetentionDays!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  retentionDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresLegalReview?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class UpdatePlatformRetentionFloorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: DocumentRetentionAnchorType })
  @IsOptional()
  @IsEnum(DocumentRetentionAnchorType)
  anchorType?: DocumentRetentionAnchorType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  minimumRetentionDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  retentionDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresLegalReview?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CreateOrgRetentionPolicyDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  policyCode!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: DocumentRetentionDomain })
  @IsEnum(DocumentRetentionDomain)
  domain!: DocumentRetentionDomain;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  categoryCode?: string;

  @ApiProperty({ enum: DocumentRetentionAnchorType })
  @IsEnum(DocumentRetentionAnchorType)
  @Validate(DomainAnchorCompatibilityConstraint)
  anchorType!: DocumentRetentionAnchorType;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(36500)
  retentionDays!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  autoArchiveAfterDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowAutoDelete?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresLegalReview?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class UpdateOrgRetentionPolicyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: DocumentRetentionAnchorType })
  @IsOptional()
  @IsEnum(DocumentRetentionAnchorType)
  anchorType?: DocumentRetentionAnchorType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  retentionDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  autoArchiveAfterDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowAutoDelete?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresLegalReview?: boolean;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class DeactivateRetentionPolicyDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class RecomputeDocumentRetentionDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  approvedAnchorDate?: string;
}
