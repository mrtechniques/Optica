import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LegalHoldCaseStatus, LegalHoldScopeType } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PlaceLegalHoldDto {
  @ApiProperty({ enum: LegalHoldScopeType })
  @IsEnum(LegalHoldScopeType)
  scopeType!: LegalHoldScopeType;

  @ApiPropertyOptional({
    description:
      'Target entity UUID (for ORGANIZATION scope, defaults to current organizationId)',
  })
  @IsOptional()
  @IsUUID()
  targetId?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;
}

export class ExtendLegalHoldDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;
}

export class ReleaseLegalHoldDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListLegalHoldsQueryDto {
  @ApiPropertyOptional({ enum: LegalHoldCaseStatus })
  @IsOptional()
  @IsEnum(LegalHoldCaseStatus)
  status?: LegalHoldCaseStatus;

  @ApiPropertyOptional({ enum: LegalHoldScopeType })
  @IsOptional()
  @IsEnum(LegalHoldScopeType)
  scopeType?: LegalHoldScopeType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  targetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  page?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  limit?: string;
}
