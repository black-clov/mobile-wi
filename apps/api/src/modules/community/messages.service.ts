import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, isoOrNull, notFound } from '../../common/util';
import { NotificationsService } from '../notifications/notifications.service';

/** Messages shown per thread (most recent ones). */
const THREAD_LIMIT = 200;

const personInclude = {
  user: { select: { isActive: true } },
  hrContact: {
    include: { staffProfile: { include: { backup: { include: { staffProfile: true } } } } },
  },
} satisfies Prisma.PersonInclude;
type PersonWithContact = Prisma.PersonGetPayload<{ include: typeof personInclude }>;

const messageInclude = {
  author: { include: { staffProfile: true, person: true } },
} satisfies Prisma.MessageInclude;
type MessageWithAuthor = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

/** HR admins can read and answer every thread; other staff only those of the people they follow. */
const isHrAdmin = (user: AuthUser) => hasRole(user, 'hr', 'super_admin');

/** The HR contact, their backup, and whether the backup is answering today. */
function contactView(p: PersonWithContact, today: string) {
  const c = p.hrContact;
  if (!c || !c.isActive) return null;
  const sp = c.staffProfile;
  const backup = sp?.backup?.isActive ? sp.backup : null;
  const awayUntil = isoOrNull(sp?.awayUntil);
  return {
    userId: c.id,
    name: fullName(sp) || c.email,
    jobTitle: sp?.jobTitle ?? null,
    backup: backup
      ? {
          userId: backup.id,
          name: fullName(backup.staffProfile) || backup.email,
          jobTitle: backup.staffProfile?.jobTitle ?? null,
        }
      : null,
    awayUntil: awayUntil && awayUntil >= today ? awayUntil : null,
  };
}

