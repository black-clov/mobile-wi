import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import type { Assignment, Prisma } from '@prisma/client';
import {
  addWorkingDays,
  COUNTRY_BY_ENTITY,
  completenessIssues,
  daysWorked,
  lastWorkingDay,
  periodFor,
  TIMEZONE_BY_ENTITY,
  workingDays,
  type Entity,
  type UpdateTimesheetInput,
} from '@wirky/shared';
import { AnalyticsService } from '../../common/analytics.service';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { randomToken, sha256 } from '../../common/crypto';
import { MailService } from '../../common/mail.service';
import { PrismaService } from '../../common/prisma.service';
import { JobRegistry, QueueService } from '../../common/queue';
import { dbDate, formatPeriod, fullName, iso, isoOrNull, notFound } from '../../common/util';
import { env } from '../../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { HolidaysService } from './holidays.service';
import {
  isOverdue,
  timesheetInclude,
  toStaffView,
  toView,
  type TimesheetWithRelations,
} from './timesheet-view';

/** TS-06 / SE-06 */
const APPROVAL_TOKEN_TTL_MS = 14 * 24 * 3600 * 1000;
/** TS-08 */
const ESCALATION_WORKING_DAYS = 3;
/** TS-09: reminder time, local */
const REMINDER_HOUR = 14;

@Injectable()
export class TimesheetsService implements OnModuleInit {
  private readonly logger = new Logger(TimesheetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly holidays: HolidaysService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly analytics: AnalyticsService,
    private readonly queue: QueueService,
    private readonly registry: JobRegistry,
    private readonly clock: Clock,
    private readonly mail: MailService,
  ) {}

  onModuleInit(): void {
    this.registry.register('timesheets.create-periods', () => this.createCurrentPeriods());
    this.registry.register('timesheets.reminders', () => this.sendReminders());
    this.registry.register('timesheets.escalations', () => this.escalate());
  }

  // ───────────── Creation (TS-01, TS-03) ─────────────

  /** Creates (or returns) the timesheet of an assignment for the period containing `date`. */
  async ensureTimesheet(assignment: Assignment & { person: { entity: Entity } }, date: string) {
    const period = periodFor(date, assignment.timesheetFrequency);
    const existing = await this.prisma.timesheet.findUnique({
      where: {
        assignmentId_periodStart: {
          assignmentId: assignment.id,
          periodStart: dbDate(period.start),
        },
      },
    });
    if (existing) {
      if (existing.status === 'draft' || existing.status === 'rejected')
        await this.syncDays(existing.id, assignment);
      return existing;
    }
    const days = workingDays(period, iso(assignment.startDate), isoOrNull(assignment.endDate));
    const holidaySet = await this.holidays.set(
      COUNTRY_BY_ENTITY[assignment.person.entity],
      period.start,
      period.end,
    );
    try {
      return await this.prisma.timesheet.create({
        data: {
          assignmentId: assignment.id,
          periodStart: dbDate(period.start),
          periodEnd: dbDate(period.end),
          days: {
            create: days.map((d) =>
              holidaySet.has(d)
                ? { date: dbDate(d), value: 'off' as const, offReason: 'public_holiday' as const }
                : { date: dbDate(d) },
            ),
          },
        },
      });
    } catch (err) {
      // Concurrent creation: the unique index (assignment, period) guarantees a single timesheet.
      if ((err as { code?: string }).code === 'P2002') {
        return this.prisma.timesheet.findUniqueOrThrow({
          where: {
            assignmentId_periodStart: {
              assignmentId: assignment.id,
              periodStart: dbDate(period.start),
            },
          },
        });
      }
      throw err;
    }
  }

