import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CLUB_ICONS,
  colleagueSearchSchema,
  commentSchema,
  createPostSchema,
  KUDOS_KINDS,
  kudosSchema,
  FEED_MODERATOR_ROLES,
  FEED_ROLES,
  firstDayPlanSchema,
  moderationSchema,
  paginationSchema,
  POST_KINDS,
  REACTION_KINDS,
  reactionSchema,
  sendMessageSchema,
  welcomeProfileSchema,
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
import { FeedService } from './feed.service';
import { MessagesService } from './messages.service';
import { WelcomeService } from './welcome.service';

const memberSchema = z.object({
  userId: z.string().nullable(),
  name: z.string(),
  subtitle: z.string().nullable(),
});
const reactionCounts = z.object({
  congrats: z.number(),
  welcome: z.number(),
  clap: z.number(),
  love: z.number(),
});

export const postViewSchema = z.object({
  id: z.string(),
  kind: z.enum(POST_KINDS),
  title: z.string().nullable(),
  body: z.string(),
  author: memberSchema,
  subject: z.object({ personId: z.string(), name: z.string(), firstName: z.string() }).nullable(),
  photoUrl: z.string().nullable(),
  /** The event an announcement is about (step 3). */
  eventId: z.string().nullable(),
  /** The tombola an announcement is about (step 3). */
  tombolaId: z.string().nullable(),
  /** Kudos (step 3): the kind of thanks; the colleague thanked is `subject`. */
  kudosKind: z.enum(KUDOS_KINDS).nullable(),
  /** Club post (step 3). */
  club: z.object({ id: z.string(), name: z.string(), icon: z.enum(CLUB_ICONS) }).nullable(),
  /** The viewer wrote it (they can delete their own kudos). */
  mine: z.boolean(),
  publishedAt: z.string(),
  hidden: z.boolean(),
  reactions: reactionCounts,
  reactionTotal: z.number(),
  myReactions: z.array(z.enum(REACTION_KINDS)),
  commentCount: z.number(),
});
const postDetailSchema = postViewSchema.extend({
  comments: z.array(
    z.object({
      id: z.string(),
      body: z.string(),
      author: memberSchema,
      createdAt: z.string(),
      hidden: z.boolean(),
      mine: z.boolean(),
    }),
  ),
});
const feedPageSchema = z.object({
  data: z.array(postViewSchema),
  nextCursor: z.string().nullable(),
});

const planSchema = z.object({
  date: z.string(),
  locationLabel: z.string(),
  address: z.string().nullable(),
  arrivalTime: z.string(),
  meetingPoint: z.string().nullable(),
  bring: z.array(z.string()),
  items: z.array(
    z.object({
      time: z.string(),
      title: z.string(),
      subtitle: z.string().nullable(),
      highlight: z.boolean(),
    }),
  ),
});
const welcomeSchema = z.object({
  firstName: z.string(),
  jobTitle: z.string().nullable(),
  team: z.string().nullable(),
  startDate: z.string().nullable(),
  arrival: z.enum(['before', 'today', 'after']).nullable(),
  hrContact: z
    .object({
      userId: z.string(),
      name: z.string(),
      jobTitle: z.string().nullable(),
      welcomeNote: z.string().nullable(),
      email: z.string(),
    })
    .nullable(),
  onboarding: z
    .object({
      done: z.number(),
      total: z.number(),
      remaining: z.array(z.string()),
      completed: z.boolean(),
    })
    .nullable(),
  hasFirstDayPlan: z.boolean(),
});
const adminWelcomeSchema = z.object({
  jobTitle: z.string().nullable(),
  team: z.string().nullable(),
  hrContactId: z.string().nullable(),
  hireDate: z.string().nullable(),
  plan: planSchema.nullable(),
});

const messageViewSchema = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.string(),
  author: z.object({ userId: z.string(), name: z.string() }),
  mine: z.boolean(),
  fromStaff: z.boolean(),
});
const staffRef = z.object({
  userId: z.string(),
  name: z.string(),
  jobTitle: z.string().nullable(),
});
/** The HR contact; awayUntil is set while they are away and their backup answers. */
const contactSchema = staffRef
  .extend({ backup: staffRef.nullable(), awayUntil: z.string().nullable() })
  .nullable();
const myThreadSchema = z.object({ contact: contactSchema, messages: z.array(messageViewSchema) });
const staffThreadSchema = myThreadSchema.extend({
  person: z.object({ id: z.string(), name: z.string(), jobTitle: z.string().nullable() }),
});
const inboxSchema = z.object({
  data: z.array(
    z.object({
      personId: z.string(),
      name: z.string(),
      jobTitle: z.string().nullable(),
      contact: contactSchema,
      lastMessage: z.object({ body: z.string(), createdAt: z.string(), fromStaff: z.boolean() }),
      unread: z.number(),
    }),
  ),
  unreadTotal: z.number(),
});

