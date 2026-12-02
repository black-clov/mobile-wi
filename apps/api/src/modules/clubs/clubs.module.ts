import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CLUB_ICONS,
  CLUB_MANAGER_ROLES,
  clubInputSchema,
  clubLeaderSchema,
  clubPostSchema,
  ENTITIES,
  MEETUP_ANSWERS,
  meetupAnswerSchema,
  meetupCancelSchema,
  meetupInputSchema,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import { CurrentUser, requirePerson, Roles, StaffOnly, type AuthUser } from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { ApiZodBody, ApiZodResponse, zod } from '../../common/zod';
import { ClubsService } from './clubs.service';

type Locale = 'fr' | 'en';

const clubViewSchema = z.object({
  id: z.string(),
  icon: z.enum(CLUB_ICONS),
  name: z.string(),
  description: z.string().nullable(),
  usualPlace: z.string().nullable(),
  entity: z.enum(ENTITIES).nullable(),
  memberCount: z.number(),
});
const mineSchema = { member: z.boolean(), leader: z.boolean() };

/** A member who answered: first name and optional profile photo, like a WhatsApp poll. */
const voterSchema = z.object({
  personId: z.string(),
  firstName: z.string(),
  name: z.string(),
  photoUrl: z.string().nullable(),
  /** When they answered (null in `noAnswer`). */
  answeredAt: z.string().nullable(),
});

const meetupSchema = z.object({
  id: z.string(),
  clubId: z.string(),
  title: z.string(),
  startsAt: z.string(),
  place: z.string(),
  mapUrl: z.string().nullable(),
  capacity: z.number().nullable(),
  playersPerTeam: z.number().nullable(),
  notes: z.string().nullable(),
  cancelled: z.boolean(),
  cancelReason: z.string().nullable(),
  past: z.boolean(),
  full: z.boolean(),
  goingCount: z.number(),
  going: z.array(voterSchema),
  notGoingCount: z.number(),
  notGoing: z.array(voterSchema),
  /** Organizers only (club leaders, HR): members who have not answered yet; null for other members. */
  noAnswer: z.array(voterSchema).nullable(),
  myAnswer: z.enum(MEETUP_ANSWERS).nullable(),
  createdBy: z.string(),
});

const myClubSchema = clubViewSchema.extend({
  ...mineSchema,
  nextMeetup: z.object({ id: z.string(), title: z.string(), startsAt: z.string() }).nullable(),
});
const myClubDetailSchema = clubViewSchema.extend({ ...mineSchema, meetups: z.array(meetupSchema) });

const adminClubSchema = clubViewSchema.extend({
  nameFr: z.string(),
  nameEn: z.string().nullable(),
  descriptionFr: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  archived: z.boolean(),
  leaderCount: z.number(),
});
const adminClubDetailSchema = adminClubSchema.extend({
  members: z.array(
    z.object({
      personId: z.string(),
      name: z.string(),
      team: z.string().nullable(),
      leader: z.boolean(),
      joinedAt: z.string(),
    }),
  ),
  meetups: z.array(meetupSchema),
});

/** Screen 11 for collaborators: clubs they can join, their matches and sessions, and leaders' tools. */
@ApiTags('clubs')
@ApiBearerAuth()
@AuditEntity('club')
@Roles('collaborator')
@Controller('me/clubs')
export class MyClubsController {
  constructor(private readonly clubs: ClubsService) {}

  @Get()
  @ApiZodResponse(z.array(myClubSchema))
  list(@CurrentUser() user: AuthUser, @ReqLocale() l: Locale) {
    return this.clubs.listForPerson(requirePerson(user), l);
  }

  @Get(':id')
  @ApiZodResponse(myClubDetailSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clubs.getForPerson(requirePerson(user), id, l);
  }

  @Put(':id/membership')
  @ApiZodResponse(myClubDetailSchema)
  join(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clubs.join(requirePerson(user), id, l);
  }

  @Delete(':id/membership')
  @ApiZodResponse(myClubDetailSchema)
  leave(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clubs.leave(requirePerson(user), id, l);
  }

