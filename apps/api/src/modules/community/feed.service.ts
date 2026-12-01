import { ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { PostKind, Prisma, ReactionKind } from '@prisma/client';
import {
  KUDOS_DAILY_LIMIT,
  KUDOS_EMOJI,
  REACTION_KINDS,
  TIMEZONE_BY_ENTITY,
  CURRENT_PERSON_STATUSES,
  zonedTimeToInstant,
  type CreatePostInput,
  type KudosInput,
} from '@wirky/shared';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { fullName, notFound } from '../../common/util';
import { FilesService } from '../documents/files.service';
import { NotificationsService } from '../notifications/notifications.service';

const postInclude = {
  author: { include: { staffProfile: true, person: true } },
  subjectPerson: true,
  photo: true,
  club: true,
  reactions: { select: { kind: true, userId: true } },
  _count: { select: { comments: { where: { hiddenAt: null } } } },
} satisfies Prisma.PostInclude;

type PostWithRelations = Prisma.PostGetPayload<{ include: typeof postInclude }>;

const userInclude = { staffProfile: true, person: true } satisfies Prisma.UserInclude;
type UserWithProfile = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** Display name and one-line description of a member ("Youssef A. · Delivery manager"). */
function member(u: UserWithProfile | null) {
  if (!u) return { userId: null, name: 'WIRKY', subtitle: null };
  const profile = u.staffProfile ?? u.person;
  const subtitle = u.staffProfile?.jobTitle ?? u.person?.jobTitle ?? u.person?.team ?? null;
  return { userId: u.id, name: fullName(profile) || u.email, subtitle };
}

const isModerator = (user: AuthUser) => hasRole(user, 'hr', 'super_admin');

/**
 * Step 1 · company feed (V1 intranet, screens 3–4): staff publish, everyone reacts and comments.
 * New-joiner posts need recorded consent; HR can hide posts and comments.
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  private async view(p: PostWithRelations, viewerId: string, l: 'fr' | 'en' = 'fr') {
    const counts = Object.fromEntries(REACTION_KINDS.map((k) => [k, 0])) as Record<
      ReactionKind,
      number
    >;
    for (const r of p.reactions) counts[r.kind]++;
    return {
      id: p.id,
      kind: p.kind,
      title: p.title,
      body: p.body,
      author: p.author ? member(p.author) : { userId: null, name: 'WIRKY', subtitle: null },
      subject: p.subjectPerson
        ? {
            personId: p.subjectPerson.id,
            name: fullName(p.subjectPerson),
            firstName: p.subjectPerson.firstName,
          }
        : null,
      photoUrl: p.photo ? await this.storage.presignGet(p.photo.storageKey) : null,
      eventId: p.eventId,
      tombolaId: p.tombolaId,
      kudosKind: p.kudosKind,
      club: p.club
        ? { id: p.club.id, name: (l === 'en' && p.club.nameEn) || p.club.nameFr, icon: p.club.icon }
        : null,
      mine: p.authorId === viewerId,
      publishedAt: p.publishedAt.toISOString(),
      hidden: !!p.hiddenAt,
      reactions: counts,
      reactionTotal: p.reactions.length,
      myReactions: p.reactions.filter((r) => r.userId === viewerId).map((r) => r.kind),
      commentCount: p._count.comments,
    };
  }

  async list(
    user: AuthUser,
    cursor: string | undefined,
    limit: number,
    includeHidden = false,
    filter: { kind?: PostKind; clubId?: string } = {},
    l: 'fr' | 'en' = 'fr',
  ) {
    const rows = await this.prisma.post.findMany({
      where: {
        ...(includeHidden && isModerator(user) ? {} : { hiddenAt: null }),
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.clubId ? { clubId: filter.clubId } : {}),
      },
      include: postInclude,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const data = await Promise.all(
      (hasMore ? rows.slice(0, limit) : rows).map((p) => this.view(p, user.userId, l)),
    );
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
  }

  private async loadVisible(user: AuthUser, id: string) {
    const post = await this.prisma.post.findUnique({ where: { id }, include: postInclude });
    if (!post || (post.hiddenAt && !isModerator(user))) throw notFound('Post');
    return post;
  }

  async get(user: AuthUser, id: string, l: 'fr' | 'en' = 'fr') {
    const post = await this.loadVisible(user, id);
    const comments = await this.prisma.postComment.findMany({
      where: { postId: id, ...(isModerator(user) ? {} : { hiddenAt: null }) },
      include: { author: { include: userInclude } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return {
      ...(await this.view(post, user.userId, l)),
      comments: comments.map((c) => ({
        id: c.id,
        body: c.body,
        author: member(c.author),
        createdAt: c.createdAt.toISOString(),
        hidden: !!c.hiddenAt,
        mine: c.authorId === user.userId,
      })),
    };
  }

  /** Toggles one reaction of the current user (one of each kind at most). */
  async react(user: AuthUser, id: string, kind: ReactionKind) {
    await this.loadVisible(user, id);
    const existing = await this.prisma.postReaction.findUnique({
      where: { postId_userId_kind: { postId: id, userId: user.userId, kind } },
    });
    if (existing) await this.prisma.postReaction.delete({ where: { id: existing.id } });
    else {
      await this.prisma.postReaction
        .create({ data: { postId: id, userId: user.userId, kind } })
        .catch((e: { code?: string }) => {
          if (e.code !== 'P2002') throw e; // double tap: already there
        });
    }
    const post = await this.prisma.post.findUniqueOrThrow({ where: { id }, include: postInclude });
    return this.view(post, user.userId);
  }

  async comment(user: AuthUser, id: string, body: string) {
    const post = await this.loadVisible(user, id);
    const c = await this.prisma.postComment.create({
      data: { postId: id, authorId: user.userId, body },
    });
    // Tell the welcomed person that someone wrote to them (in-app only; they can mute it).
    if (post.subjectPerson && post.subjectPerson.userId !== user.userId) {
      const author = await this.prisma.user.findUniqueOrThrow({
        where: { id: user.userId },
        include: userInclude,
      });
      const name = member(author).name;
      const kudos = post.kind === 'kudos';
      await this.notifications.notify(post.subjectPerson.userId, 'post_comment', {
        fr: {
          title: kudos ? 'Nouveau commentaire sur votre kudos' : 'Nouveau message de bienvenue',
          body: `${name} : ${body.slice(0, 120)}`,
        },
        en: {
          title: kudos ? 'New comment on your kudos' : 'New welcome message',
          body: `${name}: ${body.slice(0, 120)}`,
        },
        link: `/feed/${id}`,
      });
    }
    return { id: c.id };
  }

  // ───── Collaborators: kudos (step 3, screen 11) ─────

  /** A collaborator thanks a colleague on the wall (not themselves; at most KUDOS_DAILY_LIMIT a day). */
  async sendKudos(user: AuthUser, personId: string, input: KudosInput, l: 'fr' | 'en') {
    const [author, colleague] = await Promise.all([
      this.prisma.person.findUniqueOrThrow({ where: { id: personId } }),
      this.prisma.person.findUnique({ where: { id: input.colleagueId } }),
    ]);
    if (
      !colleague ||
      colleague.deletedAt ||
      !CURRENT_PERSON_STATUSES.includes(colleague.status) ||
      colleague.id === personId
    )
      throw notFound('Colleague');
    const zone = TIMEZONE_BY_ENTITY[author.entity];
    const dayStart = zonedTimeToInstant(this.clock.today(zone), '00:00', zone);
    const sentToday = await this.prisma.post.count({
      where: { kind: 'kudos', authorId: user.userId, publishedAt: { gte: dayStart } },
    });
    if (sentToday >= KUDOS_DAILY_LIMIT)
      throw new HttpException(
        {
          title: `You can send ${KUDOS_DAILY_LIMIT} kudos a day`,
          code: 'kudos_daily_limit',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const post = await this.prisma.post.create({
      data: {
        kind: 'kudos',
        authorId: user.userId,
        body: input.body,
        subjectPersonId: colleague.id,
        kudosKind: input.kind,
        publishedAt: this.clock.now(),
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'kudos.send',
      entity: 'post',
      entityId: post.id,
      after: { colleagueId: colleague.id, kind: input.kind },
    });
    const from = fullName(author);
    const emoji = KUDOS_EMOJI[input.kind];
    await this.notifications.notify(colleague.userId, 'kudos', {
      fr: { title: `${emoji} ${from} vous envoie un kudos`, body: input.body.slice(0, 140) },
      en: { title: `${emoji} ${from} sent you kudos`, body: input.body.slice(0, 140) },
      link: `/feed/${post.id}`,
    });
    return this.get(user, post.id, l);
  }

  /** Authors delete their own kudos (hidden, like a moderated post); other posts answer 404. */
  async deleteOwnPost(user: AuthUser, id: string) {
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (!post || post.hiddenAt || post.kind !== 'kudos' || post.authorId !== user.userId)
      throw notFound('Post');
    await this.prisma.post.update({
      where: { id },
      data: { hiddenAt: this.clock.now(), hiddenById: user.userId },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'kudos.delete',
      entity: 'post',
      entityId: id,
    });
    return { id, deleted: true };
  }

  /**
   * Colleagues a collaborator can thank: current collaborators whose name contains every word searched,
   * ignoring case and accents ("ines" finds "Inès"); never the person themselves.
   */
  async colleagues(personId: string, search: string) {
    const fold = (v: string) =>
      v
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();
    const words = fold(search).split(/\s+/).filter(Boolean).slice(0, 3);
    const rows = await this.prisma.person.findMany({
      where: {
        id: { not: personId },
        deletedAt: null,
        status: { in: [...CURRENT_PERSON_STATUSES] },
      },
      select: { id: true, firstName: true, lastName: true, jobTitle: true, team: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 5000,
    });
    return rows
      .filter((p) => {
        const name = fold(`${p.firstName} ${p.lastName}`);
        return words.every((w) => name.includes(w));
      })
      .slice(0, 20)
      .map((p) => ({ id: p.id, name: fullName(p), subtitle: p.jobTitle ?? p.team ?? null }));
  }

  // ───── Staff: publish and moderate ─────

  async create(user: AuthUser, input: CreatePostInput, ip: string | null) {
    let subjectUserId: string | null = null;
    if (input.subjectPersonId) {
      const subject = await this.prisma.person.findUnique({ where: { id: input.subjectPersonId } });
      if (!subject || subject.deletedAt) throw notFound('Person');
      subjectUserId = subject.userId;
    }
    if (input.kind === 'club') {
      const club = await this.prisma.club.findUnique({ where: { id: input.clubId! } });
      if (!club || club.archivedAt) throw notFound('Club');
    }
    if (input.photoFileId)
      await this.files.confirm(input.photoFileId, user.userId, ['image/jpeg', 'image/png']);
    const now = new Date();
    const post = await this.prisma.post.create({
      data: {
        kind: input.kind,
        authorId: user.userId,
        title: input.title ?? null,
        body: input.body,
        subjectPersonId: input.subjectPersonId ?? null,
        photoFileId: input.photoFileId ?? null,
        clubId: input.kind === 'club' ? input.clubId! : null,
        consentRecordedById: input.kind === 'new_joiner' ? user.userId : null,
        consentRecordedAt: input.kind === 'new_joiner' ? now : null,
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'post.publish',
      entity: 'post',
      entityId: post.id,
      ip,
      after: { ...input, body: undefined },
    });
    if (input.kind === 'new_joiner' && subjectUserId) {
      await this.notifications.notify(subjectUserId, 'welcome_post', {
        fr: {
          title: 'Toute l’équipe vous souhaite la bienvenue',
          body: 'Votre annonce de bienvenue est publiée.',
        },
        en: { title: 'The whole team welcomes you', body: 'Your welcome post is live.' },
        link: `/feed/${post.id}`,
      });
    }
    return this.get(user, post.id);
  }

  async moderatePost(user: AuthUser, id: string, hidden: boolean) {
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (!post) throw notFound('Post');
    await this.prisma.post.update({
      where: { id },
      data: { hiddenAt: hidden ? new Date() : null, hiddenById: hidden ? user.userId : null },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: hidden ? 'post.hide' : 'post.unhide',
      entity: 'post',
      entityId: id,
    });
    return this.get(user, id);
  }

  async moderateComment(user: AuthUser, commentId: string, hidden: boolean) {
    const c = await this.prisma.postComment.findUnique({ where: { id: commentId } });
    if (!c) throw notFound('Comment');
    await this.prisma.postComment.update({
      where: { id: commentId },
      data: { hiddenAt: hidden ? new Date() : null, hiddenById: hidden ? user.userId : null },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: hidden ? 'comment.hide' : 'comment.unhide',
      entity: 'post_comment',
      entityId: commentId,
      after: { postId: c.postId },
    });
    return { id: commentId, hidden };
  }

  /** Authors can delete their own comment; moderators can hide any comment. */
  async deleteOwnComment(user: AuthUser, commentId: string) {
    const c = await this.prisma.postComment.findUnique({ where: { id: commentId } });
    if (!c || c.hiddenAt) throw notFound('Comment');
    if (c.authorId !== user.userId)
      throw new ForbiddenException({ title: 'You can only delete your own comments' });
    await this.prisma.postComment.update({
      where: { id: commentId },
      data: { hiddenAt: new Date(), hiddenById: user.userId },
    });
    return { id: commentId, deleted: true };
  }
}