const feedQuery = paginationSchema.extend({
  includeHidden: z.coerce.boolean().default(false),
  kind: z.enum(POST_KINDS).optional(),
  clubId: z.uuid().optional(),
});
const colleagueSchema = z.object({
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable(),
});

/** Screens 1–2 for the new joiner (and any person). */
@ApiTags('welcome')
@ApiBearerAuth()
@AuditEntity('person')
@Roles('collaborator')
@Controller('me')
export class WelcomeController {
  constructor(private readonly welcome: WelcomeService) {}

  @Get('welcome')
  @ApiZodResponse(welcomeSchema)
  getWelcome(@CurrentUser() user: AuthUser, @ReqLocale() locale: 'fr' | 'en') {
    return this.welcome.welcome(requirePerson(user), locale);
  }

  @Get('first-day')
  @ApiZodResponse(z.object({ plan: planSchema.nullable() }))
  firstDay(@CurrentUser() user: AuthUser) {
    return this.welcome.firstDay(requirePerson(user));
  }
}

/** Screens 3–4: the company feed, for every collaborator (new hires included) and staff. */
@ApiTags('feed')
@ApiBearerAuth()
@AuditEntity('post')
@Roles(...FEED_ROLES)
@Controller('feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  @ApiZodQuery(feedQuery)
  @ApiZodResponse(feedPageSchema)
  list(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: 'fr' | 'en',
    @Query(zod(feedQuery)) q: z.infer<typeof feedQuery>,
  ) {
    return this.feed.list(
      user,
      q.cursor,
      q.limit,
      q.includeHidden,
      { kind: q.kind, clubId: q.clubId },
      l,
    );
  }

  /** Step 3 · a collaborator thanks a colleague (kudos are the only posts collaborators publish). */
  @Post('kudos')
  @Roles('collaborator')
  @SkipAutoAudit()
  @ApiZodBody(kudosSchema)
  @ApiZodResponse(postDetailSchema, 201)
  kudos(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: 'fr' | 'en',
    @Body(zod(kudosSchema)) body: z.infer<typeof kudosSchema>,
  ) {
    return this.feed.sendKudos(user, requirePerson(user), body, l);
  }

  @Get(':id')
  @ApiZodResponse(postDetailSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.feed.get(user, id, l);
  }

  /** Authors delete their own kudos. */
  @Delete(':id')
  @SkipAutoAudit()
  @ApiZodResponse(z.object({ id: z.string(), deleted: z.boolean() }))
  deletePost(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.deleteOwnPost(user, id);
  }

  @Post(':id/reactions')
  @HttpCode(200)
  @ApiZodBody(reactionSchema)
  @ApiZodResponse(postViewSchema)
  react(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(reactionSchema)) body: z.infer<typeof reactionSchema>,
  ) {
    return this.feed.react(user, id, body.kind);
  }

  @Post(':id/comments')
  @ApiZodBody(commentSchema)
  @ApiZodResponse(z.object({ id: z.string() }), 201)
  comment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(commentSchema)) body: z.infer<typeof commentSchema>,
  ) {
    return this.feed.comment(user, id, body.body);
  }

  @Delete('comments/:commentId')
  @ApiZodResponse(z.object({ id: z.string(), deleted: z.boolean() }))
  deleteComment(
    @CurrentUser() user: AuthUser,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.feed.deleteOwnComment(user, commentId);
  }
}

/** Step 3 · colleague search for kudos (current collaborators; name and job title only). */
@ApiTags('feed')
@ApiBearerAuth()
@Roles('collaborator')
@Controller('me/colleagues')
export class ColleaguesController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  @ApiZodQuery(colleagueSearchSchema)
  @ApiZodResponse(z.array(colleagueSchema))
  search(
    @CurrentUser() user: AuthUser,
    @Query(zod(colleagueSearchSchema)) q: z.infer<typeof colleagueSearchSchema>,
  ) {
    return this.feed.colleagues(requirePerson(user), q.search);
  }
}

