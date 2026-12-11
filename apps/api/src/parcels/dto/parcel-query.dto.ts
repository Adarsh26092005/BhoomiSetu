import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { LandType, ParcelStatus } from '@prisma/client';

export class ParcelQueryDto {
  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsNumberString()
  page?: string;

  @ApiPropertyOptional({ example: '20' })
  @IsOptional()
  @IsNumberString()
  limit?: string;

  // Project ids are not all UUIDs (seeded demo projects use slugs such as "prj-ka-demo-002"),
  // so @IsUUID rejected valid ids with 400. Still an exact-match filter inside the caller's scope.
  @ApiPropertyOptional({ description: 'Filter by Project ID' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'projectId has an invalid format' })
  projectId?: string;

  @ApiPropertyOptional({ enum: ParcelStatus })
  @IsOptional()
  @IsEnum(ParcelStatus)
  status?: ParcelStatus;

  @ApiPropertyOptional({ enum: LandType })
  @IsOptional()
  @IsEnum(LandType)
  landType?: LandType;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ example: 'Nagpur' })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: 'Hingna' })
  @IsOptional()
  @IsString()
  village?: string;

  @ApiPropertyOptional({ example: '142/A' })
  @IsOptional()
  @IsString()
  surveyNumber?: string;

  @ApiPropertyOptional({ description: 'Search keyword across survey number, khasra, village' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: 'createdAt' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ example: 'desc', enum: ['asc', 'desc'] })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';
}
