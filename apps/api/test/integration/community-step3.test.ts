import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { bearer, createColleague, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Post = {
  id: string;
  kind: string;
  body: string;
  subject: { personId: string; name: string } | null;
  author: { name: string; subtitle: string | null };
  club: { id: string; name: string; icon: string } | null;
  photoUrl: string | null;
  mine: boolean;
  hidden: boolean;
};
type Club = {
  id: string;
  name: string;
  icon: string;
  memberCount: number;
  member: boolean;
  leader: boolean;
  usualPlace: string | null;
  nextMeetup: { id: string; title: string; startsAt: string } | null;
};
type Voter = { personId: string; firstName: string; name: string; photoUrl: string | null };
type Meetup = {
  id: string;
  title: string;
  place: string;
  mapUrl: string | null;
  capacity: number | null;
  cancelled: boolean;
  full: boolean;
  goingCount: number;
  going: Voter[];
  notGoingCount: number;
  notGoing: Voter[];
  myAnswer: 'yes' | 'no' | null;
  createdBy: string;
};
type Note = { type: string; title: string; body: string; link: string | null };

async function clubs(token: string, locale = 'fr'): Promise<Club[]> {
  const res = await h
    .http()
    .get('/api/v1/me/clubs')
    .set(bearer(token))
    .set('X-Locale', locale)
    .expect(200);
  return res.body;
}

describe('Step 3 · clubs and club posts (screen 11)', () => {
  it('lists the clubs of my entity with member counts, in my language', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const list = await clubs(salma);
    expect(list.map((c) => [c.name, c.memberCount, c.member])).toEqual([
      ['Club football', 3, true],
      ['Club gaming', 2, false],
      ['Club running', 1, false],
    ]);
    expect((await clubs(salma, 'en')).map((c) => c.name)).toContain('Running club');
    const gaming = (await clubs(salma)).find((c) => c.icon === 'gaming')!;
    expect(gaming.usualPlace).toBe('Espace détente, bureau de Casablanca (PS5)');
    expect(gaming.nextMeetup).toMatchObject({ title: 'Tournoi FIFA' });
    // Clubs of another entity (none in the Morocco-only demo data) are not offered.
    const { token: ana } = await createColleague(h, 'ana.costa@wirky.test');
    expect(await clubs(ana)).toEqual([]);
  });

  it('joins and leaves a club; other entities answer 404', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const running = (await clubs(salma)).find((c) => c.icon === 'running')!;
    const joined = await h
      .http()
      .put(`/api/v1/me/clubs/${running.id}/membership`)
      .set(bearer(salma))
      .expect(200);
    expect(joined.body).toMatchObject({ member: true, memberCount: 2 });
    await h.http().put(`/api/v1/me/clubs/${running.id}/membership`).set(bearer(salma)).expect(200);
    const left = await h
      .http()
      .delete(`/api/v1/me/clubs/${running.id}/membership`)
      .set(bearer(salma))
      .expect(200);
    expect(left.body).toMatchObject({ member: false, memberCount: 1 });

    const { token: ana } = await createColleague(h, 'ana.costa2@wirky.test');
    await h.http().put(`/api/v1/me/clubs/${running.id}/membership`).set(bearer(ana)).expect(404);
    await h.http().get(`/api/v1/me/clubs/${running.id}`).set(bearer(ana)).expect(404);
  });

  it('lets HR manage clubs and see members; archived clubs disappear from the app', async () => {
    const recruiter = await h.login('recruiter@wirky.test');
    await h
      .http()
      .post('/api/v1/admin/clubs')
      .set(bearer(recruiter))
      .send({ icon: 'reading', nameFr: 'Club lecture' })
      .expect(403);
    const hr = await h.login('hr@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/admin/clubs')
      .set(bearer(hr))
      .send({ icon: 'reading', nameFr: 'Club lecture', nameEn: 'Book club' })
      .expect(201);
    expect(created.body).toMatchObject({ name: 'Club lecture', members: [], archived: false });

    const football = (
      await h.http().get('/api/v1/admin/clubs').set(bearer(hr)).expect(200)
    ).body.find((c: { icon: string }) => c.icon === 'football');
    const detail = await h
      .http()
      .get(`/api/v1/admin/clubs/${football.id}`)
      .set(bearer(hr))
      .expect(200);
    expect(detail.body.members.map((m: { name: string }) => m.name)).toEqual([
      'Omar Chraibi',
      'Mehdi Kettani',
      'Salma Benali',
    ]);

    await h
      .http()
      .put(`/api/v1/admin/clubs/${created.body.id}`)
      .set(bearer(hr))
      .send({ icon: 'reading', nameFr: 'Club lecture', archived: true })
      .expect(200);
    const omar = await h.login('omar.chraibi@wirky.test');
    expect((await clubs(omar)).map((c) => c.name)).not.toContain('Club lecture');
    await h
      .http()
      .put(`/api/v1/me/clubs/${created.body.id}/membership`)
      .set(bearer(omar))
      .expect(404);
  });

  it('lets HR publish a club post with a photo; it needs its club and shows on the wall', async () => {
    const hr = await h.login('hr@wirky.test');
    const running = (
      await h.http().get('/api/v1/admin/clubs').set(bearer(hr)).expect(200)
    ).body.find((c: { icon: string }) => c.icon === 'running');
    await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({ kind: 'club', body: 'Sans club' })
      .expect(400);
    const post = await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({ kind: 'club', clubId: running.id, title: '10 km bouclés', body: 'Bravo à tous.' })
      .expect(201);
    expect(post.body.club).toMatchObject({ id: running.id, name: 'Club running', icon: 'running' });

    const salma = await h.login('salma.benali@wirky.test');
    const wall = await h
      .http()
      .get(`/api/v1/feed?kind=club&clubId=${running.id}`)
      .set(bearer(salma))
      .expect(200);
    expect(wall.body.data.map((p: Post) => p.id)).toEqual([post.body.id]);
    // The seeded football post carries its team photo.
    const all = await h.http().get('/api/v1/feed?kind=club').set(bearer(salma)).expect(200);
    const footballPost = (all.body.data as Post[]).find((p) => p.club?.icon === 'football')!;
    expect(footballPost.photoUrl).toMatch(/^memory:\/\/seed\/.+\.png$/);
  });
});

