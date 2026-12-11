import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { CompensationService } from './compensation.service';

@ApiTags('Compensation assessments (read-only)')
@ApiBearerAuth('JWT-auth')
@Controller('compensation')
export class CompensationController {
  constructor(private readonly service: CompensationService) {}

  @Get()
  @ApiOperation({ summary: 'List assessments within the caller jurisdiction' })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findAll(q, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Assessment detail' })
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findOne(id, actor);
  }
}
