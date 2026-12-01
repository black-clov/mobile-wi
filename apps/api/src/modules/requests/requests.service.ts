import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma, RequestStatus } from '@prisma/client';
import type { CreateRequestInput, RequestCategory } from '@wirky/shared';
import { randomInt } from 'node:crypto';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { dbDate, fullName, isoOrNull, notFound } from '../../common/util';
import { FilesService } from '../documents/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AttestationService, type AttestationGap } from './attestation.service';

type Locale = 'fr' | 'en';

const requestInclude = {
  type: true,
  person: true,
  assignee: { include: { staffProfile: true } },
} satisfies Prisma.RequestInclude;
type RequestRow = Prisma.RequestGetPayload<{ include: typeof requestInclude }>;
type TypeRow = RequestRow['type'];

const GAP_TEXT: Record<AttestationGap, Record<Locale, string>> = {
  job_title: { fr: 'intitulé de poste', en: 'job title' },
  hire_date: { fr: 'date d’embauche', en: 'hire date' },
  not_started: { fr: 'arrivée pas encore effective', en: 'not started yet' },
  company_details: { fr: 'coordonnées légales de l’entité', en: 'company legal details' },
};

const isHrAdmin = (user: AuthUser) => hasRole(user, 'hr', 'super_admin');
const label = (t: TypeRow, l: Locale) => (l === 'fr' ? t.labelFr : t.labelEn);
const steps = (t: TypeRow, l: Locale) => (l === 'fr' ? t.stepsFr : t.stepsEn);

/**
 * Step 2 · requests (screens 5–7): a catalogue in three areas (RH, Administration, IT), instant
 * attestations, and requests tracked step by step. Salary topics stay with Finance outside the app. People only see their own requests;
 * staff see what their role handles plus the people they follow (others answer 404).
 */
