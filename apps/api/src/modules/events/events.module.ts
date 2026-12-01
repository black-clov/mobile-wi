import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  cancelEventSchema,
  createEventSchema,
  ENTITIES,
  EVENT_CATEGORIES,
  EVENT_MANAGER_ROLES,
  EVENT_REGISTRATION_STATUSES,
  eventInputSchema,
  eventListQuerySchema,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import {
  CurrentUser,
  requirePerson,
  Roles,
  StaffOnly,
  type AuthedRequest,
  type AuthUser,
} from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { ApiZodBody, ApiZodQuery, ApiZodResponse, zod } from '../../common/zod';
import { DocumentsModule } from '../documents/documents.module';
import { EventsService } from './events.service';

type Locale = 'fr' | 'en';

const eventBaseSchema = z.object({
  id: z.string(),
  category: z.enum(EVENT_CATEGORIES),
  title: z.string(),
  description: z.string().nullable(),
  entity: z.enum(ENTITIES).nullable(),
  startsAt: z.string(),
  endsAt: z.string().nullable(),
  timeZone: z.string(),
  locationLabel: z.string(),
  address: z.string().nullable(),
  capacity: z.number().nullable(),
  goingCount: z.number(),
  waitlistCount: z.number(),
  spotsLeft: z.number().nullable(),
  registrationClosesAt: z.string().nullable(),
  registration: z.enum(['open', 'cancelled', 'closed', 'started']),
  past: z.boolean(),
  cancelled: z.boolean(),
  cancelReason: z.string().nullable(),
  photoUrl: z.string().nullable(),
});
export const myEventSchema = eventBaseSchema.extend({
  my: z.enum(EVENT_REGISTRATION_STATUSES).nullable(),
  waitlistPosition: z.number().nullable(),
  canLeave: z.boolean(),
});
const adminEventSchema = eventBaseSchema.extend({
  titleFr: z.string(),
  titleEn: z.string().nullable(),
  descriptionFr: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  photoFileId: z.string().nullable(),
});
const adminEventDetailSchema = adminEventSchema.extend({
  attendees: z.array(
    z.object({
      personId: z.string(),
      name: z.string(),
      entity: z.enum(ENTITIES),
      team: z.string().nullable(),
      status: z.enum(EVENT_REGISTRATION_STATUSES),
      registeredAt: z.string(),
    }),
  ),
});
/** Screen 9 for collaborators: WIRKY events, register, leave, waiting list. */
@ApiTags('events')
@ApiBearerAuth()
@AuditEntity('event')
@Roles('collaborator')
@Controller('me/events')
export class MyEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiZodQuery(eventListQuerySchema)
  @ApiZodResponse(z.array(myEventSchema))
  list(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Query(zod(eventListQuerySchema)) q: z.infer<typeof eventListQuerySchema>,
  ) {
    return this.events.listForPerson(requirePerson(user), q.when, l);
  }

  @Get(':id')
  @ApiZodResponse(myEventSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.events.getForPerson(requirePerson(user), id, l);
  }

  @Put(':id/registration')
  @SkipAutoAudit()
  @ApiZodResponse(myEventSchema)
  register(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.events.register(user, requirePerson(user), id, l);
  }

  @Delete(':id/registration')
  @SkipAutoAudit()
  @ApiZodResponse(myEventSchema)
  unregister(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.events.unregister(user, requirePerson(user), id, l);
  }
}

/** Back-office: every staff member sees events and who comes; HR and super admins manage them. */
@ApiTags('admin: events')
@ApiBearerAuth()
@AuditEntity('event')
@StaffOnly()
@Controller('admin/events')
export class AdminEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiZodQuery(eventListQuerySchema)
  @ApiZodResponse(z.array(adminEventSchema))
  list(
    @ReqLocale() l: Locale,
    @Query(zod(eventListQuerySchema)) q: z.infer<typeof eventListQuerySchema>,
  ) {
    return this.events.listAdmin(q.when, l);
  }

  @Get(':id')
  @ApiZodResponse(adminEventDetailSchema)
  get(@ReqLocale() l: Locale, @Param('id', ParseUUIDPipe) id: string) {
    return this.events.getAdmin(id, l);
  }

  @Post()
  @Roles(...EVENT_MANAGER_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(createEventSchema)
  @ApiZodResponse(adminEventDetailSchema, 201)
  create(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Req() req: AuthedRequest,
    @Body(zod(createEventSchema)) body: z.infer<typeof createEventSchema>,
  ) {
    return this.events.create(user, body, l, req.ip ?? null);
  }

  @Put(':id')
  @Roles(...EVENT_MANAGER_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(eventInputSchema)
  @ApiZodResponse(adminEventDetailSchema)
  update(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(eventInputSchema)) body: z.infer<typeof eventInputSchema>,
  ) {
    return this.events.update(user, id, body, l);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles(...EVENT_MANAGER_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(cancelEventSchema)
  @ApiZodResponse(adminEventDetailSchema)
  cancel(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(cancelEventSchema)) body: z.infer<typeof cancelEventSchema>,
  ) {
    return this.events.cancel(user, id, body.reason, l);
  }
}

@Module({
  imports: [DocumentsModule],
  controllers: [MyEventsController, AdminEventsController],
  providers: [EventsService],
})
export class EventsModule {}
