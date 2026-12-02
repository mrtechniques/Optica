import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ListUsersQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED', 'INVITED', 'REMOVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED', 'INVITED', 'REMOVED'])
  status?: 'ACTIVE' | 'SUSPENDED' | 'INVITED' | 'REMOVED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  roleId?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultBranchId?: string | null;
}

export class RoleAssignmentItemDto {
  @ApiProperty()
  @IsUUID()
  roleId!: string;

  @ApiPropertyOptional({
    description:
      'Required when assigning a BRANCH-scoped role; omit or null for ORGANIZATION-wide roles',
  })
  @IsOptional()
  @IsUUID()
  branchId?: string | null;
}

export class AssignUserRolesDto {
  @ApiProperty({ type: [RoleAssignmentItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RoleAssignmentItemDto)
  assignments!: RoleAssignmentItemDto[];
}

export class SuspendUserDto {
  @ApiProperty({ example: 'Extended leave / policy review' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
