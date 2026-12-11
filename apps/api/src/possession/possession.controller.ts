import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { PossessionService } from './possession.service';

@ApiTags('Possession records (read-only)')
@ApiBearerAuth('JWT-auth')
@Controller('possession')
export class PossessionController {
  constructor(private readonly service: PossessionService) {}

  @Get()
  @ApiOperation({ summary: 'List possession records within the caller jurisdiction' })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findAll(q, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Possession record detail' })
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findOne(id, actor);
  }
}
