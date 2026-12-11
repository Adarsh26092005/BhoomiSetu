import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, pageArgs, paginated } from '../common/records/record-query.dto';

/** A user only ever sees and changes their own notifications. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const where: Prisma.NotificationWhereInput = { recipientId: actor.id };
    if (q.unread === 'true') where.isRead = false;
    const [total, items, unreadCount] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.notification.count({ where: { recipientId: actor.id, isRead: false } }),
    ]);
    return { ...paginated(items, total, page, limit), unreadCount };
  }

  async unreadCount(actor: AuthenticatedUser) {
    return { unreadCount: await this.prisma.notification.count({ where: { recipientId: actor.id, isRead: false } }) };
  }

  async markRead(id: string, actor: AuthenticatedUser) {
    const res = await this.prisma.notification.updateMany({
      where: { id, recipientId: actor.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    if (res.count === 0) {
      const exists = await this.prisma.notification.count({ where: { id, recipientId: actor.id } });
      if (!exists) throw new NotFoundException('Notification not found');
    }
    return this.unreadCount(actor);
  }

  async markAllRead(actor: AuthenticatedUser) {
    await this.prisma.notification.updateMany({
      where: { recipientId: actor.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return this.unreadCount(actor);
  }
}