const clubByIcon = async (token: string, icon: string) =>
  (await clubs(token)).find((c) => c.icon === icon)!;
const detail = async (token: string, id: string) =>
  (await h.http().get(`/api/v1/me/clubs/${id}`).set(bearer(token)).expect(200)).body as Club & {
    meetups: Meetup[];
  };
const answer = (token: string, clubId: string, meetupId: string, a: 'yes' | 'no') =>
  h
    .http()
    .put(`/api/v1/me/clubs/${clubId}/meetups/${meetupId}/answer`)
    .set(bearer(token))
    .send({ answer: a });
async function notes(token: string, type: string): Promise<Note[]> {
  const res = await h.http().get('/api/v1/me/notifications').set(bearer(token)).expect(200);
  return (res.body.data as Note[]).filter((n) => n.type === type);
}
const inDays = (days: number) =>
  new Date(h.get(Clock).now().getTime() + days * 86_400_000).toISOString();

describe('Step 3 · club matches and sessions (screen 11)', () => {
  it('shows members the next match with its place, places and who is coming; non-members see no matches', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const football = await clubByIcon(salma, 'football');
    expect(football).toMatchObject({ member: true, leader: false });
    const d = await detail(salma, football.id);
    expect(d.meetups).toHaveLength(1);
    expect(d.meetups[0]).toMatchObject({
      title: 'Match à cinq',
      capacity: 10,
      goingCount: 2,
      myAnswer: null,
      createdBy: 'Omar Chraibi',
    });
    expect(d.meetups[0]!.mapUrl).toMatch(/^https:\/\//);
    expect(d.meetups[0]!.going.map((g) => g.name)).toEqual(['Omar Chraibi', 'Mehdi Kettani']);

    const gaming = await clubByIcon(salma, 'gaming');
    expect((await detail(salma, gaming.id)).meetups).toEqual([]);
  });

  it('lets a member answer « Je viens » then « Je ne viens pas »; only members answer, others get 404', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const football = await clubByIcon(salma, 'football');
    const m = (await detail(salma, football.id)).meetups[0]!;
    const yes = await answer(salma, football.id, m.id, 'yes').expect(200);
    expect(yes.body).toMatchObject({ myAnswer: 'yes', goingCount: 3 });
    // Like a WhatsApp poll: first names (and photos) on each side, the latest answer last.
    expect((yes.body as Meetup).going.map((v) => v.firstName)).toEqual(['Omar', 'Mehdi', 'Salma']);
    expect((yes.body as Meetup).going[2]).toMatchObject({ name: 'Salma Benali', photoUrl: null });
    expect((await answer(salma, football.id, m.id, 'yes').expect(200)).body.goingCount).toBe(3);
    const no = await answer(salma, football.id, m.id, 'no').expect(200);
    expect(no.body).toMatchObject({ myAnswer: 'no', goingCount: 2, notGoingCount: 1 });
    expect((no.body as Meetup).going.map((v) => v.firstName)).toEqual(['Omar', 'Mehdi']);
    expect((no.body as Meetup).notGoing.map((v) => v.firstName)).toEqual(['Salma']);

    const ines = await h.login('ines.fassi@wirky.test');
    await answer(ines, football.id, m.id, 'yes').expect(404);
    await answer(salma, football.id, '00000000-0000-4000-8000-000000000000', 'yes').expect(404);
    const gaming = await clubByIcon(ines, 'gaming');
    // A match of another club, through this club's URL, is not found.
    await answer(ines, gaming.id, m.id, 'yes').expect(404);
  });

  it('lets a leader propose a match; members are told, places are counted, and only leaders can do it', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const football = await clubByIcon(omar, 'football');
    expect(football.leader).toBe(true);
    const body = {
      title: 'Match du samedi',
      startsAt: inDays(4),
      place: 'Terrain à cinq, Casablanca',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Casablanca',
      capacity: 2,
    };
    const salma = await h.login('salma.benali@wirky.test');
    await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(salma))
      .send(body)
      .expect(403);
    await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(omar))
      .send({ ...body, mapUrl: 'http://example.com' })
      .expect(400);
    await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(omar))
      .send({ ...body, startsAt: inDays(-1) })
      .expect(409);
    const created = await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(omar))
      .send(body)
      .expect(201);
    expect(created.body).toMatchObject({ title: 'Match du samedi', goingCount: 0, full: false });
    expect((await notes(salma, 'club_meetup'))[0]).toMatchObject({
      title: 'Club football : Match du samedi',
      link: `/community/${football.id}`,
    });
    expect(await notes(omar, 'club_meetup')).toEqual([]);

    const mehdi = await h.login('mehdi.kettani@wirky.test');
    await answer(omar, football.id, created.body.id, 'yes').expect(200);
    const full = await answer(mehdi, football.id, created.body.id, 'yes').expect(200);
    expect(full.body).toMatchObject({ goingCount: 2, full: true });
    const refused = await answer(salma, football.id, created.body.id, 'yes').expect(409);
    expect(refused.body.code).toBe('meetup_full');
    // Saying no frees a place.
    await answer(mehdi, football.id, created.body.id, 'no').expect(200);
    await answer(salma, football.id, created.body.id, 'yes').expect(200);
  });

  it('lets a leader cancel a match; those coming are told and answers close', async () => {
    const ines = await h.login('ines.fassi@wirky.test');
    const gaming = await clubByIcon(ines, 'gaming');
    const m = (await detail(ines, gaming.id)).meetups[0]!;
    const rania = await h.login('rania.tazi@wirky.test');
    await answer(rania, gaming.id, m.id, 'yes').expect(200);
    await h
      .http()
      .post(`/api/v1/me/clubs/${gaming.id}/meetups/${m.id}/cancel`)
      .set(bearer(rania))
      .send({ reason: 'Non' })
      .expect(403);
    const cancelled = await h
      .http()
      .post(`/api/v1/me/clubs/${gaming.id}/meetups/${m.id}/cancel`)
      .set(bearer(ines))
      .send({ reason: 'La PS5 est en réparation.' })
      .expect(201);
    expect(cancelled.body).toMatchObject({
      cancelled: true,
      cancelReason: 'La PS5 est en réparation.',
    });
    expect((await notes(rania, 'club_meetup'))[0]).toMatchObject({
      title: 'Annulé : Tournoi FIFA',
      body: 'La PS5 est en réparation.',
    });
    const closed = await answer(rania, gaming.id, m.id, 'no').expect(409);
    expect(closed.body.code).toBe('meetup_closed');
    expect((await clubByIcon(rania, 'gaming')).nextMeetup).toBeNull();
  });

  it('lets a leader post club news in the feed and delete it; HR can hide it', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const football = await clubByIcon(omar, 'football');
    const salma = await h.login('salma.benali@wirky.test');
    await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/posts`)
      .set(bearer(salma))
      .send({ body: 'Pas leader' })
      .expect(403);
    const post = await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/posts`)
      .set(bearer(omar))
      .send({ title: 'Nouveaux maillots', body: 'Ils arrivent jeudi.' })
      .expect(201);
    const wall = await h
      .http()
      .get(`/api/v1/feed?kind=club&clubId=${football.id}`)
      .set(bearer(salma))
      .expect(200);
    const shown = (wall.body.data as Post[]).find((p) => p.id === post.body.id)!;
    expect(shown).toMatchObject({ title: 'Nouveaux maillots', author: { name: 'Omar Chraibi' } });
    await h.http().delete(`/api/v1/feed/${post.body.id}`).set(bearer(salma)).expect(404);
    await h.http().delete(`/api/v1/feed/${post.body.id}`).set(bearer(omar)).expect(200);
  });

  it('lets HR name and remove leaders among members, and cancel a match from the back-office', async () => {
    const hr = await h.login('hr@wirky.test');
    const list = (await h.http().get('/api/v1/admin/clubs').set(bearer(hr)).expect(200)).body;
    const football = list.find((c: { icon: string }) => c.icon === 'football');
    expect(football.leaderCount).toBe(1);
    const salma = await h.login('salma.benali@wirky.test');
    const salmaId = (await h.http().get('/api/v1/me').set(bearer(salma)).expect(200)).body.person
      .id;
    const named = await h
      .http()
      .put(`/api/v1/admin/clubs/${football.id}/members/${salmaId}/leader`)
      .set(bearer(hr))
      .send({ leader: true })
      .expect(200);
    expect(named.body.leaderCount).toBe(2);
    expect((await clubByIcon(salma, 'football')).leader).toBe(true);
    const ines = await h.login('ines.fassi@wirky.test');
    const inesId = (await h.http().get('/api/v1/me').set(bearer(ines)).expect(200)).body.person.id;
    await h
      .http()
      .put(`/api/v1/admin/clubs/${football.id}/members/${inesId}/leader`)
      .set(bearer(hr))
      .send({ leader: true })
      .expect(404);
    const recruiter = await h.login('recruiter@wirky.test');
    await h
      .http()
      .put(`/api/v1/admin/clubs/${football.id}/members/${salmaId}/leader`)
      .set(bearer(recruiter))
      .send({ leader: false })
      .expect(403);
    await h
      .http()
      .put(`/api/v1/admin/clubs/${football.id}/members/${salmaId}/leader`)
      .set(bearer(hr))
      .send({ leader: false })
      .expect(200);

    const d = (await h.http().get(`/api/v1/admin/clubs/${football.id}`).set(bearer(hr)).expect(200))
      .body;
    expect(d.members.find((m: { name: string }) => m.name === 'Omar Chraibi').leader).toBe(true);
    const next = d.meetups.find((m: Meetup) => m.title === 'Match à cinq');
    const res = await h
      .http()
      .post(`/api/v1/admin/clubs/${football.id}/meetups/${next.id}/cancel`)
      .set(bearer(hr))
      .send({ reason: 'Terrain indisponible.' })
      .expect(201);
    expect(res.body.cancelled).toBe(true);
    expect((await notes(salma, 'club_meetup')).map((n) => n.title)).not.toContain(
      'Annulé : Match à cinq',
    );
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    expect((await notes(mehdi, 'club_meetup')).map((n) => n.title)).toContain(
      'Annulé : Match à cinq',
    );
  });
});

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000' +
    '1f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);
