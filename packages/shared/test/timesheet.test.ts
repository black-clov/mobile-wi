import { describe, expect, it } from 'vitest';
import {
  addWorkingDays,
  amountMinor,
  completenessIssues,
  daysFilled,
  daysWorked,
  isComplete,
  nextPeriod,
  periodFor,
  previousPeriod,
  workingDays,
} from '../src/domain/timesheet';

describe('period generation (TS-01)', () => {
  it('weekly periods run Monday to Sunday', () => {
    expect(periodFor('2026-12-10', 'weekly')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    expect(periodFor('2026-12-13', 'weekly')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    expect(periodFor('2026-12-07', 'weekly')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });
  it('monthly periods cover the calendar month, including February in leap years', () => {
    expect(periodFor('2026-12-10', 'monthly')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(periodFor('2028-02-10', 'monthly')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });
  it('moves to previous and next periods across year boundaries', () => {
    const p = periodFor('2026-12-31', 'weekly');
    expect(nextPeriod(p, 'weekly').start).toBe('2027-01-04');
    expect(previousPeriod(periodFor('2027-01-15', 'monthly'), 'monthly')).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });
  });
});

describe('working days', () => {
  it('excludes weekends and clamps to assignment dates', () => {
    const p = periodFor('2026-12-08', 'weekly');
    expect(workingDays(p, '2026-01-01', null)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(workingDays(p, '2026-12-09', '2026-12-10')).toEqual(['2026-12-09', '2026-12-10']);
    expect(workingDays(p, '2027-01-01', null)).toEqual([]);
  });
});

describe('completeness (TS-04)', () => {
  it('requires a value on every day and a reason for off days', () => {
    const days = [
      { date: '2026-12-07', value: 'full' as const },
      { date: '2026-12-08', value: 'off' as const, offReason: null },
      { date: '2026-12-09', value: null },
    ];
    expect(completenessIssues(days)).toEqual([
      { date: '2026-12-08', problem: 'missing_off_reason' },
      { date: '2026-12-09', problem: 'missing_value' },
    ]);
    expect(isComplete(days)).toBe(false);
    expect(isComplete([{ date: '2026-12-07', value: 'off', offReason: 'sick' }])).toBe(true);
    expect(isComplete([])).toBe(false);
  });
});

describe('half-day maths and export amounts (TS-11)', () => {
  const days = [
    { value: 'full' as const },
    { value: 'full' as const },
    { value: 'half' as const },
    { value: 'off' as const },
    { value: null },
  ];
  it('counts full=1, half=0.5, off=0', () => {
    expect(daysWorked(days)).toBe(2.5);
    expect(daysFilled(days)).toBe(4);
  });
  it('computes amounts in minor units', () => {
    expect(amountMinor(2.5, 450_000)).toBe(1_125_000);
    expect(amountMinor(0.5, 333)).toBe(167);
  });
});

describe('working-day arithmetic for escalation (TS-08)', () => {
  it('skips weekends and holidays', () => {
    // Friday + 3 working days = Wednesday
    expect(addWorkingDays('2026-12-11', 3, new Set())).toBe('2026-12-16');
    expect(addWorkingDays('2026-12-11', 3, new Set(['2026-12-14']))).toBe('2026-12-17');
  });
});
