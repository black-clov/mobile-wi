import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { bearer, createColleague, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type MyEvent = {
  id: string;
  title: string;
  my: 'going' | 'waitlist' | null;
  waitlistPosition: number | null;
  goingCount: number;
  waitlistCount: number;
  spotsLeft: number | null;
  registration: string;
  canLeave: boolean;
  cancelled: boolean;
  timeZone: string;
};
type Note = { type: string; title: string; body: string; link: string | null };

async function myEvents(token: string, locale = 'fr', when = 'upcoming'): Promise<MyEvent[]> {
  const res = await h
    .http()
    .get(`/api/v1/me/events?when=${when}`)
    .set(bearer(token))
    .set('X-Locale', locale)
    .expect(200);
  return res.body;
}
async function eventId(staff: string, titleFr: string): Promise<string> {
  const all = [
    ...(await h.http().get('/api/v1/admin/events').set(bearer(staff)).expect(200)).body,
    ...(await h.http().get('/api/v1/admin/events?when=past').set(bearer(staff)).expect(200)).body,
  ] as { id: string; titleFr: string }[];
  return all.find((e) => e.titleFr === titleFr)!.id;
}
async function notes(token: string, type: string): Promise<Note[]> {
  const res = await h.http().get('/api/v1/me/notifications').set(bearer(token)).expect(200);
  return (res.body.data as Note[]).filter((n) => n.type === type);
}
const register = (token: string, id: string) =>
  h.http().put(`/api/v1/me/events/${id}/registration`).set(bearer(token));
const leave = (token: string, id: string) =>
  h.http().delete(`/api/v1/me/events/${id}/registration`).set(bearer(token));

describe('Step 3 · events list (screen 9)', () => {
  it('shows each collaborator the events of their entity and those for everyone, in their language', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const fr = (await myEvents(salma)).map((e) => e.title);
    expect(fr).toEqual(
      expect.arrayContaining([
        'Afterwork de décembre',
        'Quiz tech : IA et cloud',
        'Gâteau de bienvenue pour Salma',
        'Ftour du Ramadan',
      ]),
    );
    expect(fr).not.toContain('Tournoi de baby-foot'); // past
    expect((await myEvents(salma, 'fr', 'past')).map((e) => e.title)).toContain(
      'Tournoi de baby-foot',
    );
    expect((await myEvents(salma, 'en')).map((e) => e.title)).toContain('December afterwork');
  });

  it('scopes events to the entity, in its time zone; another entity answers 404 (demo data is Morocco-only)', async () => {
    const hr = await h.login('hr@wirky.test');
    // The model keeps every entity: an event for another one, created here, never reaches Morocco.
    const other = await h
      .http()
      .post('/api/v1/admin/events')
      .set(bearer(hr))
      .send({
        category: 'meal',
        titleFr: 'Dîner d’une autre entité',
        entity: 'WIRKY_PT',
        startsAt: new Date(h.get(Clock).now().getTime() + 9 * 86_400_000).toISOString(),
        locationLabel: 'Ailleurs',
      })
      .expect(201);
    const { token: ana } = await createColleague(h, 'ana.costa@wirky.test');
    const pt = await myEvents(ana);
    expect(pt.map((e) => e.title)).toEqual(['Quiz tech : IA et cloud', 'Dîner d’une autre entité']);
    expect(pt.every((e) => e.timeZone === 'Europe/Lisbon')).toBe(true);

    const salma = await h.login('salma.benali@wirky.test');
    expect((await myEvents(salma)).map((e) => e.title)).not.toContain('Dîner d’une autre entité');
    await h.http().get(`/api/v1/me/events/${other.body.id}`).set(bearer(salma)).expect(404);
    await register(salma, other.body.id).expect(404);
    await h.http().get('/api/v1/me/events').set(bearer(hr)).expect(403);
  });
});

