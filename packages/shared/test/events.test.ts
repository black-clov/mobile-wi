import { describe, expect, it } from 'vitest';
import {
  canUnregister,
  createEventSchema,
  eventVisibleTo,
  instantToZoned,
  isPastEvent,
  placeFor,
  promotionCount,
  registrationWindow,
  zonedTimeToInstant,
} from '../src';

const at = (s: string) => new Date(s);
const base = {
  startsAt: at('2026-12-10T17:30:00Z'),
  endsAt: at('2026-12-10T20:00:00Z'),
  registrationClosesAt: at('2026-12-09T12:00:00Z'),
  cancelledAt: null,
};

describe('Step 3 · event registration window (ADR 0014)', () => {
  it('is open before the closing time, closed after it, then started', () => {
    expect(registrationWindow(base, at('2026-12-08T10:00:00Z'))).toBe('open');
    expect(registrationWindow(base, at('2026-12-09T12:00:00Z'))).toBe('closed');
    expect(registrationWindow(base, at('2026-12-10T17:30:00Z'))).toBe('started');
  });

  it('closes at the start when there is no closing time, and never opens on a cancelled event', () => {
    const noClose = { ...base, registrationClosesAt: null };
    expect(registrationWindow(noClose, at('2026-12-10T17:29:00Z'))).toBe('open');
    const cancelled = { ...base, cancelledAt: at('2026-12-01T09:00:00Z') };
    expect(registrationWindow(cancelled, at('2026-12-02T09:00:00Z'))).toBe('cancelled');
  });

  it('lets people leave after registration closed, until the start', () => {
    expect(canUnregister(base, at('2026-12-10T08:00:00Z'))).toBe(true);
    expect(canUnregister(base, at('2026-12-10T18:00:00Z'))).toBe(false);
    expect(
      canUnregister(
        { ...base, cancelledAt: at('2026-12-01T00:00:00Z') },
        at('2026-12-02T00:00:00Z'),
      ),
    ).toBe(false);
  });

  it('counts an event as past once it has ended, or started when it has no end', () => {
    expect(isPastEvent(base, at('2026-12-10T19:00:00Z'))).toBe(false);
    expect(isPastEvent(base, at('2026-12-10T20:01:00Z'))).toBe(true);
    expect(isPastEvent({ ...base, endsAt: null }, at('2026-12-10T17:31:00Z'))).toBe(true);
  });
});

describe('Step 3 · places and waiting list', () => {
  it('gives a place while there is one, then the waiting list; unlimited events never fill up', () => {
    expect(placeFor(2, 1)).toBe('going');
    expect(placeFor(2, 2)).toBe('waitlist');
    expect(placeFor(null, 500)).toBe('going');
  });

  it('moves up as many people as places freed, never more than are waiting', () => {
    expect(promotionCount(10, 9, 3)).toBe(1);
    expect(promotionCount(10, 6, 3)).toBe(3);
    expect(promotionCount(10, 10, 3)).toBe(0);
    expect(promotionCount(null, 10, 3)).toBe(3);
    expect(promotionCount(10, 4, 0)).toBe(0);
  });

  it('shows events for every entity to everyone, and entity events to their people only', () => {
    expect(eventVisibleTo(null, 'WIRKY_PT')).toBe(true);
    expect(eventVisibleTo('WIRKY_MA', 'WIRKY_MA')).toBe(true);
    expect(eventVisibleTo('WIRKY_MA', 'WIRKY_PT')).toBe(false);
  });
});

describe('Step 3 · local time in the entity time zone', () => {
  // Zones whose rules do not move. Morocco's offset depends on the tz data shipped with Node and the
  // browser: tzdata 2026e has Africa/Casablanca on UTC+0 from 20 September 2026, older data on UTC+1.
  it('converts wall times with fixed, half-hour and daylight-saving offsets', () => {
    expect(zonedTimeToInstant('2026-12-10', '18:30', 'Asia/Tokyo').toISOString()).toBe(
      '2026-12-10T09:30:00.000Z',
    );
    expect(zonedTimeToInstant('2026-12-10', '18:30', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-10T13:00:00.000Z',
    );
    expect(zonedTimeToInstant('2026-12-10', '18:30', 'Europe/Lisbon').toISOString()).toBe(
      '2026-12-10T18:30:00.000Z',
    );
    expect(zonedTimeToInstant('2026-07-01', '09:00', 'Europe/Lisbon').toISOString()).toBe(
      '2026-07-01T08:00:00.000Z',
    );
  });

  it('round-trips an instant to the form fields', () => {
    expect(instantToZoned(at('2026-12-10T09:30:00Z'), 'Asia/Tokyo')).toEqual({
      date: '2026-12-10',
      time: '18:30',
    });
    expect(instantToZoned(at('2026-12-10T20:00:00Z'), 'Asia/Tokyo')).toEqual({
      date: '2026-12-11',
      time: '05:00',
    });
    expect(instantToZoned(at('2026-07-01T08:00:00Z'), 'Europe/Lisbon')).toEqual({
      date: '2026-07-01',
      time: '09:00',
    });
  });

  it('agrees with the runtime for Casablanca, whatever tz data it ships', () => {
    const instant = zonedTimeToInstant('2026-12-10', '18:30', 'Africa/Casablanca');
    expect(instantToZoned(instant, 'Africa/Casablanca')).toEqual({
      date: '2026-12-10',
      time: '18:30',
    });
  });
});

describe('Step 3 · event form', () => {
  const ok = {
    category: 'afterwork',
    titleFr: 'Afterwork de décembre',
    startsAt: '2026-12-10T18:30:00+01:00',
    locationLabel: 'Rooftop WIRKY',
  };

  it('accepts the minimum and defaults to every entity, without announcing it', () => {
    const r = createEventSchema.parse(ok);
    expect(r).toMatchObject({ entity: null, announce: false });
  });

  it('refuses an end before the start, a closing after the start, and zero places', () => {
    expect(
      createEventSchema.safeParse({ ...ok, endsAt: '2026-12-10T17:00:00+01:00' }).success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ ...ok, registrationClosesAt: '2026-12-11T00:00:00+01:00' })
        .success,
    ).toBe(false);
    expect(createEventSchema.safeParse({ ...ok, capacity: 0 }).success).toBe(false);
    expect(createEventSchema.safeParse({ ...ok, startsAt: '2026-12-10 18:30' }).success).toBe(
      false,
    );
  });
});
