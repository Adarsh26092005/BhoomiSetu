import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { CitizenRoute } from '../auth/decorators/citizen-route.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { MAX_CITIZEN_DOCUMENT_BYTES, UploadedFileLike } from '../storage/file-validation';
import { CitizenRegistrationService } from './citizen-registration.service';
import {
  AssignCitizenVerificationDto,
  CitizenRegisterDto,
  CitizenRegistrationQueryDto,
  CitizenVerificationDecisionDto,
} from './dto/citizen-registration.dto';

const uploadLimits = { limits: { fileSize: MAX_CITIZEN_DOCUMENT_BYTES, files: 1, fields: 40 } };

/** Sends a private document inline-safe: never cached, never MIME-sniffed. */
function sendDocument(res: Response, doc: { fileName: string; mimeType: string; content: Buffer }) {
  res.set({
    'Content-Type': doc.mimeType,
    'Content-Disposition': `attachment; filename="${doc.fileName.replace(/"/g, '')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return new StreamableFile(doc.content);
}

/** Citizen self-service: registration (public) and the citizen's own profile. */
@ApiTags('Citizen')
@Controller('citizen')
export class CitizenController {
  constructor(private readonly registration: CitizenRegistrationService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Citizen / landowner self-registration',
    description:
      'Creates an inactive citizen account and a PENDING profile with an identity-proof upload. ' +
      'The registration is routed to the Revenue Officer of the residence district (else the state office, ' +
      'else the unassigned queue). The account can sign in only after verification.',
  })
  @UseInterceptors(FileInterceptor('idProof', uploadLimits))
  async register(
    @Body() dto: CitizenRegisterDto,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Req() req: Request,
  ) {
    return this.registration.register(dto, file, {
      ipAddress: req.ip || (req.headers['x-forwarded-for'] as string),
      userAgent: req.headers['user-agent'] as string,
    });
  }

  @CitizenRoute()
  @Roles(UserRole.CITIZEN)
  @Get('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in citizen’s own profile and verification status' })
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.registration.getOwnProfile(user);
  }

  @CitizenRoute()
  @Roles(UserRole.CITIZEN)
  @Get('profile/documents/:documentId/content')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Download one of the citizen’s own identity documents' })
  async getOwnDocument(
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendDocument(res, await this.registration.getIdentityDocumentForCitizen(documentId, user));
  }
}

/** Officer side of citizen services: the registration verification queue. */
@ApiTags('Citizen Services (Officers)')
@ApiBearerAuth()
@Controller('citizen-services/registrations')
@Roles(
  UserRole.SUPER_ADMIN,
  UserRole.CENTRAL_OFFICER,
  UserRole.STATE_OFFICER,
  UserRole.DISTRICT_OFFICER,
  UserRole.REVENUE_OFFICER,
)
export class CitizenRegistrationsController {
  constructor(private readonly registration: CitizenRegistrationService) {}

  @Get()
  @ApiOperation({ summary: 'Citizen registrations within the officer’s jurisdiction' })
  async list(@Query() query: CitizenRegistrationQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.registration.listForOfficer(query, user);
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.registration.getForOfficer(id, user);
  }

  @Get(':id/eligible-officers')
  @ApiOperation({ summary: 'Revenue Officers whose office covers the registration (routing choices)' })
  async eligibleOfficers(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.registration.eligibleOfficers(id, user);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Route a registration to a Revenue Officer of its jurisdiction (routing only)' })
  async assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignCitizenVerificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.registration.assign(id, dto, user);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify or reject a registration (assigned Revenue Officer only)' })
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CitizenVerificationDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.registration.decide(id, dto, user);
  }

  @Get(':id/documents/:documentId/content')
  @ApiOperation({ summary: 'View an identity document of a registration in the officer’s jurisdiction' })
  async getDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendDocument(res, await this.registration.getIdentityDocumentForOfficer(id, documentId, user));
  }
}
