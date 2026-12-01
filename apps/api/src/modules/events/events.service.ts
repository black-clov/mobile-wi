import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Entity, Prisma } from '@prisma/client';
import {
  canUnregister,
  eventVisibleTo,
  isPastEvent,
  placeFor,
  promotionCount,
  registrationWindow,
  TIMEZONE_BY_ENTITY,
  type CreateEventInput,
  type EventInput,
} from '@wirky/shared';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { fullName, notFound } from '../../common/util';
import { env } from '../../config/env';
import { FilesService } from '../documents/files.service';
import { NotificationsService } from '../notifications/notifications.service';

type Locale = 'fr' | 'en';
type Tx = Prisma.TransactionClient;

const eventInclude = {
  photo: true,
  registrations: {
    select: { id: true, personId: true, status: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.EventInclude;
type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;

const IMAGE_MIMES = ['image/jpeg', 'image/png'];

/** What changed for the people registered, in the order it is reported. */
const WATCHED: (keyof EventInput)[] = ['startsAt', 'endsAt', 'locationLabel', 'address'];

/**
 * Step 3 · events (screen 9, ADR 0014). HR creates events; collaborators of the event's entity (or every
 * entity) register, get a place while there is one, else join the waiting list and move up when a place is
 * freed. Events of another entity answer 404.
 */
@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  // ───── Views ─────

  private async base(e: EventRow, l: Locale, viewerZone: string) {
    const now = this.clock.now();
    const going = e.registrations.filter((r) => r.status === 'going').length;
    const waitlist = e.registrations.length - going;
    return {
      id: e.id,
      category: e.category,
      title: (l === 'en' && e.titleEn) || e.titleFr,
      description: (l === 'en' && e.descriptionEn) || e.descriptionFr || null,
      entity: e.entity,
      startsAt: e.startsAt.toISOString(),
      endsAt: e.endsAt?.toISOString() ?? null,
      /** Times are shown in the event's entity zone, else the viewer's. */
      timeZone: e.entity ? TIMEZONE_BY_ENTITY[e.entity] : viewerZone,
      locationLabel: e.locationLabel,
      address: e.address,
      capacity: e.capacity,
      goingCount: going,
      waitlistCount: waitlist,
      spotsLeft: e.capacity === null ? null : Math.max(0, e.capacity - going),
      registrationClosesAt: e.registrationClosesAt?.toISOString() ?? null,
      registration: registrationWindow(e, now),
      past: isPastEvent(e, now),
      cancelled: !!e.cancelledAt,
      cancelReason: e.cancelReason,
      photoUrl: e.photo ? await this.storage.presignGet(e.photo.storageKey) : null,
    };
  }

  private async personView(e: EventRow, personId: string, l: Locale, zone: string) {
    const mine = e.registrations.find((r) => r.personId === personId);
    const waiting = e.registrations.filter((r) => r.status === 'waitlist');
    return {
      ...(await this.base(e, l, zone)),
      my: mine?.status ?? null,
      waitlistPosition: mine?.status === 'waitlist' ? waiting.indexOf(mine) + 1 : null,
      canLeave: !!mine && canUnregister(e, this.clock.now()),
    };
  }

  private async adminView(e: EventRow, l: Locale) {
    return {
      ...(await this.base(e, l, env().DEFAULT_TIMEZONE)),
      titleFr: e.titleFr,
      titleEn: e.titleEn,
      descriptionFr: e.descriptionFr,
      descriptionEn: e.descriptionEn,
      photoFileId: e.photoFileId,
    };
  }

  // ───── Collaborators ─────

  private async viewer(personId: string) {
    const p = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!p || p.deletedAt) throw notFound('Person');
    return { person: p, zone: TIMEZONE_BY_ENTITY[p.entity] };
  }

  private visibleWhere(entity: Entity): Prisma.EventWhereInput {
    return { OR: [{ entity: null }, { entity }] };
  }

  private whenWhere(when: 'upcoming' | 'past'): Prisma.EventWhereInput {
    const now = this.clock.now();
    // Written both ways rather than NOT(…): with a null end, SQL's NOT would drop the row.
    return when === 'past'
      ? { OR: [{ endsAt: { lt: now } }, { endsAt: null, startsAt: { lt: now } }] }
      : { OR: [{ endsAt: { gte: now } }, { endsAt: null, startsAt: { gte: now } }] };
  }

  async listForPerson(personId: string, when: 'upcoming' | 'past', l: Locale) {
    const { person, zone } = await this.viewer(personId);
    const rows = await this.prisma.event.findMany({
      where: { AND: [this.visibleWhere(person.entity), this.whenWhere(when)] },
      include: eventInclude,
      orderBy: { startsAt: when === 'past' ? 'desc' : 'asc' },
      take: when === 'past' ? 50 : 200,
    });
    return Promise.all(rows.map((e) => this.personView(e, personId, l, zone)));
  }

  private async loadVisible(personId: string, id: string, tx: Tx = this.prisma) {
    const { person, zone } = await this.viewer(personId);
    const e = await tx.event.findUnique({ where: { id }, include: eventInclude });
    if (!e || !eventVisibleTo(e.entity, person.entity)) throw notFound('Event');
    return { e, zone };
  }

  async getForPerson(personId: string, id: string, l: Locale) {
    const { e, zone } = await this.loadVisible(personId, id);
    return this.personView(e, personId, l, zone);
  }

  /** Locks the event row so two people never take the last place at once. */
  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${id}::uuid FOR UPDATE`;
  }

  async register(user: AuthUser, personId: string, id: string, l: Locale) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const { e } = await this.loadVisible(personId, id, tx);
      if (e.registrations.some((r) => r.personId === personId)) return; // already registered
      const window = registrationWindow(e, this.clock.now());
      if (window !== 'open')
        throw new ConflictException({
          title: 'Registration is closed for this event',
          code: `event_${window}`,
        });
      const going = e.registrations.filter((r) => r.status === 'going').length;
      const status = placeFor(e.capacity, going);
      await tx.eventRegistration.create({ data: { eventId: id, personId, status } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'event.register',
          entity: 'event',
          entityId: id,
          after: { status },
        },
        tx,
      );
    });
    return this.getForPerson(personId, id, l);
  }

  async unregister(user: AuthUser, personId: string, id: string, l: Locale) {
    const promoted = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const { e } = await this.loadVisible(personId, id, tx);
      const mine = e.registrations.find((r) => r.personId === personId);
      if (!mine) return [];
      if (!canUnregister(e, this.clock.now()))
        throw new ConflictException({
          title: 'This event has started or was cancelled',
          code: 'event_locked',
        });
      await tx.eventRegistration.delete({ where: { id: mine.id } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'event.unregister',
          entity: 'event',
          entityId: id,
          before: { status: mine.status },
        },
        tx,
      );
      return this.promote(tx, id);
    });
    await this.notifyPromoted(id, promoted);
    return this.getForPerson(personId, id, l);
  }

  /** Moves people up from the waiting list while there are places, first registered first. */
  private async promote(tx: Tx, id: string): Promise<string[]> {
    const e = await tx.event.findUniqueOrThrow({ where: { id }, include: eventInclude });
    if (e.cancelledAt || !canUnregister(e, this.clock.now())) return [];
    const going = e.registrations.filter((r) => r.status === 'going').length;
    const waiting = e.registrations.filter((r) => r.status === 'waitlist');
    const moving = waiting.slice(0, promotionCount(e.capacity, going, waiting.length));
    if (!moving.length) return [];
    await tx.eventRegistration.updateMany({
      where: { id: { in: moving.map((r) => r.id) } },
      data: { status: 'going' },
    });
    return moving.map((r) => r.personId);
  }

  private async notifyPromoted(id: string, personIds: string[]) {
    if (!personIds.length) return;
    const e = await this.prisma.event.findUniqueOrThrow({ where: { id } });
    const people = await this.prisma.person.findMany({ where: { id: { in: personIds } } });
    for (const p of people)
      await this.notifications.notify(p.userId, 'event_update', {
        fr: {
          title: 'Une place s’est libérée',
          body: `Vous êtes inscrit(e) à « ${e.titleFr} ».`,
        },
        en: {
          title: 'A place opened up',
          body: `You are now registered for “${e.titleEn || e.titleFr}”.`,
        },
        link: `/events/${id}`,
      });
  }

  // ───── Staff ─────

  async listAdmin(when: 'upcoming' | 'past', l: Locale) {
    const rows = await this.prisma.event.findMany({
      where: this.whenWhere(when),
      include: eventInclude,
      orderBy: { startsAt: when === 'past' ? 'desc' : 'asc' },
      take: 200,
    });
    return Promise.all(rows.map((e) => this.adminView(e, l)));
  }

  async getAdmin(id: string, l: Locale) {
    const e = await this.prisma.event.findUnique({ where: { id }, include: eventInclude });
    if (!e) throw notFound('Event');
    const people = await this.prisma.person.findMany({
      where: { id: { in: e.registrations.map((r) => r.personId) } },
    });
    const byId = new Map(people.map((p) => [p.id, p]));
    return {
      ...(await this.adminView(e, l)),
      attendees: e.registrations.map((r) => {
        const p = byId.get(r.personId)!;
        return {
          personId: p.id,
          name: fullName(p),
          entity: p.entity,
          team: p.team,
          status: r.status,
          registeredAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  private data(input: EventInput) {
    return {
      category: input.category,
      titleFr: input.titleFr,
      titleEn: input.titleEn || null,
      descriptionFr: input.descriptionFr || null,
      descriptionEn: input.descriptionEn || null,
      entity: input.entity,
      startsAt: new Date(input.startsAt),
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      locationLabel: input.locationLabel,
      address: input.address || null,
      capacity: input.capacity ?? null,
      registrationClosesAt: input.registrationClosesAt
        ? new Date(input.registrationClosesAt)
        : null,
      photoFileId: input.photoFileId ?? null,
    };
  }

  async create(user: AuthUser, input: CreateEventInput, l: Locale, ip: string | null) {
    if (new Date(input.startsAt).getTime() <= this.clock.now().getTime())
      throw new BadRequestException({
        title: 'The event must start in the future',
        code: 'validation_failed',
        errors: [{ path: 'startsAt', message: 'The event must start in the future' }],
      });
    if (input.photoFileId) await this.files.confirm(input.photoFileId, user.userId, IMAGE_MIMES);
    const { announce, ...fields } = input;
    const e = await this.prisma.$transaction(async (tx) => {
      const created = await tx.event.create({
        data: { ...this.data(fields), createdById: user.userId },
      });
      if (announce)
        await tx.post.create({
          data: {
            kind: 'announcement',
            authorId: user.userId,
            title: created.titleFr,
            body: created.descriptionFr ?? created.titleFr,
            photoFileId: created.photoFileId,
            eventId: created.id,
            publishedAt: this.clock.now(),
          },
        });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'event.create',
          entity: 'event',
          entityId: created.id,
          ip,
          after: { ...fields, descriptionFr: undefined, descriptionEn: undefined, announce },
        },
        tx,
      );
      return created;
    });
    return this.getAdmin(e.id, l);
  }

  async update(user: AuthUser, id: string, input: EventInput, l: Locale) {
    const before = await this.prisma.event.findUnique({ where: { id }, include: eventInclude });
    if (!before) throw notFound('Event');
    if (before.cancelledAt)
      throw new ConflictException({ title: 'This event was cancelled', code: 'event_cancelled' });
    if (input.photoFileId && input.photoFileId !== before.photoFileId)
      await this.files.confirm(input.photoFileId, user.userId, IMAGE_MIMES);
    const going = before.registrations.filter((r) => r.status === 'going').length;
    if (input.capacity != null && input.capacity < going)
      throw new ConflictException({
        title: `${going} people already have a place; the capacity cannot be lower`,
        code: 'event_capacity_below_registrations',
      });
    const data = this.data(input);
    const changed = WATCHED.filter((k) => {
      const a = before[k as keyof typeof before] as Date | string | null;
      const b = data[k as keyof typeof data] as Date | string | null;
      return (a instanceof Date ? a.getTime() : a) !== (b instanceof Date ? b.getTime() : b);
    });
    const promoted = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      await tx.event.update({ where: { id }, data });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'event.update',
          entity: 'event',
          entityId: id,
          before: {
            startsAt: before.startsAt,
            endsAt: before.endsAt,
            locationLabel: before.locationLabel,
            capacity: before.capacity,
            changed,
          },
          after: { ...input, descriptionFr: undefined, descriptionEn: undefined },
        },
        tx,
      );
      return this.promote(tx, id);
    });
    await this.notifyPromoted(id, promoted);
    if (changed.length) {
      const regs = before.registrations.filter((r) => !promoted.includes(r.personId));
      await this.notifyRegistered(
        id,
        regs.map((r) => r.personId),
        (t) => ({
          fr: { title: 'Événement modifié', body: `« ${t.fr} » : la date ou le lieu a changé.` },
          en: { title: 'Event updated', body: `“${t.en}”: the date or place has changed.` },
        }),
      );
    }
    return this.getAdmin(id, l);
  }

  async cancel(user: AuthUser, id: string, reason: string, l: Locale) {
    const e = await this.prisma.event.findUnique({ where: { id }, include: eventInclude });
    if (!e) throw notFound('Event');
    if (e.cancelledAt) return this.getAdmin(id, l);
    if (isPastEvent(e, this.clock.now()))
      throw new ConflictException({ title: 'This event is over', code: 'event_past' });
    await this.prisma.event.update({
      where: { id },
      data: { cancelledAt: this.clock.now(), cancelledById: user.userId, cancelReason: reason },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'event.cancel',
      entity: 'event',
      entityId: id,
      after: { registered: e.registrations.length },
    });
    await this.notifyRegistered(
      id,
      e.registrations.map((r) => r.personId),
      (t) => ({
        fr: { title: 'Événement annulé', body: `« ${t.fr} » est annulé. ${reason}` },
        en: { title: 'Event cancelled', body: `“${t.en}” is cancelled. ${reason}` },
      }),
    );
    return this.getAdmin(id, l);
  }

  private async notifyRegistered(
    id: string,
    personIds: string[],
    text: (title: { fr: string; en: string }) => {
      fr: { title: string; body: string };
      en: { title: string; body: string };
    },
  ) {
    if (!personIds.length) return;
    const e = await this.prisma.event.findUniqueOrThrow({ where: { id } });
    const content = {
      ...text({ fr: e.titleFr, en: e.titleEn || e.titleFr }),
      link: `/events/${id}`,
    };
    const people = await this.prisma.person.findMany({ where: { id: { in: personIds } } });
    for (const p of people) await this.notifications.notify(p.userId, 'event_update', content);
  }
}