  /** Keeps the day rows of an editable timesheet in line with the assignment dates. */
  private async syncDays(
    timesheetId: string,
    assignment: Assignment & { person: { entity: Entity } },
  ) {
    const ts = await this.prisma.timesheet.findUniqueOrThrow({
      where: { id: timesheetId },
      include: { days: true },
    });
    const expected = new Set(
      workingDays(
        { start: iso(ts.periodStart), end: iso(ts.periodEnd) },
        iso(assignment.startDate),
        isoOrNull(assignment.endDate),
      ),
    );
    const present = new Set(ts.days.map((d) => iso(d.date)));
    const toRemove = ts.days.filter((d) => !expected.has(iso(d.date))).map((d) => d.id);
    const toAdd = [...expected].filter((d) => !present.has(d));
    if (!toRemove.length && !toAdd.length) return;
    const holidaySet = await this.holidays.set(
      COUNTRY_BY_ENTITY[assignment.person.entity],
      iso(ts.periodStart),
      iso(ts.periodEnd),
    );
    await this.prisma.$transaction([
      this.prisma.timesheetDay.deleteMany({ where: { id: { in: toRemove } } }),
      this.prisma.timesheetDay.createMany({
        data: toAdd.map((d) =>
          holidaySet.has(d)
            ? {
                timesheetId,
                date: dbDate(d),
                value: 'off' as const,
                offReason: 'public_holiday' as const,
              }
            : { timesheetId, date: dbDate(d) },
        ),
      }),
    ]);
  }

  /** Scheduled job: make sure every active assignment has its current-period timesheet. */
  async createCurrentPeriods(): Promise<{ created: number }> {
    const assignments = await this.prisma.assignment.findMany({
      where: { status: 'active' },
      include: { person: { select: { entity: true } } },
    });
    let created = 0;
    for (const a of assignments) {
      const today = this.clock.today(TIMEZONE_BY_ENTITY[a.person.entity]);
      if (
        iso(a.startDate) > today ||
        (a.endDate && iso(a.endDate) < periodFor(today, a.timesheetFrequency).start)
      )
        continue;
      const before = await this.prisma.timesheet.count({ where: { assignmentId: a.id } });
      await this.ensureTimesheet(a, today);
      if ((await this.prisma.timesheet.count({ where: { assignmentId: a.id } })) > before)
        created++;
    }
    return { created };
  }

  // ───────────── Consultant side (M3, M4) ─────────────

  private async load(id: string): Promise<TimesheetWithRelations | null> {
    return this.prisma.timesheet.findUnique({ where: { id }, include: timesheetInclude });
  }

  private async loadOwn(personId: string, id: string): Promise<TimesheetWithRelations> {
    const ts = await this.load(id);
    // Another person's timesheet is reported as "not found" (section 13).
    if (!ts || ts.assignment.personId !== personId) throw notFound('Timesheet');
    return ts;
  }

  private async viewFor(ts: TimesheetWithRelations, locale: 'fr' | 'en') {
    const holidays = await this.holidays.map(
      ts.assignment.person.entity,
      iso(ts.periodStart),
      iso(ts.periodEnd),
    );
    return toView(ts, holidays, locale);
  }

  /** GET /me/timesheets?period=: list (newest first); the current period is created on the fly. */
  async listForPerson(personId: string, locale: 'fr' | 'en', date?: string) {
    const active = await this.prisma.assignment.findFirst({
      where: { personId, status: 'active' },
      include: { person: { select: { entity: true } } },
    });
    let current: Awaited<ReturnType<TimesheetsService['viewFor']>> | null = null;
    if (active) {
      const target = date ?? this.clock.today(TIMEZONE_BY_ENTITY[active.person.entity]);
      const withinAssignment =
        target >= iso(active.startDate) && (!active.endDate || target <= iso(active.endDate));
      if (withinAssignment || date) {
        const created = await this.ensureTimesheet(
          active,
          withinAssignment ? target : iso(active.startDate),
        );
        current = await this.viewFor((await this.load(created.id))!, locale);
      }
    }
    const rows = await this.prisma.timesheet.findMany({
      where: { assignment: { personId } },
      include: timesheetInclude,
      orderBy: { periodStart: 'desc' },
      take: 60,
    });
    const history = rows.map((ts) => ({
      id: ts.id,
      periodStart: iso(ts.periodStart),
      periodEnd: iso(ts.periodEnd),
      status: ts.status,
      clientName: ts.assignment.client.name,
      daysWorked: daysWorked(ts.days),
      decidedAt: ts.decidedAt?.toISOString() ?? null,
    }));
    return { current, history };
  }

  async getOwn(personId: string, id: string, locale: 'fr' | 'en') {
    return this.viewFor(await this.loadOwn(personId, id), locale);
  }

