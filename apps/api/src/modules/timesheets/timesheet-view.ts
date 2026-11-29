import type { Prisma } from '@prisma/client';
import {
  completenessIssues,
  daysFilled,
  daysWorked,
  amountMinor,
  DAY_VALUES,
  OFF_REASONS,
  TIMESHEET_FREQUENCIES,
  TIMESHEET_STATUSES,
  WORK_LOCATIONS,
  WORK_MODES,
} from '@wirky/shared';
import { z } from 'zod';
import { fullName, iso, isoOrNull } from '../../common/util';

export const timesheetInclude = {
  days: { orderBy: { date: 'asc' } },
  assignment: {
    include: {
      client: true,
      person: {
        include: {
          manager: { include: { staffProfile: true } },
          user: { select: { email: true } },
        },
      },
      approvers: { include: { contact: true } },
    },
  },
  pdfFile: { select: { id: true } },
} satisfies Prisma.TimesheetInclude;

export type TimesheetWithRelations = Prisma.TimesheetGetPayload<{
  include: typeof timesheetInclude;
}>;

const daySchema = z.object({
  date: z.string(),
  value: z.enum(DAY_VALUES).nullable(),
  offReason: z.enum(OFF_REASONS).nullable(),
  location: z.enum(WORK_LOCATIONS).nullable(),
  note: z.string().nullable(),
  holidayLabel: z.string().nullable(),
});

export const timesheetViewSchema = z.object({
  id: z.string(),
  periodStart: z.string(),
  periodEnd: z.string(),
  status: z.enum(TIMESHEET_STATUSES),
  submittedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decidedByType: z.enum(['client', 'staff']).nullable(),
  decidedByName: z.string().nullable(),
  decisionComment: z.string().nullable(),
  onBehalf: z.boolean(),
  assignment: z.object({
    id: z.string(),
    roleTitle: z.string(),
    clientName: z.string(),
    workMode: z.enum(WORK_MODES),
    timesheetFrequency: z.enum(TIMESHEET_FREQUENCIES),
  }),
  days: z.array(daySchema),
  workingDays: z.number(),
  daysFilled: z.number(),
  daysWorked: z.number(),
  canEdit: z.boolean(),
  canSubmit: z.boolean(),
  issues: z.array(z.object({ date: z.string(), problem: z.string() })),
});

export const staffTimesheetViewSchema = timesheetViewSchema.extend({
  consultant: z.object({
    personId: z.string(),
    name: z.string(),
    email: z.string(),
    employeeNumber: z.string().nullable(),
  }),
  manager: z.object({ userId: z.string(), name: z.string() }).nullable(),
  approvers: z.array(z.object({ contactId: z.string(), name: z.string(), email: z.string() })),
  dailyRateMinor: z.number(),
  currency: z.string(),
  amountMinor: z.number(),
  escalatedAt: z.string().nullable(),
  overdue: z.boolean(),
  awaitingClientSince: z.string().nullable(),
  hasPdf: z.boolean(),
});

export type TimesheetView = z.infer<typeof timesheetViewSchema>;
export type StaffTimesheetView = z.infer<typeof staffTimesheetViewSchema>;

export function toView(
  ts: TimesheetWithRelations,
  holidays: Map<string, { labelFr: string; labelEn: string }>,
  locale: 'fr' | 'en',
): TimesheetView {
  const days = ts.days.map((d) => {
    const date = iso(d.date);
    const h = holidays.get(date);
    return {
      date,
      value: d.value,
      offReason: d.offReason,
      location: d.location,
      note: d.note,
      holidayLabel: h ? (locale === 'fr' ? h.labelFr : h.labelEn) : null,
    };
  });
  const editable = ts.status === 'draft' || ts.status === 'rejected';
  const issues = completenessIssues(days);
  return {
    id: ts.id,
    periodStart: iso(ts.periodStart),
    periodEnd: iso(ts.periodEnd),
    status: ts.status,
    submittedAt: ts.submittedAt?.toISOString() ?? null,
    decidedAt: ts.decidedAt?.toISOString() ?? null,
    decidedByType: ts.decidedByType,
    decidedByName: ts.decidedByName,
    decisionComment: ts.decisionComment,
    onBehalf: ts.onBehalf,
    assignment: {
      id: ts.assignment.id,
      roleTitle: ts.assignment.roleTitle,
      clientName: ts.assignment.client.name,
      workMode: ts.assignment.workMode,
      timesheetFrequency: ts.assignment.timesheetFrequency,
    },
    days,
    workingDays: days.length,
    daysFilled: daysFilled(days),
    daysWorked: daysWorked(days),
    canEdit: editable,
    canSubmit: editable && days.length > 0 && issues.length === 0,
    issues,
  };
}

export function toStaffView(
  ts: TimesheetWithRelations,
  holidays: Map<string, { labelFr: string; labelEn: string }>,
  locale: 'fr' | 'en',
  today: string,
): StaffTimesheetView {
  const base = toView(ts, holidays, locale);
  const person = ts.assignment.person;
  const manager = person.manager;
  return {
    ...base,
    canEdit: false,
    canSubmit: false,
    consultant: {
      personId: person.id,
      name: fullName(person),
      email: person.user.email,
      employeeNumber: person.employeeNumber,
    },
    manager: manager
      ? { userId: manager.id, name: fullName(manager.staffProfile) || manager.email }
      : null,
    approvers: ts.assignment.approvers.map((a) => ({
      contactId: a.contactId,
      name: a.contact.name,
      email: a.contact.email,
    })),
    dailyRateMinor: ts.assignment.dailyRateMinor,
    currency: ts.assignment.currency,
    amountMinor: amountMinor(base.daysWorked, ts.assignment.dailyRateMinor),
    escalatedAt: ts.escalatedAt?.toISOString() ?? null,
    overdue: isOverdue(ts.status, isoOrNull(ts.periodEnd)!, today),
    awaitingClientSince: ts.status === 'submitted' ? (ts.submittedAt?.toISOString() ?? null) : null,
    hasPdf: !!ts.pdfFile,
  };
}

/** TS-10 "overdue": the period has ended and the timesheet is still not submitted. */
export function isOverdue(status: string, periodEnd: string, today: string): boolean {
  return (status === 'draft' || status === 'rejected') && periodEnd < today;
}
