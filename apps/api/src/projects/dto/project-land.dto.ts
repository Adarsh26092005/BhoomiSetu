import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { LandType, ProjectStatus } from '@prisma/client';
import { RegisterOwnerDto } from '../../citizen/dto/land-register.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

/** A parcel affected by the project, surveyed and drawn on the cadastre. */
export class CreateProjectParcelDto {
  @ApiProperty({ example: '45/2' }) @Transform(trim) @IsString() @MinLength(1) @MaxLength(40)
  @Matches(/^[A-Za-z0-9/\-. ]+$/, { message: 'Survey number may contain letters, digits, / - . and spaces' })
  surveyNumber!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(40) khasraNumber?: string;
  @ApiProperty({ description: 'One of the project districts' }) @Transform(trim) @IsString() @MinLength(2) district!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) tehsil?: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) village!: string;
  @ApiProperty({ enum: LandType }) @IsEnum(LandType) landType!: LandType;
  @ApiProperty() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(100000) areaHectares!: number;
  @ApiProperty({ description: 'Surveyed boundary: GeoJSON Polygon or MultiPolygon (WGS84)' }) @IsObject() spatialGeometry!: Record<string, unknown>;
  @ApiPropertyOptional({ type: [RegisterOwnerDto], description: 'Owners as per the land record (shares must total 100%); verified later by the Revenue Officer' })
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => RegisterOwnerDto)
  owners?: RegisterOwnerDto[];
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(500) remarks?: string;
}

export class LinkRegisterParcelDto {
  @ApiProperty({ description: 'A land-register parcel in one of the project districts' }) @IsUUID() parcelId!: string;
}

export class RegisterCandidatesQueryDto {
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) search?: string;
}

export class ReadinessQueryDto {
  @ApiProperty({ enum: ProjectStatus }) @IsEnum(ProjectStatus) target!: ProjectStatus;
}
