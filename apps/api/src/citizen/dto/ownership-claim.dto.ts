import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const optTrim = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * A citizen's claim to be an owner recorded on a parcel (multipart: these fields plus one
 * `evidence` file — a Record of Rights extract or equivalent). The parcel is identified by its ULPIN,
 * or by state, district, village and survey number (tehsil optional).
 */
export class FileOwnershipClaimDto {
  @ApiPropertyOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : undefined))
  @IsOptional()
  @Matches(/^[A-Z0-9]{14}$/, { message: 'ULPIN is 14 letters/digits' })
  ulpin?: string;

  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(60) state?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(60) district?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) tehsil?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) village?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(40) surveyNumber?: string;

  @ApiPropertyOptional({ description: 'How the claimant holds the land (e.g. inherited from father)' })
  @Transform(optTrim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  claimantNote?: string;
}

export enum ClaimDecision {
  VERIFY = 'VERIFY',
  REJECT = 'REJECT',
}

export class ClaimDecisionDto {
  @ApiProperty({ enum: ClaimDecision }) @IsEnum(ClaimDecision) decision!: ClaimDecision;

  @ApiPropertyOptional({ description: 'For VERIFY: the recorded owner the claimant was matched to' })
  @IsOptional()
  @IsUUID()
  landownerId?: string;

  @ApiProperty() @Transform(trim) @IsString() @MinLength(10) @MaxLength(1000) remarks!: string;
}

export class ClaimQueryDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'WITHDRAWN'] })
  @IsOptional()
  @IsIn(['PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'WITHDRAWN'])
  status?: string;

  @ApiPropertyOptional() @IsOptional() @IsIn(['me', 'unassigned', 'all']) assigned?: 'me' | 'unassigned' | 'all';
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,4}$/) page?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,3}$/) limit?: string;
}
