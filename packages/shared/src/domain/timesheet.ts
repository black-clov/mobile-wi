import type { DayValue, OffReason, TimesheetFrequency, WorkLocation } from '../enums';
import {
  addDays,
  compareISO,
  eachDay,
  endOfMonth,
  isWeekend,
  maxISO,
  minISO,
  startOfMonth,
  startOfWeek,
  type ISODate,
} from './dates';

export interface Period {
  start: ISODate;
  end: ISODate;
}

/** TS-01: the period (week Mon–Sun, or calendar month) containing `date`. */
export function periodFor(date: ISODate, frequency: TimesheetFrequency): Period {
  if (frequency === 'weekly') {
    const start = startOfWeek(date);
    return { start, end: addDays(start, 6) };
  }
  return { start: startOfMonth(date), end: endOfMonth(date) };
}

export function previousPeriod(period: Period, frequency: TimesheetFrequency): Period {
  return periodFor(addDays(period.start, -1), frequency);
}

export function nextPeriod(period: Period, frequency: TimesheetFrequency): Period {
  return periodFor(addDays(period.end, 1), frequency);
}

/**
 * Working days (Mon–Fri) of a period that fall inside the assignment dates.
 * Public holidays are still working days of the timesheet: they are pre-filled as "off" (TS-03).
 */
export function workingDays(
  period: Period,
  assignmentStart: ISODate,
  assignmentEnd: ISODate | null,
): ISODate[] {
  const start = maxISO(period.start, assignmentStart);
  const end = assignmentEnd ? minISO(period.end, assignmentEnd) : period.end;
  if (compareISO(start, end) > 0) return [];
  return eachDay(start, end).filter((d) => !isWeekend(d));
}

export function lastWorkingDay(days: ISODate[]): ISODate | null {
  return days.length ? days[days.length - 1]! : null;
}

export interface DayEntry {
  date: ISODate;
  value: DayValue | null;
  offReason?: OffReason | null;
  location?: WorkLocation | null;
  note?: string | null;
}

export interface CompletenessIssue {
  date: ISODate;
  problem: 'missing_value' | 'missing_off_reason';
}

/** TS-04: submit is allowed only when every working day is filled (and "off" has a reason). */
export function completenessIssues(days: DayEntry[]): CompletenessIssue[] {
  const issues: CompletenessIssue[] = [];
  for (const d of days) {
    if (!d.value) issues.push({ date: d.date, problem: 'missing_value' });
    else if (d.value === 'off' && !d.offReason)
      issues.push({ date: d.date, problem: 'missing_off_reason' });
  }
  return issues;
}

export function isComplete(days: DayEntry[]): boolean {
  return days.length > 0 && completenessIssues(days).length === 0;
}

/** Half-day maths: full = 1, half = 0.5, off/empty = 0. */
export function dayWorth(value: DayValue | null | undefined): number {
  return value === 'full' ? 1 : value === 'half' ? 0.5 : 0;
}

export function daysWorked(days: Pick<DayEntry, 'value'>[]): number {
  return days.reduce((sum, d) => sum + dayWorth(d.value), 0);
}

/** Number of working days that have a value (shown as "3 of 5 days filled"). */
export function daysFilled(days: Pick<DayEntry, 'value'>[]): number {
  return days.filter((d) => d.value != null).length;
}

/** TS-11: amount excluding tax in minor units (rounded half away from zero). */
export function amountMinor(worked: number, dailyRateMinor: number): number {
  return Math.round(worked * dailyRateMinor);
}

/**
 * Adds `n` working days (Mon–Fri, skipping holidays) to a date.
 * Used for the TS-08 escalation deadline (3 working days).
 */
export function addWorkingDays(date: ISODate, n: number, holidays: ReadonlySet<ISODate>): ISODate {
  let d = date;
  let added = 0;
  while (added < n) {
    d = addDays(d, 1);
    if (!isWeekend(d) && !holidays.has(d)) added++;
  }
  return d;
}
