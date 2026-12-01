import { describe, expect, it } from 'vitest';
import {
  addDays,
  eachDay,
  endOfMonth,
  hourInZone,
  isISODate,
  startOfWeek,
  todayInZone,
} from '../src/domain/dates';
import { easterSunday, moroccanHolidays, portugueseHolidays } from '../src/domain/holidays';

describe('dates', () => {
  it('validates ISO dates strictly', () => {
    expect(isISODate('2026-12-08')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('08/12/2026')).toBe(false);
  });
  it('does calendar arithmetic in UTC', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(endOfMonth('2026-11-15')).toBe('2026-11-30');
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30');
    expect(eachDay('2026-12-30', '2027-01-02')).toHaveLength(4);
  });
  it('reads date and hour in a time zone', () => {
    // A zone with a fixed offset (UTC+9, no DST): Morocco's offset depends on the tz data version.
    const now = new Date('2026-12-08T23:30:00Z');
    expect(todayInZone('Asia/Tokyo', now)).toBe('2026-12-09');
    expect(todayInZone('UTC', now)).toBe('2026-12-08');
    expect(hourInZone('Europe/Lisbon', new Date('2026-12-08T14:05:00Z'))).toBe(14);
  });
});

describe('public holidays (TS-03)', () => {
  it('computes Easter', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
  });
  it('lists Moroccan holidays including estimated religious dates', () => {
    const ma = moroccanHolidays(2026);
    expect(ma.find((h) => h.date === '2026-11-18')?.labelEn).toBe('Independence Day');
    expect(ma.some((h) => h.labelEn.includes('Eid al-Adha'))).toBe(true);
    expect(ma.every((h) => h.country === 'MA')).toBe(true);
  });
  it('lists Portuguese holidays with movable feasts', () => {
    const pt = portugueseHolidays(2026);
    expect(pt.map((h) => h.date)).toContain('2026-04-03'); // Good Friday
    expect(pt.map((h) => h.date)).toContain('2026-06-04'); // Corpus Christi
  });
});
