import { Injectable } from '@nestjs/common';
import { addDays } from '@wirky/shared';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull } from '../../common/util';
import { TimesheetsService } from '../timesheets/timesheets.service';

const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round(((s[m - 1]! + s[m]!) / 2) * 10) / 10;
};

/** AN-01: the section 1 metrics, computed from analytics events and live data. */
@Injectable()
export class KpisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly timesheets: TimesheetsService,
  ) {}

  async kpis(windowDays = 90) {
    const now = this.clock.now();
    const since = new Date(now.getTime() - windowDays * 86_400_000);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const events = await this.prisma.analyticsEvent.findMany({ where: { at: { gte: since } } });
    const props = (e: (typeof events)[number]) =>
      e.properties as Record<string, number | boolean | null>;

    const onAssignment = await this.prisma.person.findMany({
      where: { deletedAt: null, assignments: { some: { status: 'active' } } },
      select: { userId: true },
    });
    const onAssignmentIds = new Set(onAssignment.map((p) => p.userId));
    const weeklyActive = new Set(
      events
        .filter(
          (e) => e.name === 'login' && e.at >= weekAgo && e.userId && onAssignmentIds.has(e.userId),
        )
        .map((e) => e.userId),
    );

    const approved = events.filter(
      (e) => e.name === 'timesheet_approved' || e.name === 'timesheet_approved_on_behalf',
    );
    const viaLink = approved.filter((e) => e.name === 'timesheet_approved').length;
    const submitted = events.filter((e) => e.name === 'timesheet_submitted');
    const onTime = submitted.filter(
      (e) => Number(props(e).submittedDaysAfterPeriodEnd ?? 99) <= 0,
    ).length;

    return {
      windowDays,
      adoption: {
        consultantsOnAssignment: onAssignmentIds.size,
        weeklyActive: weeklyActive.size,
        rate: onAssignmentIds.size
          ? Math.round((weeklyActive.size / onAssignmentIds.size) * 100)
          : null,
        target: 80,
      },
      invoicing: {
        avgDaysPeriodEndToApproval: avg(
          approved.map((e) => Number(props(e).daysFromPeriodEndToApproval)).filter(Number.isFinite),
        ),
        medianApprovalHours: median(
          approved.map((e) => Number(props(e).approvalHours)).filter(Number.isFinite),
        ),
        approvedViaEmailLinkRate: approved.length
          ? Math.round((viaLink / approved.length) * 100)
          : null,
        submittedOnTimeRate: submitted.length
          ? Math.round((onTime / submitted.length) * 100)
          : null,
        approvedCount: approved.length,
      },
      onboarding: {
        completedCount: events.filter((e) => e.name === 'onboarding_completed').length,
        avgDaysToComplete: avg(
          events
            .filter((e) => e.name === 'onboarding_completed')
            .map((e) => Number(props(e).daysToComplete))
            .filter(Number.isFinite),
        ),
        documentsUploaded: events.filter((e) => e.name === 'document_uploaded').length,
        documentsRejected: events.filter(
          (e) => e.name === 'document_reviewed' && props(e).accepted === false,
        ).length,
      },
      logins: events.filter((e) => e.name === 'login').length,
    };
  }

  /** B2 dashboard. */
  async dashboard(user: AuthUser) {
    const today = this.clock.today();
    const personScope = this.timesheets.portfolioFilter(user);
    const tsScope = { assignment: { person: personScope } };
    const [overdue, awaitingClient, escalated, toReview, ending] = await Promise.all([
      this.prisma.timesheet.count({
        where: {
          ...tsScope,
          status: { in: ['draft', 'rejected'] },
          periodEnd: { lt: dbDate(today) },
        },
      }),
      this.prisma.timesheet.count({ where: { ...tsScope, status: 'submitted' } }),
      this.prisma.timesheet.count({
        where: { ...tsScope, status: 'submitted', escalatedAt: { not: null } },
      }),
      this.prisma.document.count({ where: { status: 'in_review', deletedAt: null } }),
      this.prisma.assignment.findMany({
        where: {
          status: 'active',
          person: personScope,
          endDate: { gte: dbDate(today), lte: dbDate(addDays(today, 60)) },
        },
        include: { person: true, client: true },
        orderBy: { endDate: 'asc' },
        take: 20,
      }),
    ]);
    return {
      timesheetsOverdue: overdue,
      timesheetsAwaitingClient: awaitingClient,
      timesheetsEscalated: escalated,
      documentsToReview: toReview,
      assignmentsEnding: ending.map((a) => ({
        id: a.id,
        personId: a.personId,
        personName: fullName(a.person),
        clientName: a.client.name,
        roleTitle: a.roleTitle,
        startDate: iso(a.startDate),
        endDate: isoOrNull(a.endDate),
      })),
      kpis: await this.kpis(),
    };
  }
}
