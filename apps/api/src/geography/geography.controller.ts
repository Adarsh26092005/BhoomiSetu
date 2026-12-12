import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AdminUnitLevel, LandRecordIntegrationStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { GeographyService } from './geography.service';
import { LgdReconciliationService } from './lgd-reconciliation.service';

const optTrim = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};
const nullableTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value);

export class AdminUnitQueryDto {
  @ApiPropertyOptional({ enum: AdminUnitLevel }) @Transform(optTrim) @IsOptional() @IsIn(Object.values(AdminUnitLevel)) level?: string;
  @ApiPropertyOptional({ description: 'Parent unit id, e.g. SUBDISTRICT:5562' }) @Transform(optTrim) @IsOptional() @Matches(/^[A-Z_]+:\d{1,9}$/) parent?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @Matches(/^\d{1,9}$/) state?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @Matches(/^\d{1,9}$/) district?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @Matches(/^\d{1,9}$/) subdistrict?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @Matches(/^\d{1,3}$/) limit?: string;
  @ApiPropertyOptional() @Transform(optTrim) @IsOptional() @IsIn(['true', 'false']) includeRetired?: string;
}

export class UpdateLandRecordIntegrationDto {
  @ApiPropertyOptional({ enum: LandRecordIntegrationStatus }) @IsOptional() @IsIn(Object.values(LandRecordIntegrationStatus)) status?: string;
  @ApiPropertyOptional() @Transform(nullableTrim) @IsOptional() @IsString() @MaxLength(200) recordSystem?: string | null;
  @ApiPropertyOptional() @Transform(nullableTrim) @IsOptional() @IsString() @MaxLength(500) portalUrl?: string | null;
  @ApiPropertyOptional({ description: 'MoU, government order or API agreement authorising access' })
  @Transform(nullableTrim)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  authorizationReference?: string | null;
  @ApiPropertyOptional() @Transform(nullableTrim) @IsOptional() @IsString() @MaxLength(2000) coverageNotes?: string | null;
}

/**
 * India's administrative geography as published in the Local Government Directory.
 * The lookups are public reference data (as on lgdirectory.gov.in); coverage and the land-record
 * integration register are for officers, and only a Super Admin may change the register.
 */
@ApiTags('Geography (LGD)')
@Controller('geography')
export class GeographyController {
  constructor(
    private readonly geography: GeographyService,
    private readonly reconciliation: LgdReconciliationService,
  ) {}

  @Public()
  @Get('states')
  @ApiOperation({ summary: 'States and Union Territories (LGD)' })
  states() {
    return this.geography.states();
  }

  @Public()
  @Get('summary')
  @ApiOperation({ summary: 'LGD units per level for every State/UT' })
  summary() {
    return this.geography.summary();
  }

  @Public()
  @Get('states/:stateCode/summary')
  @ApiOperation({ summary: 'One State/UT: districts, sub-districts, local bodies with counts' })
  stateSummary(@Param('stateCode', ParseIntPipe) stateCode: number) {
    return this.geography.stateSummary(stateCode);
  }

  @Public()
  @Get('units')
  @ApiOperation({ summary: 'LGD units of one level, by parent or LGD codes, with name search' })
  list(@Query() query: AdminUnitQueryDto) {
    return this.geography.list(query);
  }

  @Public()
  @Get('units/:id')
  @ApiOperation({ summary: 'One LGD unit with its ancestry and child counts' })
  get(@Param('id') id: string) {
    return this.geography.get(id);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CENTRAL_OFFICER, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER)
  @Get('coverage')
  @ApiOperation({ summary: 'Loaded geography, sync runs, sources and land-record availability' })
  coverage() {
    return this.geography.coverage();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('land-record-integrations/:stateCode')
  @ApiOperation({ summary: 'Record the status of a State/UT land-record integration' })
  updateIntegration(
    @Param('stateCode', ParseIntPipe) stateCode: number,
    @Body() dto: UpdateLandRecordIntegrationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.geography.updateIntegration(stateCode, dto, user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CENTRAL_OFFICER, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER)
  @Get('states/:stateCode/reconciliation')
  @ApiOperation({ summary: 'Check every level of one State/UT against the LGD snapshot' })
  reconcile(@Param('stateCode', ParseIntPipe) stateCode: number) {
    return this.reconciliation.reconcile(stateCode);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CENTRAL_OFFICER, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER)
  @Get('sync-status')
  @ApiOperation({ summary: 'Progress of the latest State/UT sync started from NLAMS' })
  syncStatus() {
    return this.reconciliation.syncStatus();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('states/:stateCode/sync')
  @HttpCode(202)
  @ApiOperation({ summary: 'Sync one State/UT from the verified LGD snapshot on the server' })
  sync(@Param('stateCode', ParseIntPipe) stateCode: number, @CurrentUser() user: AuthenticatedUser) {
    return this.reconciliation.startSync(stateCode, user);
  }
}
