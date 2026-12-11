import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ReturnForCorrectionDto {
  @ApiProperty({
    description: 'What the implementing agency must correct before submitting again. Shown to the agency.',
    example: 'The district list does not match the alignment map; attach the revised proposal document.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  remarks!: string;
}
