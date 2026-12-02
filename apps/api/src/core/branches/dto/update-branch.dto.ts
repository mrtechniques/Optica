import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BRANCH_TYPES, GSTIN_REGEX } from '@optica/validators';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateBranchDto {
  @ApiPropertyOptional({ example: 'BLR-02' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional({ example: 'Indiranagar Clinic & Studio' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ enum: BRANCH_TYPES })
  @IsOptional()
  @IsIn(BRANCH_TYPES)
  branchType?: (typeof BRANCH_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  contactPerson?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine1?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string | null;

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
  postalCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5)',
  })
  gstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  openingDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isHeadquarters?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  setAsDefault?: boolean;
}

export class UpdateBranchStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isActive!: boolean;
}

export class AssignBranchManagerDto {
  @ApiProperty({ description: 'Organization member user UUID' })
  @IsUUID()
  userId!: string;
}
