import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { DocumentsService } from './documents.service';

@ApiTags('Documents (read-only)')
@ApiBearerAuth('JWT-auth')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @ApiOperation({ summary: 'List documents within the caller jurisdiction (no storage paths)' })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.findAll(q, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Document detail with version history and activity' })
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.findOne(id, actor);
  }
}