async function upload(token: string, name: string, mimeType: string, body: Buffer) {
  const up = await h
    .http()
    .post('/api/v1/files/upload-url')
    .set(bearer(token))
    .send({ fileName: name, mimeType, sizeBytes: body.length })
    .expect(201);
  h.objects.set(String(up.body.uploadUrl).replace('memory://', ''), body);
  return up.body.fileId as string;
}

describe('Football matches with teams', () => {
  it('turns players per team into places, and only organizers see who has not answered', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const football = await clubByIcon(omar, 'football');
    const created = await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(omar))
      .send({
        title: 'Match à sept',
        startsAt: inDays(6),
        place: 'Terrain à sept, Casablanca',
        playersPerTeam: 7,
        capacity: 3, // ignored: the two teams make the places
      })
      .expect(201);
    expect(created.body).toMatchObject({ playersPerTeam: 7, capacity: 14 });
    // The organizer sees each member's status, including those who have not answered.
    expect(created.body.noAnswer.map((v: Voter) => v.firstName).sort()).toEqual([
      'Mehdi',
      'Omar',
      'Salma',
    ]);

    const salma = await h.login('salma.benali@wirky.test');
    const answered = await answer(salma, football.id, created.body.id, 'yes').expect(200);
    expect(answered.body.noAnswer).toBeNull();
    expect(answered.body.going[0]).toMatchObject({ firstName: 'Salma' });
    expect(answered.body.going[0].answeredAt).toMatch(/^\d{4}-/);

    const forOmar = (await detail(omar, football.id)).meetups.find(
      (m) => m.title === 'Match à sept',
    )!;
    expect(
      (forOmar as unknown as { noAnswer: Voter[] }).noAnswer.map((v) => v.firstName).sort(),
    ).toEqual(['Mehdi', 'Omar']);
    await h
      .http()
      .post(`/api/v1/me/clubs/${football.id}/meetups`)
      .set(bearer(omar))
      .send({ title: 'Trop', startsAt: inDays(6), place: 'X', playersPerTeam: 12 })
      .expect(400);
  });
});