describe('Step 3 · registering and leaving', () => {
  it('gives a place, counts it once if sent twice, and frees it on leaving', async () => {
    const hr = await h.login('hr@wirky.test');
    const id = await eventId(hr, 'Gâteau de bienvenue pour Salma');
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const first = await register(mehdi, id).expect(200);
    expect(first.body).toMatchObject({
      my: 'going',
      goingCount: 3,
      spotsLeft: null,
      canLeave: true,
    });
    expect((await register(mehdi, id).expect(200)).body.goingCount).toBe(3);
    const left = await leave(mehdi, id).expect(200);
    expect(left.body).toMatchObject({ my: null, goingCount: 2 });
  });

  it('puts people on the waiting list when full and moves the first one up when a place is freed', async () => {
    const hr = await h.login('hr@wirky.test');
    const quiz = await eventId(hr, 'Quiz tech : IA et cloud');
    const salma = await h.login('salma.benali@wirky.test');
    const queued = await register(salma, quiz).expect(200);
    expect(queued.body).toMatchObject({
      my: 'waitlist',
      waitlistPosition: 2, // Yassine registered first
      spotsLeft: 0,
      goingCount: 4,
      waitlistCount: 2,
    });

    const omar = await h.login('omar.chraibi@wirky.test');
    await leave(omar, quiz).expect(200);

    const yassine = await h.login('yassine.berrada@wirky.test');
    const promoted = await h
      .http()
      .get(`/api/v1/me/events/${quiz}`)
      .set(bearer(yassine))
      .expect(200);
    expect(promoted.body).toMatchObject({ my: 'going', waitlistPosition: null });
    const [note] = await notes(yassine, 'event_update');
    expect(note).toMatchObject({ title: 'Une place s’est libérée', link: `/events/${quiz}` });
    expect(note!.body).toContain('Quiz tech');

    const after = await h.http().get(`/api/v1/me/events/${quiz}`).set(bearer(salma)).expect(200);
    expect(after.body).toMatchObject({ my: 'waitlist', waitlistPosition: 1 });
  });

  it('never gives the last place twice when two people register at the same time', async () => {
    const hr = await h.login('hr@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/admin/events')
      .set(bearer(hr))
      .send({
        category: 'other',
        titleFr: 'Visite du nouveau bureau',
        startsAt: new Date(h.get(Clock).now().getTime() + 5 * 86_400_000).toISOString(),
        locationLabel: 'Casablanca',
        capacity: 1,
      })
      .expect(201);
    const a = await h.login('ines.fassi@wirky.test');
    const b = await h.login('omar.chraibi@wirky.test');
    const [ra, rb] = await Promise.all([
      register(a, created.body.id).expect(200),
      register(b, created.body.id).expect(200),
    ]);
    expect([ra.body.my, rb.body.my].sort()).toEqual(['going', 'waitlist']);
  });

  it('closes registration at the closing time but still lets people leave until the start', async () => {
    const clock = h.get(Clock);
    const hr = await h.login('hr@wirky.test');
    const afterwork = await eventId(hr, 'Afterwork de décembre');
    const salma = await h.login('salma.benali@wirky.test');
    const omar = await h.login('omar.chraibi@wirky.test');
    try {
      clock.travel(3.6 * 86_400_000); // past "J+3 12:00", before "J+4 18:30"
      const closed = await register(omar, afterwork).expect(409);
      expect(closed.body.code).toBe('event_closed');
      const mine = await h
        .http()
        .get(`/api/v1/me/events/${afterwork}`)
        .set(bearer(salma))
        .expect(200);
      expect(mine.body).toMatchObject({ registration: 'closed', my: 'going', canLeave: true });
      clock.travel(2 * 86_400_000); // the afterwork is over
      expect((await leave(salma, afterwork).expect(409)).body.code).toBe('event_locked');
    } finally {
      clock.reset();
    }
  });
});

