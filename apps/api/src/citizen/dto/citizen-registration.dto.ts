import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};

/** Government-issued identity documents accepted for citizen verification. */
export enum CitizenIdProofType {
  AADHAAR = 'AADHAAR',
  VOTER_ID = 'VOTER_ID',
  PAN = 'PAN',
  PASSPORT = 'PASSPORT',
  DRIVING_LICENCE = 'DRIVING_LICENCE',
}

/**
 * Citizen self-registration (multipart form: these fields plus one `idProof` file).
 * The full identity-document number is accepted only to produce a masked copy; it is never stored.
 */
export class CitizenRegisterDto {
  @ApiProperty({ example: 'Asha Patil' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'asha.patil@example.in' })
  @Transform(trim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '9876543210', description: '10-digit Indian mobile number' })
  @Transform(trim)
  @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' })
  phone!: string;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @MinLength(10, { message: 'Password must be at least 10 characters' })
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, {
    message: 'Password must include upper and lower case letters, a number and a symbol',
  })
  password!: string;

  @ApiPropertyOptional({ example: 'Ramesh Patil' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fatherOrSpouseName?: string;

  @ApiPropertyOptional({ example: '1985-04-12' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsDateString({ strict: true }, { message: 'Date of birth must be a valid date (YYYY-MM-DD)' })
  dateOfBirth?: string;

  @ApiProperty({ enum: CitizenIdProofType })
  @IsEnum(CitizenIdProofType, { message: 'Choose a supported identity document' })
  idProofType!: CitizenIdProofType;

  @ApiProperty({ description: 'Identity-document number; only a masked form is stored' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9]{6,20}$/, { message: 'Enter the identity-document number (6–20 letters or digits)' })
  idProofNumber!: string;

  @ApiPropertyOptional({ example: '1234', description: 'Last four digits of Aadhaar only' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'Enter only the last 4 digits of Aadhaar' })
  aadhaarLast4?: string;

  @ApiProperty({ example: 'Maharashtra' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: 'Pune' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  district!: string;

  @ApiPropertyOptional({ example: 'Haveli' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  tehsil?: string;

  @ApiPropertyOptional({ example: 'Wagholi' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  village?: string;

  @ApiProperty({ example: 'House 12, Lane 3, Wagholi' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(250)
  addressLine!: string;

  @ApiProperty({ example: '412207' })
  @Transform(trim)
  @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid 6-digit PIN code' })
  pincode!: string;

  @ApiProperty({ description: 'Must be "true": the applicant declares the details are their own and correct' })
  @IsIn(['true'], { message: 'You must confirm the declaration to register' })
  declaration!: string;
}

export enum CitizenVerificationDecision {
  VERIFY = 'VERIFY',
  REJECT = 'REJECT',
}

export class CitizenVerificationDecisionDto {
  @ApiProperty({ enum: CitizenVerificationDecision })
  @IsEnum(CitizenVerificationDecision)
  decision!: CitizenVerificationDecision;

  @ApiProperty({ description: 'Reasoned remarks recorded with the decision' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Remarks must explain the decision (at least 10 characters)' })
  @MaxLength(1000)
  remarks!: string;
}

export class AssignCitizenVerificationDto {
  @ApiProperty({ description: 'Revenue Officer whose office covers the citizen’s residence' })
  @IsString()
  @IsNotEmpty()
  officerId!: string;
}

export class CitizenRegistrationQueryDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'SUSPENDED'])
  status?: string;

  @ApiPropertyOptional({ description: '"me" = assigned to me, "unassigned" = waiting for routing' })
  @IsOptional()
  @IsIn(['me', 'unassigned', 'all'])
  assigned?: 'me' | 'unassigned' | 'all';

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,4}$/)
  page?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,3}$/)
  limit?: string;
}