/**
 * V1 intranet · "Écrire à mon contact RH": a private, in-app thread between a person and HR.
 * One thread per person; its HR contact answers, HR admins can step in. Message bodies are
 * never written to the audit log (only who wrote, when, in which thread).
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  private view(m: MessageWithAuthor, viewerId: string, personUserId: string) {
    const profile = m.author.staffProfile ?? m.author.person;
    return {
      id: m.id,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
      author: { userId: m.author.id, name: fullName(profile) || m.author.email },
      mine: m.authorId === viewerId,
      fromStaff: m.authorId !== personUserId,
    };
  }

  private async thread(person: PersonWithContact, viewerId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { personId: person.id },
    });
    const rows = conversation
      ? await this.prisma.message.findMany({
          where: { conversationId: conversation.id },
          include: messageInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: THREAD_LIMIT,
        })
      : [];
    return rows.reverse().map((m) => this.view(m, viewerId, person.userId));
  }

  private async loadPerson(personId: string) {
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      include: personInclude,
    });
    if (!person || person.deletedAt) throw notFound('Person');
    return person;
  }

  /** Staff record-level check: other people's threads answer 404. */
  private async loadPersonForStaff(user: AuthUser, personId: string) {
    const person = await this.loadPerson(personId);
    const isBackup = person.hrContact?.staffProfile?.backupUserId === user.userId;
    if (!isHrAdmin(user) && person.hrContactId !== user.userId && !isBackup)
      throw notFound('Person');
    return person;
  }

  // ───── Person side ─────

  /** Opens the person's thread and marks HR's messages as read. */
  async myThread(user: AuthUser, personId: string) {
    const person = await this.loadPerson(personId);
    const messages = await this.thread(person, user.userId);
    await this.prisma.conversation.updateMany({
      where: { personId },
      data: { personReadAt: this.clock.now() },
    });
    return { contact: contactView(person, this.clock.today()), messages };
  }

  async myUnread(personId: string) {
    const person = await this.loadPerson(personId);
    const c = await this.prisma.conversation.findUnique({ where: { personId } });
    if (!c) return { unread: 0 };
    const unread = await this.prisma.message.count({
      where: {
        conversationId: c.id,
        authorId: { not: person.userId },
        ...(c.personReadAt ? { createdAt: { gt: c.personReadAt } } : {}),
      },
    });
    return { unread };
  }

  async sendAsPerson(user: AuthUser, personId: string, body: string) {
    const person = await this.loadPerson(personId);
    return this.send(user, person, body, 'person');
  }

  // ───── Staff side ─────

  async inbox(user: AuthUser) {
    const today = this.clock.today();
    // Own people, plus those of colleagues away today who chose this user as backup.
    const mine: Prisma.PersonWhereInput = {
      OR: [
        { hrContactId: user.userId },
        {
          hrContact: {
            staffProfile: { backupUserId: user.userId, awayUntil: { gte: dbDate(today) } },
          },
        },
      ],
    };
    const rows = await this.prisma.conversation.findMany({
      where: {
        lastMessageAt: { not: null },
        person: { deletedAt: null, ...(isHrAdmin(user) ? {} : mine) },
      },
      include: {
        person: { include: personInclude },
        messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 200,
    });
    const data = await Promise.all(
      rows.map(async (c) => {
        const unread = await this.prisma.message.count({
          where: {
            conversationId: c.id,
            authorId: c.person.userId,
            ...(c.staffReadAt ? { createdAt: { gt: c.staffReadAt } } : {}),
          },
        });
        const last = c.messages[0]!;
        return {
          personId: c.personId,
          name: fullName(c.person),
          jobTitle: c.person.jobTitle,
          contact: contactView(c.person, today),
          lastMessage: {
            body: last.body,
            createdAt: last.createdAt.toISOString(),
            fromStaff: last.authorId !== c.person.userId,
          },
          unread,
        };
      }),
    );
    return { data, unreadTotal: data.reduce((n, c) => n + c.unread, 0) };
  }

  /** Opens a person's thread (it may be empty) and marks their messages as read for staff. */
  async staffThread(user: AuthUser, personId: string) {
    const person = await this.loadPersonForStaff(user, personId);
    const messages = await this.thread(person, user.userId);
    await this.prisma.conversation.updateMany({
      where: { personId },
      data: { staffReadAt: this.clock.now() },
    });
    return {
      person: { id: person.id, name: fullName(person), jobTitle: person.jobTitle },
      contact: contactView(person, this.clock.today()),
      messages,
    };
  }

  async sendAsStaff(user: AuthUser, personId: string, body: string) {
    const person = await this.loadPersonForStaff(user, personId);
    return this.send(user, person, body, 'staff');
  }

  // ───── Shared ─────

  private async send(
    user: AuthUser,
    person: PersonWithContact,
    body: string,
    side: 'person' | 'staff',
  ) {
    const now = this.clock.now();
    const conversation = await this.prisma.conversation.upsert({
      where: { personId: person.id },
      create: { personId: person.id },
      update: {},
    });
    // Notify only when the other side has read everything so far: one notification per
    // burst of messages, not one per message.
    const otherReadAt = side === 'person' ? conversation.staffReadAt : conversation.personReadAt;
    const pendingForOther = await this.prisma.message.count({
      where: {
        conversationId: conversation.id,
        authorId: side === 'person' ? person.userId : { not: person.userId },
        ...(otherReadAt ? { createdAt: { gt: otherReadAt } } : {}),
      },
    });
    const m = await this.prisma.message.create({
      data: { conversationId: conversation.id, authorId: user.userId, body, createdAt: now },
      include: messageInclude,
    });
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: now,
        // Writing in a thread means you have read it.
        ...(side === 'person' ? { personReadAt: now } : { staffReadAt: now }),
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'message.send',
      entity: 'conversation',
      entityId: conversation.id,
      after: { personId: person.id, messageId: m.id, side },
    });

    if (pendingForOther === 0) {
      const author = fullName(m.author.staffProfile ?? m.author.person) || m.author.email;
      const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
      if (side === 'staff') {
        await this.notifications.notify(person.userId, 'hr_message', {
          fr: { title: `Message de ${author}`, body: preview },
          en: { title: `Message from ${author}`, body: preview },
          link: '/messages',
        });
      } else {
        const content = {
          fr: { title: `Message de ${fullName(person)}`, body: preview },
          en: { title: `Message from ${fullName(person)}`, body: preview },
          link: `/messages/${person.id}`,
        };
        const contact = contactView(person, this.clock.today());
        if (contact) {
          await this.notifications.notify(contact.userId, 'hr_message', content);
          // While the contact is away, their backup answers.
          if (contact.awayUntil && contact.backup)
            await this.notifications.notify(contact.backup.userId, 'hr_message', content);
        } else await this.notifications.notifyRoles(['hr'], 'hr_message', content);
      }
    }
    return this.view(m, user.userId, person.userId);
  }
}
