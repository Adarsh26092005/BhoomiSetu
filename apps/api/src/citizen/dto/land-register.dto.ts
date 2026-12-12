import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EncumbranceType, LandType } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optTrim = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};

/** Government land records a register entry can be recorded from. */
export const RECORD_SOURCES = [
  'RECORD_OF_RIGHTS', // generic RoR
  'SATBARA_7_12', // Maharashtra 7/12 extract
  'RTC_PAHANI', // Karnataka RTC / Pahani
  'KHATAUNI', // UP / Uttarakhand
  'JAMABANDI', // Punjab / Haryana / HP / Rajasthan
  'PATTA_CHITTA', // Tamil Nadu
  'ADANGAL', // Andhra Pradesh / Telangana
  'KHATIYAN', // West Bengal / Bihar / Jharkhand / Odisha
  'SALE_DEED_MUTATION', // registered deed with mutation entry
  'OTHER_GOVERNMENT_RECORD',
] as const;

export class RegisterOwnerDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(120) fatherOrSpouseName?: string;
  @ApiPropertyOptional({ description: 'Last 4 Aadhaar digits as on the record, if any' })
  @Transform(optTrim) @IsOptional() @Matches(/^\d{4}$/) aadhaarLast4?: string;
  @ApiProperty({ description: 'Share of the parcel in percent' })
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) sharePercent!: number;
}

export class CreateRegisterParcelDto {
  @ApiProperty({ example: '112/3' }) @Transform(trim) @IsString() @MinLength(1) @MaxLength(40)
  @Matches(/^[A-Za-z0-9/\-. ]+$/, { message: 'Survey number may contain letters, digits, / - . and spaces' })
  surveyNumber!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(40) khasraNumber?: string;
  @ApiPropertyOptional({ description: '14-character ULPIN (Bhu-Aadhaar), where issued' })
  @Transform(({ value }) => (typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : undefined))
  @IsOptional() @Matches(/^[A-Z0-9]{14}$/, { message: 'ULPIN is 14 letters/digits' }) ulpin?: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) state!: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) district!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) tehsil?: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) village!: string;
  @ApiProperty({ enum: LandType }) @IsEnum(LandType) landType!: LandType;
  @ApiProperty() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(100000) areaHectares!: number;
  @ApiProperty({ enum: RECORD_SOURCES }) @IsIn(RECORD_SOURCES as unknown as string[]) recordSource!: string;
  @ApiProperty({ description: 'Reference of the government record (extract / entry number)' })
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) recordRefNumber!: string;
  @ApiPropertyOptional({ description: 'Surveyed boundary as a GeoJSON Polygon or MultiPolygon (WGS84)' })
  @IsOptional() @IsObject() spatialGeometry?: Record<string, unknown>;
  @ApiProperty({ type: [RegisterOwnerDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => RegisterOwnerDto)
  owners!: RegisterOwnerDto[];
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(500) remarks?: string;
}

export class CorrectRegisterParcelDto {
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(40) khasraNumber?: string;
  @ApiPropertyOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : undefined))
  @IsOptional() @Matches(/^[A-Z0-9]{14}$/) ulpin?: string;
  @ApiPropertyOptional({ enum: LandType }) @IsOptional() @IsEnum(LandType) landType?: LandType;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(100000) areaHectares?: number;
  @ApiPropertyOptional({ enum: RECORD_SOURCES }) @IsOptional() @IsIn(RECORD_SOURCES as unknown as string[]) recordSource?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MinLength(2) @MaxLength(80) recordRefNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() spatialGeometry?: Record<string, unknown>;
  @ApiProperty({ description: 'Why the record is being corrected, and on what authority' })
  @Transform(trim) @IsString() @MinLength(10) @MaxLength(1000) remarks!: string;
}

export class RecordEncumbranceDto {
  @ApiProperty({ enum: EncumbranceType }) @IsEnum(EncumbranceType) type!: EncumbranceType;
  @ApiPropertyOptional({ description: 'Bank, court or authority holding the charge' })
  @Transform(optTrim) @IsOptional() @IsString() @MaxLength(160) holder?: string;
  @ApiProperty({ description: 'Mortgage / order / notification reference' })
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) referenceNumber!: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(1000) description?: string;
}

export class ReleaseEncumbranceDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(10) @MaxLength(1000) remarks!: string;
}

export class RegisterQueryDto {
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) search?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) district?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,4}$/) page?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,3}$/) limit?: string;
}