  /** TS-02/TS-04: drafts save automatically; only working days of the period can be set. */
  async updateOwn(
    user: AuthUser,
    personId: string,
    id: string,
    input: UpdateTimesheetInput,
    locale: 'fr' | 'en',
  ) {
    const ts = await this.loadOwn(personId, id);
    if (ts.status !== 'draft' && ts.status !== 'rejected') {
      throw new ConflictException({
        title: 'This timesheet can no longer be edited',
        code: 'timesheet_locked',
      });
    }
    const byDate = new Map(ts.days.map((d) => [iso(d.date), d]));
    const unknown = input.days.filter((d) => !byDate.has(d.date)).map((d) => d.date);
    if (unknown.length) {
      throw new BadRequestException({
        title: 'Some dates are not working days of this timesheet',
        errors: unknown.map((d) => ({
          field: 'days',
          message: `${d} is not a working day of this period`,
        })),
      });
    }
    const before = ts.days.map((d) => ({
      date: iso(d.date),
      value: d.value,
      offReason: d.offReason,
      location: d.location,
    }));
    await this.prisma.$transaction(
      input.days.map((d) =>
        this.prisma.timesheetDay.update({
          where: { id: byDate.get(d.date)!.id },
          data: {
            value: d.value,
            offReason: d.value === 'off' ? (d.offReason ?? null) : null,
            location:
              d.value === 'off'
                ? null
                : d.location === undefined
                  ? byDate.get(d.date)!.location
                  : d.location,
            note: d.note === undefined ? byDate.get(d.date)!.note : d.note,
          },
        }),
      ),
    );
    const updated = (await this.load(id))!;
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'timesheet.update_days',
      entity: 'timesheet',
      entityId: id,
      before,
      after: updated.days.map((d) => ({
        date: iso(d.date),
        value: d.value,
        offReason: d.offReason,
        location: d.location,
      })),
    });
    return this.viewFor(updated, locale);
  }

  /** TS-04/TS-05: validate completeness, mark submitted, email each client approver a signed link. */
  async submitOwn(user: AuthUser, personId: string, id: string, locale: 'fr' | 'en') {
    const ts = await this.loadOwn(personId, id);
    if (ts.status === 'submitted' || ts.status === 'approved') {
      // Idempotent: a retried submit (same Idempotency-Key or double tap) changes nothing.
      return this.viewFor(ts, locale);
    }
    const issues = completenessIssues(
      ts.days.map((d) => ({ date: iso(d.date), value: d.value, offReason: d.offReason })),
    );
    if (issues.length) {
      throw new BadRequestException({
        title: 'Fill in every working day before submitting',
        code: 'timesheet_incomplete',
        errors: issues.map((i) => ({ field: i.date, message: i.problem })),
      });
    }
    if (!ts.assignment.approvers.length) {
      throw new ConflictException({
        title: 'No client approver is set for this assignment. Contact your WIRKY manager.',
        code: 'no_approver',
      });
    }
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.timesheet.updateMany({
        where: { id, status: { in: ['draft', 'rejected'] } },
        data: {
          status: 'submitted',
          submittedAt: now,
          decidedAt: null,
          decidedByType: null,
          decidedById: null,
          decidedByName: null,
          decisionComment: null,
          escalatedAt: null,
          onBehalf: false,
        },
      });
      if (r.count === 0) throw new ConflictException({ title: 'Timesheet was already submitted' });
      await tx.approvalToken.updateMany({
        where: { timesheetId: id, usedAt: null },
        data: { usedAt: now },
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'timesheet.submit',
          entity: 'timesheet',
          entityId: id,
          after: { status: 'submitted' },
        },
        tx,
      );
    });
    await this.sendApprovalRequests(id);
    await this.analytics.track('timesheet_submitted', user.userId, {
      periodEnd: iso(ts.periodEnd),
      submittedDaysAfterPeriodEnd: Math.round(
        (now.getTime() - ts.periodEnd.getTime()) / 86_400_000,
      ),
    });
    return this.viewFor((await this.load(id))!, locale);
  }

  /** Creates one single-use token per approver and emails it (also used by "re-send approval email"). */
  async sendApprovalRequests(timesheetId: string): Promise<void> {
    const ts = (await this.load(timesheetId))!;
    const consultantName = fullName(ts.assignment.person);
    for (const a of ts.assignment.approvers) {
      const token = randomToken(32);
      await this.prisma.approvalToken.create({
        data: {
          timesheetId,
          contactId: a.contactId,
          tokenHash: sha256(token),
          expiresAt: new Date(this.clock.now().getTime() + APPROVAL_TOKEN_TTL_MS),
        },
      });
      const locale =
        ts.assignment.client.country === 'MA' || ts.assignment.client.country === 'FR'
          ? 'fr'
          : 'en';
      const base = `${env().APP_PUBLIC_URL}/approve/${encodeURIComponent(token)}`;
      // Buttons open a confirmation page; a GET never changes state (mail scanners pre-fetch links).
      await this.mail.send(a.contact.email, 'approvalRequest', locale, {
        approverName: a.contact.name,
        consultantName,
        clientName: ts.assignment.client.name,
        roleTitle: ts.assignment.roleTitle,
        periodLabel: formatPeriod(iso(ts.periodStart), iso(ts.periodEnd), locale),
        daysWorked: String(daysWorked(ts.days)),
        approveUrl: `${base}?action=approve`,
        rejectUrl: `${base}?action=reject`,
      });
    }
  }

  // ───────────── Client approval by signed link (TS-05..TS-07) ─────────────

  private async loadToken(token: string) {
    const row = await this.prisma.approvalToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { contact: true, timesheet: { include: timesheetInclude } },
    });
    if (!row) throw notFound('Approval link');
    return row;
  }

  private tokenState(
    row: Awaited<ReturnType<TimesheetsService['loadToken']>>,
  ): 'valid' | 'used' | 'expired' | 'decided' {
    if (row.usedAt) return row.timesheet.status === 'submitted' ? 'used' : 'decided';
    if (row.expiresAt < this.clock.now()) return 'expired';
    if (row.timesheet.status !== 'submitted') return 'decided';
    return 'valid';
  }

  async getApproval(token: string) {
    const row = await this.loadToken(token);
    const ts = row.timesheet;
    const locale =
      ts.assignment.client.country === 'MA' || ts.assignment.client.country === 'FR' ? 'fr' : 'en';
    const view = await this.viewFor(ts, locale);
    return {
      state: this.tokenState(row),
      approverName: row.contact.name,
      consultantName: fullName(ts.assignment.person),
      clientName: ts.assignment.client.name,
      roleTitle: ts.assignment.roleTitle,
      periodStart: view.periodStart,
      periodEnd: view.periodEnd,
      status: ts.status,
      days: view.days.map((d) => ({
        date: d.date,
        value: d.value,
        offReason: d.offReason,
        location: d.location,
        holidayLabel: d.holidayLabel,
      })),
      daysWorked: view.daysWorked,
      decidedByName: ts.decidedByName,
      decidedAt: ts.decidedAt?.toISOString() ?? null,
      locale,
    };
  }

  async decideByToken(
    token: string,
    decision: 'approve' | 'reject',
    comment: string | null,
    ip: string | null,
  ) {
    const row = await this.loadToken(token);
    const state = this.tokenState(row);
    if (state !== 'valid') {
      throw new ConflictException({
        title: state === 'expired' ? 'This link has expired' : 'This link was already used',
        code: `approval_${state}`,
      });
    }
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      // Single use: claim the token atomically.
      const claimed = await tx.approvalToken.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count === 0)
        throw new ConflictException({ title: 'This link was already used', code: 'approval_used' });
      const r = await tx.timesheet.updateMany({
        where: { id: row.timesheetId, status: 'submitted' },
        data: {
          status: decision === 'approve' ? 'approved' : 'rejected',
          decidedAt: now,
          decidedByType: 'client',
          decidedById: row.contactId,
          decidedByName: row.contact.name,
          decisionComment: comment,
        },
      });
      if (r.count === 0)
        throw new ConflictException({
          title: 'This timesheet was already decided',
          code: 'approval_decided',
        });
      // Other approvers' links become unusable.
      await tx.approvalToken.updateMany({
        where: { timesheetId: row.timesheetId, usedAt: null },
        data: { usedAt: now },
      });
      await this.audit.log(
        {
          actorType: 'client',
          actorId: row.contactId,
          action: `timesheet.${decision}`,
          entity: 'timesheet',
          entityId: row.timesheetId,
          ip,
          before: { status: 'submitted' },
          after: { status: decision === 'approve' ? 'approved' : 'rejected', comment },
        },
        tx,
      );
    });
    await this.afterDecision(row.timesheetId, decision, 'client');
    return this.getApproval(token);
  }

  private async afterDecision(
    timesheetId: string,
    decision: 'approve' | 'reject',
    by: 'client' | 'staff',
  ) {
    const ts = (await this.load(timesheetId))!;
    const person = ts.assignment.person;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: person.userId } });
    const periodLabel = (l: 'fr' | 'en') => formatPeriod(iso(ts.periodStart), iso(ts.periodEnd), l);
    const approved = decision === 'approve';
    await this.notifications.notify(
      person.userId,
      approved ? 'approval_result' : 'timesheet_rejected',
      {
        fr: approved
          ? {
              title: 'Feuille de temps validée',
              body: `${periodLabel('fr')} · validée par ${ts.decidedByName}`,
            }
          : {
              title: 'Feuille de temps à corriger',
              body: `${periodLabel('fr')} · ${ts.decisionComment ?? ''}`,
            },
        en: approved
          ? {
              title: 'Timesheet approved',
              body: `${periodLabel('en')} · approved by ${ts.decidedByName}`,
            }
          : {
              title: 'Timesheet needs changes',
              body: `${periodLabel('en')} · ${ts.decisionComment ?? ''}`,
            },
        link: `/timesheets/${ts.id}`,
      },
      {
        template: 'approvalResult',
        vars: {
          firstName: person.firstName,
          periodLabel: periodLabel(user.locale),
          approved,
          comment: ts.decisionComment,
          deciderName: ts.decidedByName ?? '',
          url: `${env().APP_PUBLIC_URL}/timesheet`,
        },
      },
    );
    if (approved) {
      await this.queue.enqueue('timesheets.pdf', { timesheetId }, { jobId: `pdf-${timesheetId}` });
      const hours = ts.submittedAt
        ? (ts.decidedAt!.getTime() - ts.submittedAt.getTime()) / 3_600_000
        : null;
      const daysAfterPeriodEnd = (ts.decidedAt!.getTime() - ts.periodEnd.getTime()) / 86_400_000;
      await this.analytics.track(
        by === 'client' ? 'timesheet_approved' : 'timesheet_approved_on_behalf',
        null,
        {
          timesheetId,
          approvalHours: hours === null ? null : Math.round(hours * 10) / 10,
          daysFromPeriodEndToApproval: Math.round(daysAfterPeriodEnd * 10) / 10,
          viaEmailLink: by === 'client',
        },
      );
    } else {
      await this.analytics.track('timesheet_rejected', null, { timesheetId });
    }
  }

  // ───────────── Staff side (TS-08, TS-10) ─────────────

  /** Delivery managers only see their own portfolio unless granted "all" (section 2). */
  portfolioFilter(user: AuthUser): Prisma.PersonWhereInput {
    const seesAll =
      hasRole(user, 'hr', 'finance', 'super_admin') || user.scopeAll.includes('delivery_manager');
    return seesAll ? {} : { managerId: user.userId };
  }

  async adminList(
    user: AuthUser,
    q: {
      period?: string;
      status?: string;
      clientId?: string;
      managerId?: string;
      cursor?: string;
      limit: number;
    },
  ) {
    const today = this.clock.today();
    const where: Prisma.TimesheetWhereInput = {
      assignment: {
        person: {
          ...this.portfolioFilter(user),
          ...(q.managerId ? { managerId: q.managerId } : {}),
        },
        ...(q.clientId ? { clientId: q.clientId } : {}),
      },
    };
    if (q.period) {
      const start = `${q.period}-01`;
      const end = periodFor(start, 'monthly').end;
      where.periodStart = { lte: dbDate(end) };
      where.periodEnd = { gte: dbDate(start) };
    }
    if (q.status === 'overdue') {
      where.status = { in: ['draft', 'rejected'] };
      where.periodEnd = { ...(where.periodEnd as object), lt: dbDate(today) };
    } else if (q.status) {
      where.status = q.status as Prisma.EnumTimesheetStatusFilter['equals'];
    }
    const rows = await this.prisma.timesheet.findMany({
      where,
      include: timesheetInclude,
      orderBy: [{ periodStart: 'desc' }, { id: 'asc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const data = (hasMore ? rows.slice(0, q.limit) : rows).map((ts) => {
      const worked = daysWorked(ts.days);
      return {
        id: ts.id,
        periodStart: iso(ts.periodStart),
        periodEnd: iso(ts.periodEnd),
        status: ts.status,
        overdue: isOverdue(ts.status, iso(ts.periodEnd), today),
        consultantName: fullName(ts.assignment.person),
        personId: ts.assignment.personId,
        clientName: ts.assignment.client.name,
        clientId: ts.assignment.clientId,
        managerName: fullName(ts.assignment.person.manager?.staffProfile) || null,
        daysWorked: worked,
        submittedAt: ts.submittedAt?.toISOString() ?? null,
        escalatedAt: ts.escalatedAt?.toISOString() ?? null,
        decidedByName: ts.decidedByName,
        onBehalf: ts.onBehalf,
        hasPdf: !!ts.pdfFile,
      };
    });
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
  }

  async adminGet(user: AuthUser, id: string, locale: 'fr' | 'en') {
    const ts = await this.load(id);
    if (!ts) throw notFound('Timesheet');
    const filter = this.portfolioFilter(user);
    if ('managerId' in filter && ts.assignment.person.managerId !== user.userId)
      throw notFound('Timesheet');
    const holidays = await this.holidays.map(
      ts.assignment.person.entity,
      iso(ts.periodStart),
      iso(ts.periodEnd),
    );
    return toStaffView(ts, holidays, locale, this.clock.today());
  }

  async escalationDeadline(ts: {
    submittedAt: Date | null;
    assignment: { person: { entity: Entity } };
  }): Promise<string | null> {
    if (!ts.submittedAt) return null;
    const tz = TIMEZONE_BY_ENTITY[ts.assignment.person.entity];
    const submittedOn = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(ts.submittedAt);
    const holidays = await this.holidays.set(
      COUNTRY_BY_ENTITY[ts.assignment.person.entity],
      submittedOn,
      `${Number(submittedOn.slice(0, 4)) + 1}-12-31`,
    );
    return addWorkingDays(submittedOn, ESCALATION_WORKING_DAYS, holidays);
  }

  /** TS-08: after 3 working days without a client answer, the delivery manager may approve, logged as such. */
  async approveOnBehalf(
    user: AuthUser,
    id: string,
    reason: string,
    ip: string | null,
    locale: 'fr' | 'en',
  ) {
    const ts = await this.load(id);
    if (!ts) throw notFound('Timesheet');
    if (
      !user.scopeAll.includes('delivery_manager') &&
      ts.assignment.person.managerId !== user.userId
    )
      throw notFound('Timesheet');
    if (ts.status !== 'submitted')
      throw new ConflictException({
        title: 'Only a submitted timesheet can be approved',
        code: 'not_submitted',
      });
    const deadline = await this.escalationDeadline(ts);
    const today = this.clock.today(TIMEZONE_BY_ENTITY[ts.assignment.person.entity]);
    if (!ts.escalatedAt && (!deadline || today < deadline)) {
      throw new ConflictException({
        title: 'The client still has time to answer',
        detail: `Approval on behalf is possible from ${deadline} (3 working days after submission).`,
        code: 'too_early',
      });
    }
    const staff = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.userId },
      include: { staffProfile: true },
    });
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.timesheet.updateMany({
        where: { id, status: 'submitted' },
        data: {
          status: 'approved',
          decidedAt: now,
          decidedByType: 'staff',
          decidedById: user.userId,
          decidedByName: fullName(staff.staffProfile) || staff.email,
          decisionComment: reason,
          onBehalf: true,
        },
      });
      if (r.count === 0)
        throw new ConflictException({ title: 'This timesheet was already decided' });
      await tx.approvalToken.updateMany({
        where: { timesheetId: id, usedAt: null },
        data: { usedAt: now },
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'timesheet.approve_on_behalf',
          entity: 'timesheet',
          entityId: id,
          ip,
          before: { status: 'submitted' },
          after: { status: 'approved', onBehalf: true, reason },
        },
        tx,
      );
    });
    await this.afterDecision(id, 'approve', 'staff');
    return this.adminGet(user, id, locale);
  }

  async resendApproval(user: AuthUser, id: string) {
    const ts = await this.load(id);
    if (!ts) throw notFound('Timesheet');
    if (ts.status !== 'submitted')
      throw new ConflictException({ title: 'Only a submitted timesheet awaits approval' });
    await this.prisma.approvalToken.updateMany({
      where: { timesheetId: id, usedAt: null },
      data: { usedAt: this.clock.now() },
    });
    await this.sendApprovalRequests(id);
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'timesheet.resend_approval',
      entity: 'timesheet',
      entityId: id,
    });
    return { status: 'sent' };
  }

  // ───────────── Scheduled jobs (TS-08, TS-09) ─────────────

  /** TS-09: last working day of the period at 14:00 local time, then daily until submitted. */
  async sendReminders(): Promise<{ sent: number }> {
    const candidates = await this.prisma.timesheet.findMany({
      where: { status: { in: ['draft', 'rejected'] } },
      include: { days: { orderBy: { date: 'asc' } }, assignment: { include: { person: true } } },
    });
    let sent = 0;
    for (const ts of candidates) {
      const person = ts.assignment.person;
      const tz = TIMEZONE_BY_ENTITY[person.entity];
      const today = this.clock.today(tz);
      const last = lastWorkingDay(ts.days.map((d) => iso(d.date)));
      if (!last || today < last) continue;
      if (today === last && this.clock.hour(tz) < REMINDER_HOUR) continue;
      if (ts.lastReminderOn && iso(ts.lastReminderOn) === today) continue;
      if (this.clock.hour(tz) < REMINDER_HOUR && ts.lastReminderOn) continue; // daily follow-ups also at 14:00
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: person.userId } });
      const label = (l: 'fr' | 'en') => formatPeriod(iso(ts.periodStart), iso(ts.periodEnd), l);
      await this.prisma.timesheet.update({
        where: { id: ts.id },
        data: { lastReminderOn: dbDate(today) },
      });
      await this.notifications.notify(
        person.userId,
        'timesheet_reminder',
        {
          fr: { title: 'Feuille de temps à envoyer', body: label('fr') },
          en: { title: 'Timesheet due', body: label('en') },
          link: '/timesheet',
        },
        {
          template: 'timesheetReminder',
          vars: {
            firstName: person.firstName,
            periodLabel: label(user.locale),
            url: `${env().APP_PUBLIC_URL}/timesheet`,
          },
        },
      );
      sent++;
    }
    return { sent };
  }

  /** TS-08: notify the delivery manager once the client has not answered within 3 working days. */
  async escalate(): Promise<{ escalated: number }> {
    const pending = await this.prisma.timesheet.findMany({
      where: { status: 'submitted', escalatedAt: null },
      include: timesheetInclude,
    });
    let escalated = 0;
    for (const ts of pending) {
      const deadline = await this.escalationDeadline(ts);
      const today = this.clock.today(TIMEZONE_BY_ENTITY[ts.assignment.person.entity]);
      if (!deadline || today < deadline) continue;
      await this.prisma.timesheet.update({
        where: { id: ts.id },
        data: { escalatedAt: this.clock.now() },
      });
      await this.audit.log({
        actorType: 'system',
        action: 'timesheet.escalated',
        entity: 'timesheet',
        entityId: ts.id,
      });
      const manager = ts.assignment.person.manager;
      const consultantName = fullName(ts.assignment.person);
      const label = (l: 'fr' | 'en') => formatPeriod(iso(ts.periodStart), iso(ts.periodEnd), l);
      const content = {
        fr: { title: 'Sans réponse du client', body: `${consultantName} · ${label('fr')}` },
        en: { title: 'No answer from the client', body: `${consultantName} · ${label('en')}` },
        link: `/timesheets/${ts.id}`,
      };
      if (manager) {
        await this.notifications.notify(manager.id, 'timesheet_escalated', content, {
          template: 'timesheetEscalated',
          vars: {
            managerName: fullName(manager.staffProfile) || manager.email,
            consultantName,
            clientName: ts.assignment.client.name,
            periodLabel: label(manager.locale),
            url: `${env().ADMIN_PUBLIC_URL}/timesheets/${ts.id}`,
          },
        });
      } else {
        await this.notifications.notifyRoles(['super_admin'], 'timesheet_escalated', content);
      }
      escalated++;
    }
    return { escalated };
  }
}