describe('Step 3 · HR manages events in the back-office', () => {
  it('lets HR create an event and announce it in the feed; other staff only read', async () => {
    const hr = await h.login('hr@wirky.test');
    const start = new Date(h.get(Clock).now().getTime() + 12 * 86_400_000);
    const body = {
      category: 'learning',
      titleFr: 'Atelier Git avancé',
      titleEn: 'Advanced Git workshop',
      descriptionFr: 'Rebase, bisect et worktrees.',
      entity: 'WIRKY_MA',
      startsAt: start.toISOString(),
      locationLabel: 'Salle Atlas',
      capacity: 12,
      announce: true,
    };
    const recruiter = await h.login('recruiter@wirky.test');
    await h.http().post('/api/v1/admin/events').set(bearer(recruiter)).send(body).expect(403);
    const delivery = await h.login('delivery@wirky.test');
    await h.http().get('/api/v1/admin/events').set(bearer(delivery)).expect(200);
    const salma = await h.login('salma.benali@wirky.test');
    await h.http().get('/api/v1/admin/events').set(bearer(salma)).expect(403);

    const created = await h
      .http()
      .post('/api/v1/admin/events')
      .set(bearer(hr))
      .send(body)
      .expect(201);
    expect(created.body).toMatchObject({ titleFr: 'Atelier Git avancé', attendees: [] });
    const feed = await h.http().get('/api/v1/feed').set(bearer(salma)).expect(200);
    expect(feed.body.data[0]).toMatchObject({
      title: 'Atelier Git avancé',
      eventId: created.body.id,
    });

    const past = await h
      .http()
      .post('/api/v1/admin/events')
      .set(bearer(hr))
      .send({ ...body, startsAt: new Date(Date.now() - 3_600_000).toISOString(), announce: false })
      .expect(400);
    expect(past.body.code).toBe('validation_failed');
  });

  it('refuses fewer places than people going, promotes the waiting list when places are added, and tells people when the place changes', async () => {
    const hr = await h.login('hr@wirky.test');
    const quiz = await eventId(hr, 'Quiz tech : IA et cloud');
    const detail = (await h.http().get(`/api/v1/admin/events/${quiz}`).set(bearer(hr)).expect(200))
      .body;
    expect(
      detail.attendees.filter((a: { status: string }) => a.status === 'waitlist'),
    ).toHaveLength(1);
    const form = {
      category: detail.category,
      titleFr: detail.titleFr,
      titleEn: detail.titleEn,
      descriptionFr: detail.descriptionFr,
      descriptionEn: detail.descriptionEn,
      entity: detail.entity,
      startsAt: detail.startsAt,
      endsAt: detail.endsAt,
      locationLabel: detail.locationLabel,
      address: detail.address,
      capacity: detail.capacity,
    };
    const tooFew = await h
      .http()
      .put(`/api/v1/admin/events/${quiz}`)
      .set(bearer(hr))
      .send({ ...form, capacity: 2 })
      .expect(409);
    expect(tooFew.body.code).toBe('event_capacity_below_registrations');

    const updated = await h
      .http()
      .put(`/api/v1/admin/events/${quiz}`)
      .set(bearer(hr))
      .send({ ...form, capacity: 10, locationLabel: 'Grande salle et en ligne' })
      .expect(200);
    expect(updated.body.attendees.every((a: { status: string }) => a.status === 'going')).toBe(
      true,
    );

    const salma = await h.login('salma.benali@wirky.test');
    const salmaNotes = await notes(salma, 'event_update');
    expect(salmaNotes.map((n) => n.title)).toContain('Une place s’est libérée');
    expect(salmaNotes.map((n) => n.title)).not.toContain('Événement modifié');
    const ines = await h.login('ines.fassi@wirky.test');
    expect((await notes(ines, 'event_update')).map((n) => n.title)).toContain('Événement modifié');
  });

  it('cancels an event: people registered are told, registration stops, and it is audited', async () => {
    const hr = await h.login('hr@wirky.test');
    const cake = await eventId(hr, 'Gâteau de bienvenue pour Salma');
    const cancelled = await h
      .http()
      .post(`/api/v1/admin/events/${cake}/cancel`)
      .set(bearer(hr))
      .send({ reason: 'L’arrivée de Salma est décalée.' })
      .expect(200);
    expect(cancelled.body).toMatchObject({ cancelled: true, registration: 'cancelled' });

    const omar = await h.login('omar.chraibi@wirky.test');
    const [note] = await notes(omar, 'event_update');
    expect(note).toMatchObject({ title: 'Événement annulé', link: `/events/${cake}` });
    expect(note!.body).toContain('décalée');

    const mehdi = await h.login('mehdi.kettani@wirky.test');
    expect((await register(mehdi, cake).expect(409)).body.code).toBe('event_cancelled');
    const seen = (await myEvents(mehdi)).find((e) => e.id === cake)!;
    expect(seen).toMatchObject({ cancelled: true, canLeave: false });

    const admin = await h.login('super.admin@wirky.test');
    const log = await h
      .http()
      .get(`/api/v1/admin/audit-log?entityId=${cake}`)
      .set(bearer(admin))
      .expect(200);
    expect(log.body.data.map((e: { action: string }) => e.action)).toEqual(
      expect.arrayContaining(['event.cancel', 'event.register', 'event.unregister']),
    );
  });
});
