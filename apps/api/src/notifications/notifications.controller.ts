import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CitizenRoute } from '../auth/decorators/citizen-route.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto } from '../common/records/record-query.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
// Every route is limited to the caller's own notifications, so citizens may use it too.
@CitizenRoute()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: "The caller's own notifications (unread=true to filter)" })
  findAll(@Query() q: RecordQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.findAll(q, actor);
  }

  @Get('unread-count')
  unreadCount(@CurrentUser() actor: AuthenticatedUser) {
    return this.service.unreadCount(actor);
  }

  @Post('read-all')
  @HttpCode(200)
  markAllRead(@CurrentUser() actor: AuthenticatedUser) {
    return this.service.markAllRead(actor);
  }

  @Post(':id/read')
  @HttpCode(200)
  markRead(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.markRead(id, actor);
  }
}
