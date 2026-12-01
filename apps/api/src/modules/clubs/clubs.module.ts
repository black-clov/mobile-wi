import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import {
  CLUB_ICONS,
  CLUB_MANAGER_ROLES,
  clubInputSchema,
  CURRENT_PERSON_STATUSES,
  ENTITIES,
  eventVisibleTo,
  type ClubInput,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity } from '../../common/audit';
import { CurrentUser, requirePerson, Roles, StaffOnly, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { ReqLocale } from '../../common/locale';
import { PrismaService } from '../../common/prisma.service';
import { fullName, notFound } from '../../common/util';
import { ApiZodBody, ApiZodResponse, zod } from '../../common/zod';

type Locale = 'fr' | 'en';

const clubInclude = {
  members: { select: { personId: true } },
} satisfies Prisma.ClubInclude;
type ClubRow = Prisma.ClubGetPayload<{ include: typeof clubInclude }>;

const clubViewSchema = z.object({
  id: z.string(),
  icon: z.enum(CLUB_ICONS),
  name: z.string(),
  description: z.string().nullable(),
  entity: z.enum(ENTITIES).nullable(),
  memberCount: z.number(),
});
const myClubSchema = clubViewSchema.extend({ member: z.boolean() });
const adminClubSchema = clubViewSchema.extend({
  nameFr: z.string(),
  nameEn: z.string().nullable(),
  descriptionFr: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  archived: z.boolean(),
});
const adminClubDetailSchema = adminClubSchema.extend({
  members: z.array(
    z.object({
      personId: z.string(),
      name: z.string(),
      team: z.string().nullable(),
      joinedAt: z.string(),
    }),
  ),
});

/**
 * Step 3 · clubs (screen 11, ADR 0014). HR manages them; current collaborators of the club's entity (or of
 * every entity) join and leave. Collaborators see how many members a club has, not who: some clubs could
 * reveal sensitive information. Other entities' and archived clubs answer 404.
 */
@Injectable()
export class ClubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  private base(c: ClubRow, l: Locale) {
    return {
      id: c.id,
      icon: c.icon,
      name: (l === 'en' && c.nameEn) || c.nameFr,
      description: (l === 'en' && c.descriptionEn) || c.descriptionFr || null,
      entity: c.entity,
      memberCount: c.members.length,
    };
  }

  private adminView(c: ClubRow, l: Locale) {
    return {
      ...this.base(c, l),
      nameFr: c.nameFr,
      nameEn: c.nameEn,
      descriptionFr: c.descriptionFr,
      descriptionEn: c.descriptionEn,
      archived: !!c.archivedAt,
    };
  }

  private async person(personId: string) {
    const p = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!p || p.deletedAt) throw notFound('Person');
    return p;
  }

  async listForPerson(personId: string, l: Locale) {
    const p = await this.person(personId);
    const rows = await this.prisma.club.findMany({
      where: { archivedAt: null, OR: [{ entity: null }, { entity: p.entity }] },
      include: clubInclude,
      orderBy: [{ position: 'asc' }, { nameFr: 'asc' }],
    });
    return rows.map((c) => ({
      ...this.base(c, l),
      member: c.members.some((m) => m.personId === personId),
    }));
  }

  private async visible(personId: string, id: string) {
    const p = await this.person(personId);
    const c = await this.prisma.club.findUnique({ where: { id } });
    if (!c || c.archivedAt || !eventVisibleTo(c.entity, p.entity)) throw notFound('Club');
    return p;
  }

  private async one(personId: string, id: string, l: Locale) {
    const c = await this.prisma.club.findUniqueOrThrow({ where: { id }, include: clubInclude });
    return { ...this.base(c, l), member: c.members.some((m) => m.personId === personId) };
  }

  async join(personId: string, id: string, l: Locale) {
    const p = await this.visible(personId, id);
    if (!CURRENT_PERSON_STATUSES.includes(p.status)) throw notFound('Club');
    await this.prisma.clubMembership.upsert({
      where: { clubId_personId: { clubId: id, personId } },
      create: { clubId: id, personId },
      update: {},
    });
    return this.one(personId, id, l);
  }

  async leave(personId: string, id: string, l: Locale) {
    await this.visible(personId, id);
    await this.prisma.clubMembership.deleteMany({ where: { clubId: id, personId } });
    return this.one(personId, id, l);
  }

  // ───── Staff ─────

  async listAdmin(l: Locale) {
    const rows = await this.prisma.club.findMany({
      include: clubInclude,
      orderBy: [
        { archivedAt: { sort: 'desc', nulls: 'first' } },
        { position: 'asc' },
        { nameFr: 'asc' },
      ],
    });
    return rows.map((c) => this.adminView(c, l));
  }

  async getAdmin(id: string, l: Locale) {
    const c = await this.prisma.club.findUnique({
      where: { id },
      include: { members: { include: { person: true }, orderBy: { createdAt: 'asc' } } },
    });
    if (!c) throw notFound('Club');
    return {
      ...this.adminView(c, l),
      members: c.members.map((m) => ({
        personId: m.personId,
        name: fullName(m.person),
        team: m.person.team,
        joinedAt: m.createdAt.toISOString(),
      })),
    };
  }

  private data(input: ClubInput) {
    return {
      icon: input.icon,
      nameFr: input.nameFr,
      nameEn: input.nameEn || null,
      descriptionFr: input.descriptionFr || null,
      descriptionEn: input.descriptionEn || null,
      entity: input.entity,
    };
  }

  async create(user: AuthUser, input: ClubInput, l: Locale) {
    const last = await this.prisma.club.aggregate({ _max: { position: true } });
    const c = await this.prisma.club.create({
      data: {
        ...this.data(input),
        archivedAt: input.archived ? this.clock.now() : null,
        position: (last._max.position ?? 0) + 1,
        createdById: user.userId,
      },
    });
    return this.getAdmin(c.id, l);
  }

  async update(id: string, input: ClubInput, l: Locale) {
    const c = await this.prisma.club.findUnique({ where: { id } });
    if (!c) throw notFound('Club');
    await this.prisma.club.update({
      where: { id },
      data: {
        ...this.data(input),
        archivedAt: input.archived ? (c.archivedAt ?? this.clock.now()) : null,
      },
    });
    return this.getAdmin(id, l);
  }
}

/** Screen 11 for collaborators: clubs they can join. */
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

  @Put(':id/membership')
  @ApiZodResponse(myClubSchema)
  join(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clubs.join(requirePerson(user), id, l);
  }

  @Delete(':id/membership')
  @ApiZodResponse(myClubSchema)
  leave(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clubs.leave(requirePerson(user), id, l);
  }
}

/** Back-office: staff see the clubs (to publish club posts); HR and super admins manage them and their members. */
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
}

@Module({
  controllers: [MyClubsController, AdminClubsController],
  providers: [ClubsService],
})
export class ClubsModule {}
