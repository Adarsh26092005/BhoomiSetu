import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { PublicOverview, PublicStatsService } from './public-stats.service';

@ApiTags('Public Portal')
@Public()
@Controller('public')
export class PublicStatsController {
  constructor(private readonly publicStats: PublicStatsService) {}

  @Get('overview')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({
    summary: 'Public state-wise portfolio overview',
    description:
      'Aggregate counts only (projects, stages, parcels, area, disbursed compensation) per state. ' +
      'Excludes draft and rejected projects and contains no personal or parcel-level information. ' +
      'includesDemoData is true when any counted project is seeded demo data.',
  })
  @ApiResponse({ status: 200, description: 'Overview returned.' })
  overview(): Promise<PublicOverview> {
    return this.publicStats.getOverview();
  }
}