@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly attestation: AttestationService,
    private readonly clock: Clock,
  ) {}

  // ───── Views ─────

  typeView(t: TypeRow, l: Locale) {
    return {
      id: t.id,
      code: t.code,
      category: t.category,
      label: label(t, l),
      description: (l === 'fr' ? t.descriptionFr : t.descriptionEn) ?? null,
      instantDocument: t.instantDocument,
      askDate: t.askDate,
      popular: t.popular,
      steps: steps(t, l),
    };
  }

  private view(r: RequestRow, l: Locale) {
    return {
      id: r.id,
      reference: r.reference,
      type: {
        id: r.type.id,
        code: r.type.code,
        category: r.type.category,
        label: label(r.type, l),
      },
      status: r.status,
      step: r.step,
      steps: steps(r.type, l),
      details: r.details,
      date: isoOrNull(r.date),
      docLocale: r.docLocale,
      hasDocument: !!r.fileId,
      person: { id: r.person.id, name: fullName(r.person) },
      assignee: r.assignee
        ? {
            userId: r.assignee.id,
            name: fullName(r.assignee.staffProfile) || r.assignee.email,
          }
        : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      closedAt: r.closedAt?.toISOString() ?? null,
    };
  }

  private async detail(r: RequestRow, l: Locale) {
    const events = await this.prisma.requestEvent.findMany({
      where: { requestId: r.id },
      include: { actor: { include: { staffProfile: true, person: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return {
      ...this.view(r, l),
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        step: e.step,
        note: e.note,
        createdAt: e.createdAt.toISOString(),
        actor: e.actor
          ? {
              name: fullName(e.actor.staffProfile ?? e.actor.person) || e.actor.email,
              staff: !!e.actor.staffProfile,
            }
          : null,
      })),
    };
  }

  // ───── Catalogue ─────

  async catalogue(l: Locale) {
    const types = await this.prisma.requestType.findMany({
      where: { active: true },
      orderBy: [{ category: 'asc' }, { position: 'asc' }],
    });
    return types.map((t) => this.typeView(t, l));
  }

  async adminTypes(l: Locale) {
    const types = await this.prisma.requestType.findMany({
      orderBy: [{ category: 'asc' }, { position: 'asc' }],
    });
    return types.map((t) => ({
      ...this.typeView(t, l),
      labelFr: t.labelFr,
      labelEn: t.labelEn,
      descriptionFr: t.descriptionFr,
      descriptionEn: t.descriptionEn,
      handlerRole: t.handlerRole,
      active: t.active,
    }));
  }

  async updateType(
    user: AuthUser,
    id: string,
    input: Partial<
      Pick<
        TypeRow,
        | 'labelFr'
        | 'labelEn'
        | 'descriptionFr'
        | 'descriptionEn'
        | 'instantDocument'
        | 'popular'
        | 'active'
      >
    >,
    l: Locale,
  ) {
    const before = await this.prisma.requestType.findUnique({ where: { id } });
    if (!before) throw notFound('Request type');
    const after = await this.prisma.requestType.update({ where: { id }, data: input });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'request_type.update',
      entity: 'request_type',
      entityId: id,
      before,
      after,
    });
    return (await this.adminTypes(l)).find((t) => t.id === id)!;
  }

  // ───── Person side ─────

  async mine(personId: string, l: Locale) {
    const rows = await this.prisma.request.findMany({
      where: { personId },
      include: requestInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => this.view(r, l));
  }

  private async loadOwn(personId: string, id: string) {
    const r = await this.prisma.request.findUnique({ where: { id }, include: requestInclude });
    if (!r || r.personId !== personId) throw notFound('Request');
    return r;
  }

  async getOwn(personId: string, id: string, l: Locale) {
    return this.detail(await this.loadOwn(personId, id), l);
  }

  private async newReference(): Promise<string> {
    // Local calendar month (WIRKY time zone), e.g. D-2612-0042.
    const today = this.clock.today();
    const yymm = `${today.slice(2, 4)}${today.slice(5, 7)}`;
    for (;;) {
      const ref = `D-${yymm}-${String(randomInt(0, 10_000)).padStart(4, '0')}`;
      if (!(await this.prisma.request.findUnique({ where: { reference: ref } }))) return ref;
    }
  }

  async create(user: AuthUser, personId: string, input: CreateRequestInput, l: Locale) {
    const type = await this.prisma.requestType.findUnique({ where: { id: input.typeId } });
    if (!type || !type.active) throw notFound('Request type');
    const errors: { field: string; message: string }[] = [];
    if (type.askDate && !input.date) errors.push({ field: 'date', message: 'Required' });
    if (errors.length)
      throw new BadRequestException({
        title: 'Some information is missing',
        code: 'validation_failed',
        errors,
      });
    const person = await this.prisma.person.findUniqueOrThrow({ where: { id: personId } });

    const reference = await this.newReference();
    const r = await this.prisma.request.create({
      data: {
        reference,
        personId,
        typeId: type.id,
        details: input.details || null,
        date: type.askDate && input.date ? dbDate(input.date) : null,
        docLocale: input.docLocale,
        events: { create: { kind: 'created', step: 0, actorId: user.userId } },
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'request.create',
      entity: 'request',
      entityId: r.id,
      after: { reference, type: type.code },
    });

    if (type.instantDocument) {
      const result = await this.attestation.generate({
        person,
        reference,
        locale: input.docLocale,
      });
      if ('fileId' in result) {
        await this.close(r.id, type, 'done', null, result.fileId);
        return this.getOwn(personId, r.id, l);
      }
      // Not possible automatically: HR completes the record and issues it.
      await this.prisma.requestEvent.create({
        data: {
          requestId: r.id,
          kind: 'comment',
          note: result.gaps.map((g) => GAP_TEXT[g][l]).join(', '),
        },
      });
    }
    await this.notifyHandlers(r.id);
    return this.getOwn(personId, r.id, l);
  }

  async commentAsPerson(user: AuthUser, personId: string, id: string, body: string, l: Locale) {
    const r = await this.loadOwn(personId, id);
    await this.prisma.requestEvent.create({
      data: { requestId: id, actorId: user.userId, kind: 'comment', note: body },
    });
    const to = r.assigneeId ?? r.person.hrContactId;
    if (to)
      await this.notifications.notify(to, 'request_new', {
        fr: { title: `Message sur ${r.reference}`, body: body.slice(0, 120) },
        en: { title: `Message on ${r.reference}`, body: body.slice(0, 120) },
        link: `/requests/${id}`,
      });
    return this.getOwn(personId, id, l);
  }

  async cancel(user: AuthUser, personId: string, id: string, l: Locale) {
    const r = await this.loadOwn(personId, id);
    if (r.status !== 'open')
      throw new BadRequestException({
        title: 'Only open requests can be cancelled',
        code: 'request_closed',
      });
    await this.prisma.request.update({
      where: { id },
      data: { status: 'cancelled', closedAt: this.clock.now() },
    });
    await this.prisma.requestEvent.create({
      data: { requestId: id, actorId: user.userId, kind: 'cancelled' },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'request.cancel',
      entity: 'request',
      entityId: id,
    });
    return this.getOwn(personId, id, l);
  }

  async ownDocumentUrl(personId: string, id: string) {
    return this.documentUrl(await this.loadOwn(personId, id));
  }

  // ───── Staff side ─────

  /** Staff record-level scope: HR admins see all; others what their role handles and the people they follow. */
  private scope(user: AuthUser): Prisma.RequestWhereInput {
    if (isHrAdmin(user)) return {};
    return {
      OR: [{ type: { handlerRole: { in: user.roles } } }, { person: { hrContactId: user.userId } }],
    };
  }

  async list(
    user: AuthUser,
    q: { status?: RequestStatus; category?: RequestCategory; mine?: boolean },
    l: Locale,
  ) {
    const rows = await this.prisma.request.findMany({
      where: {
        AND: [
          this.scope(user),
          q.status ? { status: q.status } : {},
          q.category ? { type: { category: q.category } } : {},
          q.mine ? { assigneeId: user.userId } : {},
        ],
      },
      include: requestInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });
    const openCount = await this.prisma.request.count({
      where: { AND: [this.scope(user), { status: 'open' }] },
    });
    return { data: rows.map((r) => this.view(r, l)), openCount };
  }

  private async loadForStaff(user: AuthUser, id: string) {
    const r = await this.prisma.request.findFirst({
      where: { AND: [{ id }, this.scope(user)] },
      include: requestInclude,
    });
    if (!r) throw notFound('Request');
    return r;
  }

  async getForStaff(user: AuthUser, id: string, l: Locale) {
    const r = await this.loadForStaff(user, id);
    const { gaps } = r.type.instantDocument
      ? await this.attestation.gaps(r.person)
      : { gaps: [] as AttestationGap[] };
    return { ...(await this.detail(r, l)), attestationGaps: gaps };
  }

  private requireOpen(r: RequestRow) {
    if (r.status !== 'open')
      throw new BadRequestException({ title: 'This request is closed', code: 'request_closed' });
  }

  async advance(user: AuthUser, id: string, note: string | undefined, l: Locale) {
    const r = await this.loadForStaff(user, id);
    this.requireOpen(r);
    const next = r.step + 1;
    const last = r.type.stepsFr.length - 1;
    if (next >= last) {
      await this.close(id, r.type, 'done', user.userId, undefined, note);
    } else {
      await this.prisma.request.update({
        where: { id },
        data: { step: next, assigneeId: r.assigneeId ?? user.userId },
      });
      await this.prisma.requestEvent.create({
        data: { requestId: id, actorId: user.userId, kind: 'step', step: next, note: note ?? null },
      });
      await this.notifyPerson(r, {
        fr: `${r.type.labelFr} · ${r.type.stepsFr[next]}`,
        en: `${r.type.labelEn} · ${r.type.stepsEn[next]}`,
      });
    }
    await this.staffAudit(user, 'request.advance', id, { step: next });
    return this.getForStaff(user, id, l);
  }

  async reject(user: AuthUser, id: string, reason: string, l: Locale) {
    const r = await this.loadForStaff(user, id);
    this.requireOpen(r);
    await this.close(id, r.type, 'rejected', user.userId, undefined, reason);
    await this.staffAudit(user, 'request.reject', id);
    return this.getForStaff(user, id, l);
  }

  async assign(user: AuthUser, id: string, assigneeId: string | null, l: Locale) {
    await this.loadForStaff(user, id);
    if (assigneeId) {
      const staff = await this.prisma.user.findFirst({
        where: { id: assigneeId, isActive: true, staffProfile: { isNot: null } },
        include: { staffProfile: true },
      });
      if (!staff) throw notFound('Staff member');
      await this.prisma.requestEvent.create({
        data: {
          requestId: id,
          actorId: user.userId,
          kind: 'assigned',
          note: fullName(staff.staffProfile),
        },
      });
    }
    await this.prisma.request.update({ where: { id }, data: { assigneeId } });
    await this.staffAudit(user, 'request.assign', id, { assigneeId });
    return this.getForStaff(user, id, l);
  }

  async commentAsStaff(user: AuthUser, id: string, body: string, l: Locale) {
    const r = await this.loadForStaff(user, id);
    await this.prisma.requestEvent.create({
      data: { requestId: id, actorId: user.userId, kind: 'comment', note: body },
    });
    await this.notifyPerson(r, { fr: body.slice(0, 120), en: body.slice(0, 120) });
    return this.getForStaff(user, id, l);
  }

  /** Staff attach the document asked for (PDF or image), e.g. a salary certificate. */
  async attach(user: AuthUser, id: string, fileId: string, l: Locale) {
    const r = await this.loadForStaff(user, id);
    await this.files.confirm(fileId, user.userId, ['application/pdf', 'image/jpeg', 'image/png']);
    await this.prisma.request.update({ where: { id }, data: { fileId } });
    await this.prisma.requestEvent.create({
      data: { requestId: id, actorId: user.userId, kind: 'document' },
    });
    await this.notifyPerson(r, {
      fr: `${r.type.labelFr} · document disponible`,
      en: `${r.type.labelEn} · document available`,
    });
    await this.staffAudit(user, 'request.attach', id, { fileId });
    return this.getForStaff(user, id, l);
  }

  /** Issues the attestation once HR has completed the record (hire date, job title…). */
  async generate(user: AuthUser, id: string, l: Locale) {
    const r = await this.loadForStaff(user, id);
    this.requireOpen(r);
    if (!r.type.instantDocument)
      throw new BadRequestException({
        title: 'This request type has no automatic document',
        code: 'not_generated',
      });
    const result = await this.attestation.generate({
      person: r.person,
      reference: r.reference,
      locale: r.docLocale,
    });
    if ('gaps' in result)
      throw new BadRequestException({
        title: 'The attestation cannot be generated yet',
        code: 'attestation_incomplete',
        detail: result.gaps.map((g) => GAP_TEXT[g][l]).join(', '),
        errors: result.gaps.map((g) => ({ field: g, message: GAP_TEXT[g][l] })),
      });
    await this.close(id, r.type, 'done', user.userId, result.fileId);
    await this.staffAudit(user, 'request.generate', id);
    return this.getForStaff(user, id, l);
  }

  async staffDocumentUrl(user: AuthUser, id: string) {
    return this.documentUrl(await this.loadForStaff(user, id));
  }

  // ───── Attestation settings (legal details per entity) ─────

  async settings() {
    return this.prisma.attestationSettings.findMany({ orderBy: { entity: 'asc' } });
  }

  async saveSettings(
    user: AuthUser,
    entity: 'WIRKY_MA' | 'WIRKY_PT',
    input: {
      legalName: string;
      address: string;
      city: string;
      registration?: string | null;
      signatoryName: string;
      signatoryTitle: string;
    },
  ) {
    const before = await this.prisma.attestationSettings.findUnique({ where: { entity } });
    const data = { ...input, registration: input.registration ?? null };
    const after = await this.prisma.attestationSettings.upsert({
      where: { entity },
      create: { entity, ...data },
      update: data,
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'attestation_settings.save',
      entity: 'attestation_settings',
      entityId: after.id,
      before,
      after,
    });
    return after;
  }

  // ───── Shared ─────

  private async documentUrl(r: RequestRow) {
    if (!r.fileId) throw notFound('Document');
    const file = await this.prisma.file.findUniqueOrThrow({ where: { id: r.fileId } });
    return { url: await this.storage.presignGet(file.storageKey, file.originalName) };
  }

  private async close(
    id: string,
    type: TypeRow,
    status: 'done' | 'rejected',
    actorId: string | null,
    fileId?: string,
    note?: string,
  ) {
    const now = this.clock.now();
    const r = await this.prisma.request.update({
      where: { id },
      data: {
        status,
        closedAt: now,
        ...(status === 'done' ? { step: type.stepsFr.length - 1 } : {}),
        ...(fileId ? { fileId } : {}),
      },
      include: requestInclude,
    });
    if (fileId)
      await this.prisma.requestEvent.create({ data: { requestId: id, actorId, kind: 'document' } });
    await this.prisma.requestEvent.create({
      data: {
        requestId: id,
        actorId,
        kind: status,
        step: status === 'done' ? type.stepsFr.length - 1 : null,
        note: note ?? null,
      },
    });
    if (actorId || status === 'rejected') {
      await this.notifyPerson(
        r,
        status === 'done'
          ? { fr: `${type.labelFr} · terminée`, en: `${type.labelEn} · done` }
          : { fr: `${type.labelFr} · refusée`, en: `${type.labelEn} · declined` },
      );
    }
  }

  private async notifyPerson(r: RequestRow, text: Record<Locale, string>) {
    await this.notifications.notify(r.person.userId, 'request_update', {
      fr: { title: `Votre demande ${r.reference}`, body: text.fr },
      en: { title: `Your request ${r.reference}`, body: text.en },
      link: `/requests/${r.id}`,
    });
  }

  /** New request: the HR contact for HR requests, otherwise everyone holding the handler role. */
  private async notifyHandlers(id: string) {
    const r = await this.prisma.request.findUniqueOrThrow({
      where: { id },
      include: requestInclude,
    });
    const content = {
      fr: {
        title: `Nouvelle demande · ${r.type.labelFr}`,
        body: `${fullName(r.person)} · ${r.reference}`,
      },
      en: {
        title: `New request · ${r.type.labelEn}`,
        body: `${fullName(r.person)} · ${r.reference}`,
      },
      link: `/requests/${r.id}`,
    };
    if (r.type.category === 'hr' && r.person.hrContactId) {
      await this.notifications.notify(r.person.hrContactId, 'request_new', content);
      return;
    }
    const role = r.type.handlerRole as 'hr' | 'super_admin';
    await this.notifications.notifyRoles([role], 'request_new', content);
  }

  private async staffAudit(user: AuthUser, action: string, id: string, after?: object) {
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action,
      entity: 'request',
      entityId: id,
      after,
    });
  }
}
