import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CURRENT_PERSON_STATUSES,
  eventVisibleTo,
  type ClubInput,
  type MeetupInput,
} from '@wirky/shared';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { fullName, notFound, personPhotoUrl } from '../../common/util';
import { NotificationsService } from '../notifications/notifications.service';

type Locale = 'fr' | 'en';

const clubInclude = {
  members: { select: { personId: true, role: true } },
} satisfies Prisma.ClubInclude;
type ClubRow = Prisma.ClubGetPayload<{ include: typeof clubInclude }>;

const meetupInclude = {
  createdBy: { include: { person: true, staffProfile: true } },
  // Like a WhatsApp poll: whoever answers (or changes their answer) last comes last.
  responses: { include: { person: { include: { photo: true } } }, orderBy: { updatedAt: 'asc' } },
} satisfies Prisma.ClubMeetupInclude;
type MeetupRow = Prisma.ClubMeetupGetPayload<{ include: typeof meetupInclude }>;

const memberInclude = {
  person: { include: { photo: true } },
} satisfies Prisma.ClubMembershipInclude;
type MemberRow = Prisma.ClubMembershipGetPayload<{ include: typeof memberInclude }>;

/** Matches and sessions shown on a club page: upcoming ones, plus those of the last day. */
const RECENT_MS = 24 * 3_600_000;

/**
 * Step 3 · clubs (screen 11, ADR 0014). HR manages clubs and names leaders among their members. Leaders
 * propose matches and sessions (date, place, map link, places) and post club news; members answer
 * « Je viens » or « Je ne viens pas » and see who is coming. Collaborators otherwise see how many members a
 * club has, not who. Other entities' and archived clubs, and other clubs' matches, answer 404.
 */
