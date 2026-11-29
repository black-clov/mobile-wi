import { Body, Controller, Get, Global, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { paginationSchema } from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity } from '../../common/audit';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { ApiZodBody, ApiZodQuery, ApiZodResponse, zod } from '../../common/zod';
import { NotificationsService } from './notifications.service';

const markReadSchema = z.object({ ids: z.array(z.uuid()).max(100).optional() });

export const notificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
const listSchema = z.object({
  data: z.array(notificationSchema),
  nextCursor: z.string().nullable(),
  unreadCount: z.number(),
});

@ApiTags('notifications')
@ApiBearerAuth()
@AuditEntity('notification')
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiZodQuery(paginationSchema)
  @ApiZodResponse(listSchema)
  list(
    @CurrentUser() user: AuthUser,
    @Query(zod(paginationSchema)) q: z.infer<typeof paginationSchema>,
  ) {
    return this.notifications.list(user.userId, q.cursor, q.limit);
  }

  /** Marks the given notifications (or all) as read. */
  @Post('read')
  @ApiZodBody(markReadSchema)
  markRead(
    @CurrentUser() user: AuthUser,
    @Body(zod(markReadSchema)) body: z.infer<typeof markReadSchema>,
  ) {
    return this.notifications.markRead(user.userId, body.ids);
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
