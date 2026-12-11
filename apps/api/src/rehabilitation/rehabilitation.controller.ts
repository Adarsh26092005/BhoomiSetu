import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { RehabilitationService } from './rehabilitation.service';

@ApiTags('Rehabilitation & Resettlement (read-only)')
@ApiBearerAuth('JWT-auth')
@Controller('rehabilitation')
export class RehabilitationController {
  constructor(private readonly service: RehabilitationService) {}

  @Get()
  @ApiOperation({ summary: 'List R&R cases within the caller jurisdiction' })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findAll(q, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'R&R case detail' })
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findOne(id, actor);
  }
}
