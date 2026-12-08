import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class EyeRxInputDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-30)
  @Max(30)
  sphere!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-15)
  @Max(15)
  cylinder!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  axis?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(6)
  addPower?: number;
}

export class PrescriptionCalculateDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => EyeRxInputDto)
  od?: EyeRxInputDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => EyeRxInputDto)
  os?: EyeRxInputDto;
}

export class VertexDistanceDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-30)
  @Max(30)
  sphere!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-15)
  @Max(15)
  cylinder?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  axis?: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(30)
  originalVertexMm!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(30)
  targetVertexMm!: number;
}

export class PrismCalculationDto {
  @IsEnum(['OD', 'OS'])
  eye!: 'OD' | 'OS';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-30)
  @Max(30)
  lensPower!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-50)
  @Max(50)
  horizontalDecentrationMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-50)
  @Max(50)
  verticalDecentrationMm?: number;
}

export class PdAndFrameDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(80)
  aMm!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(10)
  @Max(35)
  dblMm!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(45)
  monoPdRightMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(45)
  monoPdLeftMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(40)
  @Max(85)
  binocularPdMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(5)
  @Max(45)
  fittingHeightRightMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(5)
  @Max(45)
  fittingHeightLeftMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(85)
  edMm?: number;
}

export class LensCompatibilityCheckDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-30)
  @Max(30)
  sphere!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-15)
  @Max(15)
  cylinder!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(6)
  addPower?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(85)
  frameA?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(10)
  @Max(35)
  frameDbl?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(20)
  @Max(45)
  monoPdMm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lensCategory?: string;

  @IsOptional()
  @IsBoolean()
  requiresPhotochromic?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresPolarized?: boolean;
}

export class SaveOpticalCalculationDto {
  @IsString()
  @MaxLength(80)
  calculationType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  formulaKey?: string;

  @IsObject()
  inputSnapshot!: Record<string, unknown>;

  @IsObject()
  outputSnapshot!: Record<string, unknown>;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  prescriptionId?: string;

  @IsOptional()
  @IsUUID()
  spectacleOrderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
