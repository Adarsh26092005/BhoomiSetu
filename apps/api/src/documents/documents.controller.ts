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
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { MAX_CITIZEN_DOCUMENT_BYTES, UploadedFileLike } from '../storage/file-validation';
import { DocumentsService } from './documents.service';
import { AddDocumentVersionDto, DecideDocumentDto, UploadDocumentDto } from './dto/document-write.dto';

const uploadLimits = { limits: { fileSize: MAX_CITIZEN_DOCUMENT_BYTES, files: 1, fields: 20 } };

@ApiTags('Documents')
@ApiBearerAuth('JWT-auth')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @ApiOperation({ summary: 'List documents within the caller jurisdiction (no storage paths)' })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.findAll(q, actor);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a project document (PDF, JPEG or PNG, max 5 MB) in the `file` part' })
  @UseInterceptors(FileInterceptor('file', uploadLimits))
  upload(@Body() dto: UploadDocumentDto, @UploadedFile() file: UploadedFileLike | undefined, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.upload(dto, file, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Document detail with version history and activity' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.findOne(id, actor);
  }

  @Post(':id/versions')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a corrected version of a pending or rejected document' })
  @UseInterceptors(FileInterceptor('file', uploadLimits))
  addVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddDocumentVersionDto,
    @UploadedFile() file: UploadedFileLike | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.documents.addVersion(id, file, dto.remarks, actor);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify or reject the current version (verifying officers; never the uploader)' })
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideDocumentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.documents.decide(id, dto, actor);
  }

  @Get(':id/content')
  @ApiOperation({ summary: 'Download the current version (jurisdiction checked; storage paths never exposed)' })
  async content(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser, @Res({ passthrough: true }) res: Response) {
    const doc = await this.documents.download(id, actor);
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${doc.fileName.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(doc.content);
  }
}
