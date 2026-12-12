import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DocumentCategory } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Multipart fields sent with the `file` part. */
export class UploadDocumentDto {
  @ApiProperty() @IsUUID() projectId!: string;

  @ApiProperty({ enum: DocumentCategory }) @IsEnum(DocumentCategory) category!: DocumentCategory;

  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) title!: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() parcelId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) remarks?: string;

  @ApiPropertyOptional({ description: 'Government-internal record, hidden from the agency (officers only)' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  internalOnly?: boolean;
}

export class AddDocumentVersionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) remarks?: string;
}

export class DecideDocumentDto {
  @ApiProperty({ enum: ['VERIFIED', 'REJECTED'] }) @IsIn(['VERIFIED', 'REJECTED']) decision!: 'VERIFIED' | 'REJECTED';

  @ApiPropertyOptional({ description: 'Required when rejecting' }) @IsOptional() @IsString() @MaxLength(1000) remarks?: string;
}