describe('Profile photo (shown on club answers)', () => {
  it('lets a collaborator add a photo, shows it to club members, and removes it', async () => {
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const pdf = await upload(mehdi, 'me.png', 'image/png', Buffer.from('%PDF-1.4\n%%EOF\n'));
    const bad = await h.http().put('/api/v1/me/photo').set(bearer(mehdi)).send({ fileId: pdf });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('file_type_rejected');

    const fileId = await upload(mehdi, 'me.png', 'image/png', PNG);
    const me = await h
      .http()
      .put('/api/v1/me/photo')
      .set(bearer(mehdi))
      .send({ fileId })
      .expect(200);
    expect(me.body.person.photoUrl).toMatch(/^memory:\/\/uploads\/.+\.png$/);

    const omar = await h.login('omar.chraibi@wirky.test');
    const football = await clubByIcon(omar, 'football');
    const m = (await detail(omar, football.id)).meetups.find((x) => x.title === 'Match à cinq')!;
    expect(m.going.find((v) => v.firstName === 'Mehdi')!.photoUrl).toMatch(/^memory:\/\//);

    // Someone else's upload cannot become my photo.
    const omarFile = await upload(omar, 'o.png', 'image/png', PNG);
    await h
      .http()
      .put('/api/v1/me/photo')
      .set(bearer(mehdi))
      .send({ fileId: omarFile })
      .expect(404);
    const hr = await h.login('hr@wirky.test');
    await h.http().put('/api/v1/me/photo').set(bearer(hr)).send({ fileId }).expect(403);

    const removed = await h.http().delete('/api/v1/me/photo').set(bearer(mehdi)).expect(200);
    expect(removed.body.person.photoUrl).toBeNull();
  });
});
