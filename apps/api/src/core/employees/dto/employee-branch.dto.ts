import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class AssignEmployeeBranchesDto {
  @ApiProperty({
    type: [String],
    description: 'Branch UUIDs to assign to the employee',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  branchIds!: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isManager?: boolean;

  @ApiPropertyOptional({
    description: 'Optional default branch UUID among assigned branches',
  })
  @IsOptional()
  @IsUUID()
  defaultBranchId?: string;
}
