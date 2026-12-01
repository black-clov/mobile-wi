import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Post = {
  id: string;
  kind: string;
  body: string;
  kudosKind: string | null;
  subject: { personId: string; name: string } | null;
  author: { name: string; subtitle: string | null };
  club: { id: string; name: string; icon: string } | null;
  photoUrl: string | null;
  mine: boolean;
  hidden: boolean;
};
type Club = { id: string; name: string; icon: string; memberCount: number; member: boolean };

async function colleague(token: string, search: string) {
  const res = await h
    .http()
    .get(`/api/v1/me/colleagues?search=${encodeURIComponent(search)}`)
    .set(bearer(token))
    .expect(200);
  return res.body as { id: string; name: string; subtitle: string | null }[];
}
const sendKudos = (token: string, body: object) =>
  h.http().post('/api/v1/feed/kudos').set(bearer(token)).send(body);
async function clubs(token: string, locale = 'fr'): Promise<Club[]> {
  const res = await h
    .http()
    .get('/api/v1/me/clubs')
    .set(bearer(token))
    .set('X-Locale', locale)
    .expect(200);
  return res.body;
}

describe('Step 3 · kudos (screen 11)', () => {
  it('finds current colleagues by name, never yourself, and needs two letters', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    expect((await colleague(salma, 'ines')).map((c) => c.name)).toEqual(['Inès Fassi']);
    expect(await colleague(salma, 'salma benali')).toEqual([]);
    expect((await colleague(salma, 'salma')).map((c) => c.name)).toEqual(['Salma El Amrani']);
    await h.http().get('/api/v1/me/colleagues?search=a').set(bearer(salma)).expect(400);
    const hr = await h.login('hr@wirky.test');
    await h.http().get('/api/v1/me/colleagues?search=ines').set(bearer(hr)).expect(403);
  });

  it('lets a collaborator thank a colleague; the colleague is notified and it shows on the wall', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const [ines] = await colleague(salma, 'Inès');
    const res = await sendKudos(salma, {
      colleagueId: ines!.id,
      kind: 'thanks',
      body: 'Merci pour la revue de code express !',
    }).expect(201);
    expect(res.body).toMatchObject({
      kind: 'kudos',
      kudosKind: 'thanks',
      subject: { name: 'Inès Fassi' },
      author: { name: 'Salma Benali' },
      mine: true,
    });

    const inesToken = await h.login('ines.fassi@wirky.test');
    const notes = await h.http().get('/api/v1/me/notifications').set(bearer(inesToken)).expect(200);
    expect(notes.body.data.find((n: { type: string }) => n.type === 'kudos')).toMatchObject({
      title: '🙏 Salma Benali vous envoie un kudos',
      link: `/feed/${res.body.id}`,
    });
    const wall = await h.http().get('/api/v1/feed?kind=kudos').set(bearer(inesToken)).expect(200);
    expect(wall.body.data[0]).toMatchObject({ id: res.body.id, mine: false });
    expect(wall.body.data.every((p: Post) => p.kind === 'kudos')).toBe(true);
  });

  it('refuses kudos to yourself, to a staff member or a stranger, and staff cannot send kudos', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const me = await h.http().get('/api/v1/me').set(bearer(omar)).expect(200);
    await sendKudos(omar, { colleagueId: me.body.person.id, kind: 'thanks', body: 'Moi' }).expect(
      404,
    );
    await sendKudos(omar, {
      colleagueId: '00000000-0000-4000-8000-000000000000',
      kind: 'thanks',
      body: 'Personne',
    }).expect(404);
    await sendKudos(omar, { colleagueId: me.body.person.id, kind: 'nope', body: 'x' }).expect(400);
    const hr = await h.login('hr@wirky.test');
    const [ines] = await colleague(omar, 'Inès');
    await sendKudos(hr, { colleagueId: ines!.id, kind: 'thanks', body: 'RH' }).expect(403);
    // Staff publish other kinds, never kudos.
    await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({ kind: 'kudos', body: 'Bravo' })
      .expect(400);
  });

  it('allows ten kudos a day, then answers 429', async () => {
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const [ines] = await colleague(mehdi, 'Inès');
    for (let i = 0; i < 10; i++)
      await sendKudos(mehdi, {
        colleagueId: ines!.id,
        kind: 'well_done',
        body: `Bravo ${i}`,
      }).expect(201);
    const res = await sendKudos(mehdi, {
      colleagueId: ines!.id,
      kind: 'well_done',
      body: 'Encore',
    }).expect(429);
    expect(res.body.code).toBe('kudos_daily_limit');
  });

  it('lets the author delete their kudos and HR hide any kudos; nobody else can delete it', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const [rita] = await colleague(omar, 'Rita');
    const k = await sendKudos(omar, {
      colleagueId: rita!.id,
      kind: 'teamwork',
      body: 'Obrigado Rita!',
    }).expect(201);
    const salma = await h.login('salma.benali@wirky.test');
    await h.http().delete(`/api/v1/feed/${k.body.id}`).set(bearer(salma)).expect(404);
    const hr = await h.login('hr@wirky.test');
    const hidden = await h
      .http()
      .patch(`/api/v1/admin/posts/${k.body.id}`)
      .set(bearer(hr))
      .send({ hidden: true })
      .expect(200);
    expect(hidden.body.hidden).toBe(true);
    await h
      .http()
      .patch(`/api/v1/admin/posts/${k.body.id}`)
      .set(bearer(hr))
      .send({ hidden: false })
      .expect(200);

    await h.http().delete(`/api/v1/feed/${k.body.id}`).set(bearer(omar)).expect(200);
    await h.http().get(`/api/v1/feed/${k.body.id}`).set(bearer(salma)).expect(404);
    // Only kudos can be deleted by their author: the welcome post cannot.
    const feed = await h.http().get('/api/v1/feed?kind=new_joiner').set(bearer(salma)).expect(200);
    await h.http().delete(`/api/v1/feed/${feed.body.data[0].id}`).set(bearer(salma)).expect(404);
  });

  it('words the comment notification for kudos', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const wall = await h.http().get('/api/v1/feed?kind=kudos').set(bearer(salma)).expect(200);
    const forMehdi = (wall.body.data as Post[]).find((p) => p.subject?.name === 'Mehdi Kettani')!;
    await h
      .http()
      .post(`/api/v1/feed/${forMehdi.id}/comments`)
      .set(bearer(salma))
      .send({ body: 'Bien mérité !' })
      .expect(201);
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const notes = await h.http().get('/api/v1/me/notifications').set(bearer(mehdi)).expect(200);
    expect(notes.body.data.find((n: { type: string }) => n.type === 'post_comment').title).toBe(
      'Nouveau commentaire sur votre kudos',
    );
  });
});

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
    const rita = await h.login('rita.sousa@wirky.test');
    expect((await clubs(rita)).map((c) => c.name)).toEqual(['Club gaming']);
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

    const rita = await h.login('rita.sousa@wirky.test');
    await h.http().put(`/api/v1/me/clubs/${running.id}/membership`).set(bearer(rita)).expect(404);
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
