import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  eventVisibleTo,
  formatTicket,
  replayDraw,
  TIMEZONE_BY_ENTITY,
  TOMBOLA_ELIGIBLE_STATUSES,
  tombolaStatus,
  type TombolaInput,
} from '@wirky/shared';
import { createHmac, randomBytes } from 'node:crypto';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { decrypt, encrypt, sha256 } from '../../common/crypto';
import { PrismaService } from '../../common/prisma.service';
import { fullName, notFound } from '../../common/util';
import { env } from '../../config/env';
import { NotificationsService } from '../notifications/notifications.service';

type Locale = 'fr' | 'en';
type Tx = Prisma.TransactionClient;

const tombolaInclude = {
  prizes: {
    orderBy: { position: 'asc' },
    include: { winner: { include: { person: true } } },
  },
  _count: { select: { entries: true } },
} satisfies Prisma.TombolaInclude;
type TombolaRow = Prisma.TombolaGetPayload<{ include: typeof tombolaInclude }>;

/** Collaborators see a tombola from its opening until 45 days after the draw. */
const SHOWN_AFTER_DRAW_MS = 45 * 86_400_000;

const conflict = (title: string, code: string) => new ConflictException({ title, code });

/**
 * Step 3 · tombola (screen 10, ADR 0014). Free, one ticket per collaborator (onboarding or active) of the
 * tombola's entity. HR draws the prizes in order; the draw is committed at the opening (SHA-256 of a secret
 * seed), cannot be run again (database triggers), and can be checked once the seed is revealed. Winners are
 * named in the feed only if they agree.
 */