@Injectable()
export class ClubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly storage: StorageService,
  ) {}

  // ───── Views ─────

  private base(c: ClubRow, l: Locale) {
    return {
      id: c.id,
      icon: c.icon,
      name: (l === 'en' && c.nameEn) || c.nameFr,
      description: (l === 'en' && c.descriptionEn) || c.descriptionFr || null,
      usualPlace: c.usualPlace,
      entity: c.entity,
      memberCount: c.members.length,
    };
  }

  private mine(c: ClubRow, personId: string) {
    const m = c.members.find((x) => x.personId === personId);
    return { member: !!m, leader: m?.role === 'leader' };
  }

  /** A voter as members see them: first name and profile photo (if they added one). */
  private async voter(
    p: {
      id: string;
      firstName: string;
      lastName: string;
      photo: { storageKey: string; scanStatus: string } | null;
    },
    answeredAt: Date | null,
  ) {
    return {
      personId: p.id,
      firstName: p.firstName,
      name: fullName(p),
      photoUrl: await personPhotoUrl(this.storage, p.photo),
      answeredAt: answeredAt?.toISOString() ?? null,
    };
  }

  private voters(rows: MeetupRow['responses']) {
    return Promise.all(rows.map((r) => this.voter(r.person, r.updatedAt)));
  }

  /**
   * `members` is given to the match's organizers (club leaders, HR in the back-office): they also see who has
   * not answered yet. Other members see only the two sides of the poll (`noAnswer` is null for them).
   */
  private async meetupView(m: MeetupRow, personId: string | null, members?: MemberRow[]) {
    const going = m.responses.filter((r) => r.answer === 'yes');
    const notGoing = m.responses.filter((r) => r.answer === 'no');
    const answered = new Set(m.responses.map((r) => r.personId));
    const author = m.createdBy.person ?? m.createdBy.staffProfile;
    return {
      id: m.id,
      clubId: m.clubId,
      title: m.title,
      startsAt: m.startsAt.toISOString(),
      place: m.place,
      mapUrl: m.mapUrl,
      capacity: m.capacity,
      playersPerTeam: m.playersPerTeam,
      notes: m.notes,
      cancelled: !!m.cancelledAt,
      cancelReason: m.cancelReason,
      past: m.startsAt.getTime() < this.clock.now().getTime(),
      full: m.capacity !== null && going.length >= m.capacity,
      goingCount: going.length,
      going: await this.voters(going),
      notGoingCount: notGoing.length,
      notGoing: await this.voters(notGoing),
      noAnswer: members
        ? await Promise.all(
            members.filter((x) => !answered.has(x.personId)).map((x) => this.voter(x.person, null)),
          )
        : null,
      myAnswer: personId
        ? (m.responses.find((r) => r.personId === personId)?.answer ?? null)
        : null,
      createdBy: fullName(author) || 'WIRKY',
    };
  }

  // ───── Collaborators ─────

  private membersOf(clubId: string) {
    return this.prisma.clubMembership.findMany({
      where: { clubId },
      include: memberInclude,
      orderBy: { createdAt: 'asc' },
    });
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
    const next = await this.prisma.clubMeetup.findMany({
      where: {
        clubId: { in: rows.map((c) => c.id) },
        cancelledAt: null,
        startsAt: { gte: this.clock.now() },
      },
      orderBy: { startsAt: 'asc' },
    });
    return rows.map((c) => {
      const n = next.find((m) => m.clubId === c.id);
      return {
        ...this.base(c, l),
        ...this.mine(c, personId),
        nextMeetup: n ? { id: n.id, title: n.title, startsAt: n.startsAt.toISOString() } : null,
      };
    });
  }

  private async visibleClub(personId: string, id: string) {
    const p = await this.person(personId);
    const c = await this.prisma.club.findUnique({ where: { id }, include: clubInclude });
    if (!c || c.archivedAt || !eventVisibleTo(c.entity, p.entity)) throw notFound('Club');
    return { person: p, club: c };
  }

  /** A club page: members see its matches and sessions (and who is coming); others are asked to join. */
  async getForPerson(personId: string, id: string, l: Locale) {
    const { club } = await this.visibleClub(personId, id);
    const mine = this.mine(club, personId);
    const members = mine.leader ? await this.membersOf(id) : undefined;
    const meetups = mine.member
      ? await this.prisma.clubMeetup.findMany({
          where: {
            clubId: id,
            startsAt: { gte: new Date(this.clock.now().getTime() - RECENT_MS) },
          },
          include: meetupInclude,
          orderBy: { startsAt: 'asc' },
          take: 20,
        })
      : [];
    return {
      ...this.base(club, l),
      ...mine,
      meetups: await Promise.all(meetups.map((m) => this.meetupView(m, personId, members))),
    };
  }

  async join(personId: string, id: string, l: Locale) {
    const { person } = await this.visibleClub(personId, id);
    if (!CURRENT_PERSON_STATUSES.includes(person.status)) throw notFound('Club');
    await this.prisma.clubMembership.upsert({
      where: { clubId_personId: { clubId: id, personId } },
      create: { clubId: id, personId },
      update: {},
    });
    return this.getForPerson(personId, id, l);
  }

  /** Leaving a club also gives up its leader role. */
  async leave(personId: string, id: string, l: Locale) {
    await this.visibleClub(personId, id);
    await this.prisma.clubMembership.deleteMany({ where: { clubId: id, personId } });
    return this.getForPerson(personId, id, l);
  }

  private async requireLeader(personId: string, clubId: string) {
    const { club } = await this.visibleClub(personId, clubId);
    if (!this.mine(club, personId).leader)
      throw new ForbiddenException({
        title: 'Only club leaders can do this',
        code: 'club_leader_only',
      });
    return club;
  }

  private async clubMeetup(clubId: string, meetupId: string) {
    const m = await this.prisma.clubMeetup.findUnique({
      where: { id: meetupId },
      include: meetupInclude,
    });
    if (!m || m.clubId !== clubId) throw notFound('Meetup');
    return m;
  }

  /** A leader proposes a match or a session; the other members are told. */
  async createMeetup(user: AuthUser, personId: string, clubId: string, input: MeetupInput) {
    const club = await this.requireLeader(personId, clubId);
    if (Date.parse(input.startsAt) <= this.clock.now().getTime())
      throw new ConflictException({ title: 'Pick a date in the future', code: 'meetup_in_past' });
    const m = await this.prisma.clubMeetup.create({
      data: {
        clubId,
        title: input.title,
        startsAt: new Date(input.startsAt),
        place: input.place,
        mapUrl: input.mapUrl ?? null,
        // A match with teams: the places are the two teams.
        capacity: input.playersPerTeam ? input.playersPerTeam * 2 : (input.capacity ?? null),
        playersPerTeam: input.playersPerTeam ?? null,
        notes: input.notes || null,
        createdById: user.userId,
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'club_meetup.create',
      entity: 'club',
      entityId: clubId,
      after: {
        meetupId: m.id,
        startsAt: input.startsAt,
        capacity: input.capacity ?? null,
        playersPerTeam: input.playersPerTeam ?? null,
      },
    });
    const others = await this.prisma.person.findMany({
      where: { id: { in: club.members.map((x) => x.personId).filter((id) => id !== personId) } },
    });
    for (const p of others)
      await this.notifications.notify(p.userId, 'club_meetup', {
        fr: { title: `${club.nameFr} : ${input.title}`, body: `${input.place}. Vous venez ?` },
        en: {
          title: `${club.nameEn || club.nameFr}: ${input.title}`,
          body: `${input.place}. Are you coming?`,
        },
        link: `/community/${clubId}`,
      });
    return await this.meetupView(
      await this.clubMeetup(clubId, m.id),
      personId,
      await this.membersOf(clubId),
    );
  }

  /** « Je viens » counts within the places; « Je ne viens pas » frees one. */
  async answer(personId: string, clubId: string, meetupId: string, answer: 'yes' | 'no') {
    const { club } = await this.visibleClub(personId, clubId);
    if (!this.mine(club, personId).member) throw notFound('Meetup');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM club_meetups WHERE id = ${meetupId}::uuid FOR UPDATE`;
      const m = await tx.clubMeetup.findUnique({
        where: { id: meetupId },
        include: { responses: true },
      });
      if (!m || m.clubId !== clubId) throw notFound('Meetup');
      if (m.cancelledAt || m.startsAt.getTime() <= this.clock.now().getTime())
        throw new ConflictException({ title: 'This match is closed', code: 'meetup_closed' });
      const mineNow = m.responses.find((r) => r.personId === personId);
      const going = m.responses.filter((r) => r.answer === 'yes').length;
      if (
        answer === 'yes' &&
        mineNow?.answer !== 'yes' &&
        m.capacity !== null &&
        going >= m.capacity
      )
        throw new ConflictException({ title: 'No places left', code: 'meetup_full' });
      await tx.clubMeetupResponse.upsert({
        where: { meetupId_personId: { meetupId, personId } },
        create: { meetupId, personId, answer },
        update: { answer },
      });
    });
    const organizer = this.mine(club, personId).leader;
    return await this.meetupView(
      await this.clubMeetup(clubId, meetupId),
      personId,
      organizer ? await this.membersOf(clubId) : undefined,
    );
  }

  /** A leader (or HR in the back-office) cancels a match; those who said yes are told. */
  async cancelMeetup(
    user: AuthUser,
    personId: string | null,
    clubId: string,
    meetupId: string,
    reason: string,
  ) {
    if (personId) await this.requireLeader(personId, clubId);
    const m = await this.clubMeetup(clubId, meetupId);
    if (!m.cancelledAt) {
      await this.prisma.clubMeetup.update({
        where: { id: meetupId },
        data: { cancelledAt: this.clock.now(), cancelReason: reason },
      });
      await this.audit.log({
        actorType: 'user',
        actorId: user.userId,
        action: 'club_meetup.cancel',
        entity: 'club',
        entityId: clubId,
        after: { meetupId },
      });
      for (const r of m.responses.filter((x) => x.answer === 'yes' && x.personId !== personId))
        await this.notifications.notify(r.person.userId, 'club_meetup', {
          fr: { title: `Annulé : ${m.title}`, body: reason },
          en: { title: `Cancelled: ${m.title}`, body: reason },
          link: `/community/${clubId}`,
        });
    }
    return await this.meetupView(
      await this.clubMeetup(clubId, meetupId),
      personId,
      await this.membersOf(clubId),
    );
  }

  /** A leader posts club news in the feed (HR can hide it, like any post). */
  async postNews(
    user: AuthUser,
    personId: string,
    clubId: string,
    input: { title?: string | null; body: string },
  ) {
    await this.requireLeader(personId, clubId);
    const post = await this.prisma.post.create({
      data: {
        kind: 'club',
        authorId: user.userId,
        clubId,
        title: input.title || null,
        body: input.body,
        publishedAt: this.clock.now(),
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'club_post.publish',
      entity: 'post',
      entityId: post.id,
      after: { clubId },
    });
    return { id: post.id };
  }

  // ───── Staff ─────

  private adminView(c: ClubRow, l: Locale) {
    return {
      ...this.base(c, l),
      nameFr: c.nameFr,
      nameEn: c.nameEn,
      descriptionFr: c.descriptionFr,
      descriptionEn: c.descriptionEn,
      archived: !!c.archivedAt,
      leaderCount: c.members.filter((m) => m.role === 'leader').length,
    };
  }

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
    const meetups = await this.prisma.clubMeetup.findMany({
      where: { clubId: id },
      include: meetupInclude,
      orderBy: { startsAt: 'desc' },
      take: 20,
    });
    return {
      ...this.adminView(c, l),
      members: c.members.map((m) => ({
        personId: m.personId,
        name: fullName(m.person),
        team: m.person.team,
        leader: m.role === 'leader',
        joinedAt: m.createdAt.toISOString(),
      })),
      meetups: await Promise.all(
        meetups.map(async (m) => this.meetupView(m, null, await this.membersOf(id))),
      ),
    };
  }

  private data(input: ClubInput) {
    return {
      icon: input.icon,
      nameFr: input.nameFr,
      nameEn: input.nameEn || null,
      descriptionFr: input.descriptionFr || null,
      descriptionEn: input.descriptionEn || null,
      usualPlace: input.usualPlace || null,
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

  /** HR names or removes a leader; a leader must be a member. */
  async setLeader(user: AuthUser, clubId: string, personId: string, leader: boolean, l: Locale) {
    const m = await this.prisma.clubMembership.findUnique({
      where: { clubId_personId: { clubId, personId } },
    });
    if (!m) throw notFound('Member');
    await this.prisma.clubMembership.update({
      where: { id: m.id },
      data: { role: leader ? 'leader' : 'member' },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: leader ? 'club.leader_add' : 'club.leader_remove',
      entity: 'club',
      entityId: clubId,
      after: { personId },
    });
    return this.getAdmin(clubId, l);
  }
}
