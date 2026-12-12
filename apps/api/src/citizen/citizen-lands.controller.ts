import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CitizenRoute } from '../auth/decorators/citizen-route.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { MAX_CITIZEN_DOCUMENT_BYTES, UploadedFileLike } from '../storage/file-validation';
import { AssignCitizenVerificationDto } from './dto/citizen-registration.dto';
import {
  CorrectRegisterParcelDto,
  CreateRegisterParcelDto,
  RecordEncumbranceDto,
  RegisterQueryDto,
  ReleaseEncumbranceDto,
} from './dto/land-register.dto';
import { ClaimDecisionDto, ClaimQueryDto, FileOwnershipClaimDto } from './dto/ownership-claim.dto';
import { LandRegisterService } from './land-register.service';
import { MyLandsService } from './my-lands.service';
import { OwnershipClaimsService } from './ownership-claims.service';
import { OwnershipLedgerService } from './ownership-ledger.service';

const uploadLimits = { limits: { fileSize: MAX_CITIZEN_DOCUMENT_BYTES, files: 1, fields: 20 } };

function sendDocument(res: Response, doc: { fileName: string; mimeType: string; content: Buffer }) {
  res.set({
    'Content-Type': doc.mimeType,
    'Content-Disposition': `attachment; filename="${doc.fileName.replace(/"/g, '')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return new StreamableFile(doc.content);
}

const OFFICER_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.CENTRAL_OFFICER,
  UserRole.STATE_OFFICER,
  UserRole.DISTRICT_OFFICER,
  UserRole.REVENUE_OFFICER,
];

/** Citizen side: My Lands, ownership claims and the citizen's own documents. */
@ApiTags('Citizen')
@ApiBearerAuth()
@CitizenRoute()
@Roles(UserRole.CITIZEN)
@Controller('citizen')
export class CitizenLandsController {
  constructor(
    private readonly lands: MyLandsService,
    private readonly claims: OwnershipClaimsService,
  ) {}

  @Get('lands')
  @ApiOperation({ summary: 'Land recorded in the official register against the citizen' })
  async listLands(@CurrentUser() user: AuthenticatedUser) {
    return this.lands.list(user);
  }

  @Get('lands/:parcelId')
  async getLand(@Param('parcelId', ParseUUIDPipe) parcelId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.lands.get(parcelId, user);
  }

  @Get('ownership-claims')
  async listClaims(@CurrentUser() user: AuthenticatedUser) {
    return this.claims.listOwn(user);
  }

  @Post('ownership-claims')
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Claim to be a recorded owner of a parcel',
    description: 'Needs an evidence file (`evidence`). The Revenue Officer of the parcel’s jurisdiction verifies the claim.',
  })
  @UseInterceptors(FileInterceptor('evidence', uploadLimits))
  async fileClaim(
    @Body() dto: FileOwnershipClaimDto,
    @UploadedFile() file: UploadedFileLike | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.claims.file(dto, file, user);
  }

  @Post('ownership-claims/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  async withdrawClaim(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.claims.withdraw(id, user);
  }

  @Get('documents/:documentId/content')
  @ApiOperation({ summary: 'Download a document the citizen uploaded' })
  async getDocument(
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendDocument(res, await this.lands.getOwnDocument(documentId, user));
  }
}

/** Officer side: the ownership-claim verification queue. */
@ApiTags('Citizen Services (Officers)')
@ApiBearerAuth()
@Roles(...OFFICER_ROLES)
@Controller('citizen-services/ownership-claims')
export class OwnershipClaimsController {
  constructor(private readonly claims: OwnershipClaimsService) {}

  @Get()
  async list(@Query() query: ClaimQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.claims.listForOfficer(query, user);
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.claims.getForOfficer(id, user);
  }

  @Get(':id/eligible-officers')
  async eligibleOfficers(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.claims.eligibleOfficers(id, user);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  async assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignCitizenVerificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.claims.assign(id, dto.officerId, user);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify (match to a recorded owner) or reject a claim; assigned Revenue Officer only' })
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimDecisionDto, @CurrentUser() user: AuthenticatedUser) {
    return this.claims.decide(id, dto, user);
  }

  @Get(':id/documents/:documentId/content')
  async getDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendDocument(res, await this.claims.getDocumentForOfficer(id, documentId, user));
  }
}

/** Officer side: the land register (parcels outside acquisition projects) and encumbrances. */
@ApiTags('Citizen Services (Officers)')
@ApiBearerAuth()
@Roles(...OFFICER_ROLES)
@Controller('citizen-services/land-register')
export class LandRegisterController {
  constructor(private readonly register: LandRegisterService) {}

  @Get()
  async list(@Query() query: RegisterQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.register.list(query, user);
  }

  @Post()
  @ApiOperation({ summary: 'Record a parcel from a government record (Revenue Officer of the jurisdiction)' })
  async create(@Body() dto: CreateRegisterParcelDto, @CurrentUser() user: AuthenticatedUser) {
    return this.register.create(dto, user);
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.register.getDetail(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Correct a register parcel (remarks required; history kept in the ledger)' })
  async correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectRegisterParcelDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.register.correct(id, dto, user);
  }

  @Post(':id/encumbrances')
  async recordEncumbrance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordEncumbranceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.register.recordEncumbrance(id, dto, user);
  }

  @Post('encumbrances/:encumbranceId/release')
  @HttpCode(HttpStatus.OK)
  async releaseEncumbrance(
    @Param('encumbranceId', ParseUUIDPipe) encumbranceId: string,
    @Body() dto: ReleaseEncumbranceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.register.releaseEncumbrance(encumbranceId, dto, user);
  }
}

/** Integrity check of the append-only ownership ledger. */
@ApiTags('Citizen Services (Officers)')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.CENTRAL_OFFICER, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER)
@Controller('citizen-services/ledger')
export class OwnershipLedgerController {
  constructor(private readonly ledger: OwnershipLedgerService) {}

  @Get('verify')
  @ApiOperation({ summary: 'Recompute the ownership ledger hash chain and report any break' })
  async verify() {
    return this.ledger.verify();
  }
}