@Injectable()
export class TombolaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  // ───── Views ─────

  private status(t: TombolaRow) {
    // The seed is revealed after the last prize, or earlier when there are fewer tickets than prizes.
    if (t.seedRevealed) return 'drawn' as const;
    return tombolaStatus(
      t,
      t.prizes.map((p) => ({ drawn: !!p.winnerEntryId })),
      this.clock.now(),
    );
  }

  private fairness(t: TombolaRow) {
    const frozen = !!t.ticketsFrozenAt;
    return {
      /** SHA-256 (hex) of the 32 seed bytes, published at the opening. */
      commitment: t.seedCommitment,
      /** The seed (hex), revealed once every prize is drawn. */
      seed: t.seedRevealed,
      /** The tickets in the draw (ascending), frozen at the first draw. */
      tickets: frozen ? t.drawTickets : null,
    };
  }

  private base(t: TombolaRow, l: Locale, viewerZone: string) {
    return {
      id: t.id,
      title: (l === 'en' && t.titleEn) || t.titleFr,
      description: (l === 'en' && t.descriptionEn) || t.descriptionFr || null,
      entity: t.entity,
      entriesCloseAt: t.entriesCloseAt.toISOString(),
      drawAt: t.drawAt.toISOString(),
      timeZone: t.entity ? TIMEZONE_BY_ENTITY[t.entity] : viewerZone,
      status: this.status(t),
      participantCount: t._count.entries,
      winnersAnnounced: !!t.winnersAnnouncedAt,
      fairness: this.fairness(t),
    };
  }

  private personView(
    t: TombolaRow,
    personId: string,
    ticket: number | null,
    l: Locale,
    zone: string,
  ) {
    const base = this.base(t, l, zone);
    return {
      ...base,
      myTicket: ticket,
      myTicketLabel: ticket === null ? null : formatTicket(ticket),
      canEnter: ticket === null && base.status === 'open',
      prizes: t.prizes.map((p) => {
        const mine = p.winner?.personId === personId;
        return {
          id: p.id,
          position: p.position,
          label: (l === 'en' && p.labelEn) || p.labelFr,
          drawn: !!p.winner,
          winningTicket: p.winner?.ticketNumber ?? null,
          /** Named only when the winner agreed. */
          winnerName: p.winner && p.announceConsent ? fullName(p.winner.person) : null,
          mine,
          myConsent: mine ? p.announceConsent : null,
        };
      }),
    };
  }

  private adminView(t: TombolaRow, l: Locale) {
    return {
      ...this.base(t, l, env().DEFAULT_TIMEZONE),
      titleFr: t.titleFr,
      titleEn: t.titleEn,
      descriptionFr: t.descriptionFr,
      descriptionEn: t.descriptionEn,
      openedAt: t.openedAt?.toISOString() ?? null,
      prizes: t.prizes.map((p) => ({
        id: p.id,
        position: p.position,
        label: (l === 'en' && p.labelEn) || p.labelFr,
        labelFr: p.labelFr,
        labelEn: p.labelEn,
        drawnAt: p.drawnAt?.toISOString() ?? null,
        winner: p.winner
          ? {
              personId: p.winner.personId,
              name: fullName(p.winner.person),
              ticket: p.winner.ticketNumber,
              consent: p.announceConsent,
            }
          : null,
      })),
    };
  }

  // ───── Collaborators ─────

  private async viewer(personId: string) {
    const p = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!p || p.deletedAt) throw notFound('Person');
    return { person: p, zone: TIMEZONE_BY_ENTITY[p.entity] };
  }

  private async myTicket(tombolaId: string, personId: string, tx: Tx = this.prisma) {
    const e = await tx.tombolaEntry.findUnique({
      where: { tombolaId_personId: { tombolaId, personId } },
    });
    return e?.ticketNumber ?? null;
  }

  /** The tombola shown on screen 10, or null when there is none for this person. */
  async current(personId: string, l: Locale) {
    const { person, zone } = await this.viewer(personId);
    if (!TOMBOLA_ELIGIBLE_STATUSES.includes(person.status)) return null;
    const since = new Date(this.clock.now().getTime() - SHOWN_AFTER_DRAW_MS);
    const t = await this.prisma.tombola.findFirst({
      where: {
        openedAt: { not: null },
        drawAt: { gte: since },
        OR: [{ entity: null }, { entity: person.entity }],
      },
      include: tombolaInclude,
      orderBy: { drawAt: 'asc' },
    });
    if (!t) return null;
    return this.personView(t, personId, await this.myTicket(t.id, personId), l, zone);
  }

  private async loadForPerson(personId: string, id: string, tx: Tx = this.prisma) {
    const { person, zone } = await this.viewer(personId);
    const t = await tx.tombola.findUnique({ where: { id }, include: tombolaInclude });
    if (!t || !t.openedAt || !eventVisibleTo(t.entity, person.entity)) throw notFound('Tombola');
    return { t, person, zone };
  }

  private lock(tx: Tx, id: string) {
    return tx.$queryRaw`SELECT id FROM tombolas WHERE id = ${id}::uuid FOR UPDATE`;
  }

  /** Takes part (once; sending it again keeps the same ticket). */
  async enter(user: AuthUser, personId: string, id: string, l: Locale) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const { t, person } = await this.loadForPerson(personId, id, tx);
      if ((await this.myTicket(id, personId, tx)) !== null) return;
      if (!TOMBOLA_ELIGIBLE_STATUSES.includes(person.status))
        throw conflict('Only current collaborators can take part', 'tombola_not_eligible');
      if (this.status(t) !== 'open') throw conflict('Entries are closed', 'tombola_closed');
      const last = await tx.tombolaEntry.aggregate({
        where: { tombolaId: id },
        _max: { ticketNumber: true },
      });
      const ticketNumber = (last._max.ticketNumber ?? 0) + 1;
      await tx.tombolaEntry.create({ data: { tombolaId: id, personId, ticketNumber } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'tombola.enter',
          entity: 'tombola',
          entityId: id,
          after: { ticketNumber },
        },
        tx,
      );
    });
    return this.getForPerson(personId, id, l);
  }

  async getForPerson(personId: string, id: string, l: Locale) {
    const { t, zone } = await this.loadForPerson(personId, id);
    return this.personView(t, personId, await this.myTicket(id, personId), l, zone);
  }

  /** The winner says whether they may be named in the feed (until the results are published). */
  async consent(
    user: AuthUser,
    personId: string,
    id: string,
    prizeId: string,
    announce: boolean,
    l: Locale,
  ) {
    const { t } = await this.loadForPerson(personId, id);
    const prize = t.prizes.find((p) => p.id === prizeId);
    if (!prize || prize.winner?.personId !== personId) throw notFound('Prize');
    if (t.winnersAnnouncedAt)
      throw conflict('The results are already published', 'tombola_announced');
    await this.prisma.tombolaPrize.update({
      where: { id: prizeId },
      data: { announceConsent: announce, consentAt: this.clock.now() },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'tombola.consent',
      entity: 'tombola',
      entityId: id,
      after: { prizeId, announce },
    });
    return this.getForPerson(personId, id, l);
  }

  // ───── Staff ─────

  async listAdmin(l: Locale) {
    const rows = await this.prisma.tombola.findMany({
      include: tombolaInclude,
      orderBy: { drawAt: 'desc' },
      take: 50,
    });
    return rows.map((t) => this.adminView(t, l));
  }

  private async load(id: string, tx: Tx = this.prisma) {
    const t = await tx.tombola.findUnique({ where: { id }, include: tombolaInclude });
    if (!t) throw notFound('Tombola');
    return t;
  }

  async getAdmin(id: string, l: Locale) {
    return this.adminView(await this.load(id), l);
  }

  private fields(input: TombolaInput) {
    return {
      titleFr: input.titleFr,
      titleEn: input.titleEn || null,
      descriptionFr: input.descriptionFr || null,
      descriptionEn: input.descriptionEn || null,
      entity: input.entity,
      entriesCloseAt: new Date(input.entriesCloseAt),
      drawAt: new Date(input.drawAt),
    };
  }

  private prizes(input: TombolaInput) {
    return input.prizes.map((p, i) => ({
      position: i + 1,
      labelFr: p.labelFr,
      labelEn: p.labelEn || null,
    }));
  }

  private futureClose(input: TombolaInput) {
    if (new Date(input.entriesCloseAt).getTime() <= this.clock.now().getTime())
      throw new BadRequestException({
        title: 'Entries must close in the future',
        code: 'validation_failed',
        errors: [{ path: 'entriesCloseAt', message: 'Entries must close in the future' }],
      });
  }

  async create(user: AuthUser, input: TombolaInput, l: Locale) {
    this.futureClose(input);
    const t = await this.prisma.tombola.create({
      data: {
        ...this.fields(input),
        createdById: user.userId,
        prizes: { create: this.prizes(input) },
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'tombola.create',
      entity: 'tombola',
      entityId: t.id,
      after: { titleFr: input.titleFr, prizes: input.prizes.length, entity: input.entity },
    });
    return this.getAdmin(t.id, l);
  }

  /** Editable until entries close; the entity is fixed once it is open. */
  async update(user: AuthUser, id: string, input: TombolaInput, l: Locale) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const t = await this.load(id, tx);
      const status = this.status(t);
      if (status !== 'draft' && status !== 'open')
        throw conflict('Entries are closed: the tombola can no longer change', 'tombola_closed');
      if (t.openedAt && input.entity !== t.entity)
        throw conflict('Who can take part cannot change once open', 'tombola_entity_locked');
      this.futureClose(input);
      await tx.tombolaPrize.deleteMany({ where: { tombolaId: id } });
      await tx.tombola.update({
        where: { id },
        data: { ...this.fields(input), prizes: { create: this.prizes(input) } },
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'tombola.update',
          entity: 'tombola',
          entityId: id,
          after: { prizes: input.prizes.length, entriesCloseAt: input.entriesCloseAt },
        },
        tx,
      );
    });
    return this.getAdmin(id, l);
  }

  async remove(user: AuthUser, id: string) {
    const t = await this.load(id);
    if (t.openedAt) throw conflict('An opened tombola cannot be deleted', 'tombola_opened');
    await this.prisma.tombola.delete({ where: { id } });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'tombola.delete',
      entity: 'tombola',
      entityId: id,
    });
    return { id, deleted: true };
  }

  /** Opens entries and commits to the draw: the seed's SHA-256 is published, the seed stays encrypted. */
  async open(user: AuthUser, id: string, announce: boolean, l: Locale) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const t = await this.load(id, tx);
      if (t.openedAt) return;
      if (t.entriesCloseAt.getTime() <= this.clock.now().getTime())
        throw conflict('Entries must close in the future', 'tombola_dates_past');
      const seed = randomBytes(32);
      await tx.tombola.update({
        where: { id },
        data: {
          openedAt: this.clock.now(),
          seedCommitment: sha256(seed),
          seedCipher: encrypt(seed.toString('hex')),
        },
      });
      if (announce)
        await tx.post.create({
          data: {
            kind: 'announcement',
            authorId: user.userId,
            title: t.titleFr,
            body:
              t.descriptionFr ??
              'Gratuite pour tous les collaborateurs. Participez depuis l’app WIRKY Connect.',
            tombolaId: id,
            publishedAt: this.clock.now(),
          },
        });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'tombola.open',
          entity: 'tombola',
          entityId: id,
          after: { announce },
        },
        tx,
      );
    });
    return this.getAdmin(id, l);
  }

  /**
   * Draws the next prize (in order). The first draw freezes the eligible tickets; the last one reveals the
   * seed. The winner is computed from the committed seed, so drawing again cannot change anyone's luck.
   */
  async drawNext(user: AuthUser, id: string, l: Locale) {
    const won = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      let t = await this.load(id, tx);
      const status = this.status(t);
      if (status === 'draft' || status === 'open')
        throw conflict('Entries are still open', 'tombola_not_closed');
      if (status === 'drawn') throw conflict('Every prize is already drawn', 'tombola_drawn');
      const now = this.clock.now();
      if (!t.ticketsFrozenAt) {
        const entries = await tx.tombolaEntry.findMany({
          where: { tombolaId: id },
          include: { person: true },
        });
        const tickets = entries
          .filter((e) => !e.person.deletedAt && TOMBOLA_ELIGIBLE_STATUSES.includes(e.person.status))
          .map((e) => e.ticketNumber)
          .sort((a, b) => a - b);
        if (!tickets.length) throw conflict('Nobody takes part', 'tombola_no_tickets');
        await tx.tombola.update({
          where: { id },
          data: { drawTickets: tickets, ticketsFrozenAt: now },
        });
        t = await this.load(id, tx);
      }
      const prize = t.prizes.find((p) => !p.winnerEntryId)!;
      const seed = decrypt(t.seedCipher!);
      const key = Buffer.from(seed, 'hex');
      const order = replayDraw(t.drawTickets, prize.position, (m) =>
        createHmac('sha256', key).update(m).digest('hex'),
      );
      // Earlier prizes must match the replay (they always do, unless the data was tampered with).
      for (const p of t.prizes.filter((x) => x.winner))
        if (order[p.position - 1] !== p.winner!.ticketNumber)
          throw new InternalServerErrorException({ title: 'The draw does not replay' });
      const ticket = order[prize.position - 1];
      if (ticket === undefined)
        throw conflict('There are more prizes than tickets', 'tombola_no_tickets_left');
      const entry = await tx.tombolaEntry.findUniqueOrThrow({
        where: { tombolaId_ticketNumber: { tombolaId: id, ticketNumber: ticket } },
        include: { person: true },
      });
      await tx.tombolaPrize.update({
        where: { id: prize.id },
        data: { winnerEntryId: entry.id, drawnAt: now, drawnById: user.userId },
      });
      const last = t.prizes.filter((p) => !p.winnerEntryId).length === 1;
      const lastTicket =
        t.drawTickets.length === t.prizes.filter((p) => p.winnerEntryId).length + 1;
      if (last || lastTicket)
        await tx.tombola.update({ where: { id }, data: { seedRevealed: seed } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'tombola.draw',
          entity: 'tombola',
          entityId: id,
          after: { position: prize.position, ticket },
        },
        tx,
      );
      return { userId: entry.person.userId, prize, title: t };
    });
    await this.notifications.notify(won.userId, 'tombola_win', {
      fr: {
        title: 'Vous avez gagné à la tombola !',
        body: `Lot n° ${won.prize.position} : ${won.prize.labelFr}. Dites-nous si nous pouvons l’annoncer.`,
      },
      en: {
        title: 'You won at the tombola!',
        body: `Prize ${won.prize.position}: ${won.prize.labelEn || won.prize.labelFr}. Tell us if we may announce it.`,
      },
      link: '/tombola',
    });
    return this.getAdmin(id, l);
  }

  /** Publishes the results in the feed, once: winners who agreed are named, the others shown by ticket. */
  async announceWinners(user: AuthUser, id: string, l: Locale) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const t = await this.load(id, tx);
      if (this.status(t) !== 'drawn') throw conflict('Draw every prize first', 'tombola_not_drawn');
      if (t.winnersAnnouncedAt)
        throw conflict('The results are already published', 'tombola_announced');
      const lines = t.prizes
        .filter((p) => p.winner)
        .map(
          (p) =>
            `${p.position}. ${p.labelFr} : ${
              p.announceConsent
                ? fullName(p.winner!.person)
                : `ticket n° ${formatTicket(p.winner!.ticketNumber)}`
            }`,
        );
      await tx.post.create({
        data: {
          kind: 'announcement',
          authorId: user.userId,
          title: `Résultats : ${t.titleFr}`,
          body: `Félicitations aux gagnants !\n${lines.join('\n')}`,
          tombolaId: id,
          publishedAt: this.clock.now(),
        },
      });
      await tx.tombola.update({ where: { id }, data: { winnersAnnouncedAt: this.clock.now() } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'tombola.announce',
          entity: 'tombola',
          entityId: id,
          after: { named: t.prizes.filter((p) => p.announceConsent).length },
        },
        tx,
      );
    });
    return this.getAdmin(id, l);
  }
}