/** The person's private thread with HR ("Écrire à mon contact RH"). Opening it marks it read. */
@ApiTags('messages')
@ApiBearerAuth()
@AuditEntity('conversation')
@Roles('collaborator')
@Controller('me/conversation')
export class MyConversationController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @ApiZodResponse(myThreadSchema)
  thread(@CurrentUser() user: AuthUser) {
    return this.messages.myThread(user, requirePerson(user));
  }

  @Get('unread')
  @ApiZodResponse(z.object({ unread: z.number() }))
  unread(@CurrentUser() user: AuthUser) {
    return this.messages.myUnread(requirePerson(user));
  }

  @Post('messages')
  @SkipAutoAudit()
  @ApiZodBody(sendMessageSchema)
  @ApiZodResponse(messageViewSchema, 201)
  send(
    @CurrentUser() user: AuthUser,
    @Body(zod(sendMessageSchema)) body: z.infer<typeof sendMessageSchema>,
  ) {
    return this.messages.sendAsPerson(user, requirePerson(user), body.body);
  }
}

/** Back-office inbox: the HR contact sees the people they follow, HR admins see every thread. */
@ApiTags('admin: messages')
@ApiBearerAuth()
@AuditEntity('conversation')
@StaffOnly()
@Controller('admin/conversations')
export class AdminConversationsController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @ApiZodResponse(inboxSchema)
  inbox(@CurrentUser() user: AuthUser) {
    return this.messages.inbox(user);
  }

  @Get(':personId')
  @ApiZodResponse(staffThreadSchema)
  thread(@CurrentUser() user: AuthUser, @Param('personId', ParseUUIDPipe) personId: string) {
    return this.messages.staffThread(user, personId);
  }

  @Post(':personId/messages')
  @SkipAutoAudit()
  @ApiZodBody(sendMessageSchema)
  @ApiZodResponse(messageViewSchema, 201)
  send(
    @CurrentUser() user: AuthUser,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Body(zod(sendMessageSchema)) body: z.infer<typeof sendMessageSchema>,
  ) {
    return this.messages.sendAsStaff(user, personId, body.body);
  }
}

/** Back-office: publishing, moderation, first-day plans. */
@ApiTags('admin: community')
@ApiBearerAuth()
@AuditEntity('post')
@Controller('admin')
export class AdminCommunityController {
  constructor(
    private readonly feed: FeedService,
    private readonly welcome: WelcomeService,
  ) {}

  @Post('posts')
  @Roles(...FEED_MODERATOR_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(createPostSchema)
  @ApiZodResponse(postDetailSchema, 201)
  create(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @Body(zod(createPostSchema)) body: z.infer<typeof createPostSchema>,
  ) {
    return this.feed.create(user, body, req.ip ?? null);
  }

  @Patch('posts/:id')
  @Roles(...FEED_MODERATOR_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(moderationSchema)
  @ApiZodResponse(postDetailSchema)
  moderatePost(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(moderationSchema)) body: z.infer<typeof moderationSchema>,
  ) {
    return this.feed.moderatePost(user, id, body.hidden);
  }

  @Patch('comments/:id')
  @Roles(...FEED_MODERATOR_ROLES)
  @SkipAutoAudit()
  @ApiZodBody(moderationSchema)
  @ApiZodResponse(z.object({ id: z.string(), hidden: z.boolean() }))
  moderateComment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(moderationSchema)) body: z.infer<typeof moderationSchema>,
  ) {
    return this.feed.moderateComment(user, id, body.hidden);
  }

  @Get('people/:id/welcome')
  @Roles('hr', 'super_admin', 'recruiter', 'delivery_manager')
  @ApiZodResponse(adminWelcomeSchema)
  getWelcome(@Param('id', ParseUUIDPipe) id: string) {
    return this.welcome.adminGet(id);
  }

  @Put('people/:id/first-day')
  @Roles('hr', 'super_admin')
  @SkipAutoAudit()
  @ApiZodBody(firstDayPlanSchema)
  @ApiZodResponse(adminWelcomeSchema)
  savePlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(firstDayPlanSchema)) body: z.infer<typeof firstDayPlanSchema>,
  ) {
    return this.welcome.savePlan(user, id, body);
  }

  @Patch('people/:id/welcome-profile')
  @Roles('hr', 'super_admin')
  @SkipAutoAudit()
  @ApiZodBody(welcomeProfileSchema)
  @ApiZodResponse(adminWelcomeSchema)
  saveProfile(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(welcomeProfileSchema)) body: z.infer<typeof welcomeProfileSchema>,
  ) {
    return this.welcome.saveProfile(user, id, body);
  }
}

@Module({
  imports: [DocumentsModule],
  controllers: [
    WelcomeController,
    FeedController,
    ColleaguesController,
    MyConversationController,
    AdminCommunityController,
    AdminConversationsController,
  ],
  providers: [FeedService, WelcomeService, MessagesService],
})
export class CommunityModule {}
