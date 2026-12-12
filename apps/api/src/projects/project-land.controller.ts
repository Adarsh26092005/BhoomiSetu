import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CreateProjectParcelDto, LinkRegisterParcelDto, ReadinessQueryDto, RegisterCandidatesQueryDto } from './dto/project-land.dto';
import { ProjectLandService } from './project-land.service';

@ApiTags('Projects: land and readiness')
@ApiBearerAuth('JWT-auth')
@Controller('projects/:id')
export class ProjectLandController {
  constructor(private readonly land: ProjectLandService) {}

  @Get('readiness')
  @ApiOperation({ summary: 'What must be done before the project can move to `target`' })
  readiness(@Param('id', ParseUUIDPipe) id: string, @Query() q: ReadinessQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.land.readinessFor(id, q.target, actor);
  }

  @Get('register-candidates')
  @ApiOperation({ summary: 'Land-register parcels in the project districts that can be added to it' })
  candidates(@Param('id', ParseUUIDPipe) id: string, @Query() q: RegisterCandidatesQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.land.registerCandidates(id, q.search, actor);
  }

  @Post('parcels')
  @ApiOperation({ summary: 'Record an affected parcel with its surveyed boundary (Survey / LAO / Revenue officer)' })
  create(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateProjectParcelDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.land.createParcel(id, dto, actor);
  }

  @Post('parcels/link')
  @ApiOperation({ summary: 'Add a land-register parcel (with its recorded owners) to the project' })
  link(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkRegisterParcelDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.land.linkRegisterParcel(id, dto.parcelId, actor);
  }
}
