/**
 * Step 3 · events (screen 9, ADR 0014): registration window, places and waiting list.
 * Pure functions shared by the API (enforcement) and the apps (what to show).
 */
import type { Entity } from '../enums';
import type { ISODate } from './dates';

export interface EventTiming {
  startsAt: Date;
  endsAt: Date | null;
  registrationClosesAt: Date | null;
  cancelledAt: Date | null;
}

/** Why someone can or cannot (un)register right now. */
export type RegistrationWindow = 'open' | 'cancelled' | 'closed' | 'started';

/** Registration is open until the closing time (or the start) and never on a cancelled event. */
export function registrationWindow(e: EventTiming, now: Date): RegistrationWindow {
  if (e.cancelledAt) return 'cancelled';
  if (now.getTime() >= e.startsAt.getTime()) return 'started';
  if (e.registrationClosesAt && now.getTime() >= e.registrationClosesAt.getTime()) return 'closed';
  return 'open';
}

/**
 * People can leave until the event starts, even after registration closed (a place freed late still goes to the
 * waiting list).
 */
export function canUnregister(e: EventTiming, now: Date): boolean {
  return !e.cancelledAt && now.getTime() < e.startsAt.getTime();
}

/** An event is past once it has ended (or started, when it has no end time). */
export function isPastEvent(e: Pick<EventTiming, 'startsAt' | 'endsAt'>, now: Date): boolean {
  return (e.endsAt ?? e.startsAt).getTime() < now.getTime();
}

/** A new registration gets a place while there is one; otherwise it joins the waiting list. */
export function placeFor(capacity: number | null, goingCount: number): 'going' | 'waitlist' {
  return capacity === null || goingCount < capacity ? 'going' : 'waitlist';
}

/** How many people move up from the waiting list (first registered, first served). */
export function promotionCount(
  capacity: number | null,
  goingCount: number,
  waitlistCount: number,
): number {
  if (waitlistCount <= 0) return 0;
  if (capacity === null) return waitlistCount;
  return Math.max(0, Math.min(capacity - goingCount, waitlistCount));
}

/** Events without an entity are for everyone; others only for the people of that entity. */
export function eventVisibleTo(eventEntity: Entity | null, personEntity: Entity): boolean {
  return eventEntity === null || eventEntity === personEntity;
}

// ───── Local wall time ↔ instant (events are typed in the entity's time zone) ─────

function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** "2026-12-10" at "18:30" in Africa/Casablanca → the instant. */
export function zonedTimeToInstant(date: ISODate, time: string, timeZone: string): Date {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(y, mo - 1, d, h, m);
  // Two passes settle the offset around daylight-saving changes.
  let guess = wall - offsetMinutes(timeZone, new Date(wall)) * 60000;
  guess = wall - offsetMinutes(timeZone, new Date(guess)) * 60000;
  return new Date(guess);
}

/** The instant as local date and time in the zone, for forms. */
export function instantToZoned(at: Date, timeZone: string): { date: ISODate; time: string } {
  const local = new Date(at.getTime() + offsetMinutes(timeZone, at) * 60000);
  const iso = local.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