  @Post(':id/meetups')
  @SkipAutoAudit()
  @ApiZodBody(meetupInputSchema)
  @ApiZodResponse(meetupSchema, 201)
  createMeetup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(meetupInputSchema)) body: z.infer<typeof meetupInputSchema>,
  ) {
    return this.clubs.createMeetup(user, requirePerson(user), id, body);
  }

  @Put(':id/meetups/:meetupId/answer')
  @ApiZodBody(meetupAnswerSchema)
  @ApiZodResponse(meetupSchema)
  answer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetupId', ParseUUIDPipe) meetupId: string,
    @Body(zod(meetupAnswerSchema)) body: z.infer<typeof meetupAnswerSchema>,
  ) {
    return this.clubs.answer(requirePerson(user), id, meetupId, body.answer);
  }

  @Post(':id/meetups/:meetupId/cancel')
  @SkipAutoAudit()
  @ApiZodBody(meetupCancelSchema)
  @ApiZodResponse(meetupSchema, 201)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetupId', ParseUUIDPipe) meetupId: string,
    @Body(zod(meetupCancelSchema)) body: z.infer<typeof meetupCancelSchema>,
  ) {
    return this.clubs.cancelMeetup(user, requirePerson(user), id, meetupId, body.reason);
  }

  @Post(':id/posts')
  @SkipAutoAudit()
  @ApiZodBody(clubPostSchema)
  @ApiZodResponse(z.object({ id: z.string() }), 201)
  post(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(clubPostSchema)) body: z.infer<typeof clubPostSchema>,
  ) {
    return this.clubs.postNews(user, requirePerson(user), id, body);
  }
}

/** Back-office: staff see the clubs (to publish club posts); HR and super admins manage them, members and leaders. */
@ApiTags('admin: clubs')
@ApiBearerAuth()
@AuditEntity('club')
@StaffOnly()
@Controller('admin/clubs')
export class AdminClubsController {
  constructor(private readonly clubs: ClubsService) {}

  @Get()
  @ApiZodResponse(z.array(adminClubSchema))
  list(@ReqLocale() l: Locale) {
    return this.clubs.listAdmin(l);
  }

  @Get(':id')
  @Roles(...CLUB_MANAGER_ROLES)
  @ApiZodResponse(adminClubDetailSchema)
  get(@ReqLocale() l: Locale, @Param('id', ParseUUIDPipe) id: string) {
    return this.clubs.getAdmin(id, l);
  }

  @Post()
  @Roles(...CLUB_MANAGER_ROLES)
  @ApiZodBody(clubInputSchema)
  @ApiZodResponse(adminClubDetailSchema, 201)
  create(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Body(zod(clubInputSchema)) body: z.infer<typeof clubInputSchema>,
  ) {
    return this.clubs.create(user, body, l);
  }

  @Put(':id')
  @Roles(...CLUB_MANAGER_ROLES)
  @ApiZodBody(clubInputSchema)
  @ApiZodResponse(adminClubDetailSchema)
  update(
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(clubInputSchema)) body: z.infer<typeof clubInputSchema>,
  ) {
    return this.clubs.update(id, body, l);
  }

  @Put(':id/members/:personId/leader')
  @Roles(...CLUB_MANAGER_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(clubLeaderSchema)
  @ApiZodResponse(adminClubDetailSchema)
  setLeader(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Body(zod(clubLeaderSchema)) body: z.infer<typeof clubLeaderSchema>,
  ) {
    return this.clubs.setLeader(user, id, personId, body.leader, l);
  }

  @Post(':id/meetups/:meetupId/cancel')
  @Roles(...CLUB_MANAGER_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(meetupCancelSchema)
  @ApiZodResponse(meetupSchema, 201)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetupId', ParseUUIDPipe) meetupId: string,
    @Body(zod(meetupCancelSchema)) body: z.infer<typeof meetupCancelSchema>,
  ) {
    return this.clubs.cancelMeetup(user, null, id, meetupId, body.reason);
  }
}

@Module({
  controllers: [MyClubsController, AdminClubsController],
  providers: [ClubsService],
})
export class ClubsModule {}
