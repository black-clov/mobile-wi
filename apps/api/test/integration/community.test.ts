import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { bearer, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000' +
    '1f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);

describe('Step 1 · welcome and first day', () => {
  it('shows the new joiner their start date, job, HR contact and what is left to do', async () => {
    const salma = await h.login('salma.elamrani@wirky.test');
    const res = await h
      .http()
      .get('/api/v1/me/welcome')
      .set(bearer(salma))
      .set('X-Locale', 'fr')
      .expect(200);
    expect(res.body).toMatchObject({
      firstName: 'Salma',
      jobTitle: 'QA Engineer',
      hasFirstDayPlan: true,
    });
    expect(res.body.hrContact).toMatchObject({ name: 'Nadia Bennani' });
    expect(res.body.hrContact.welcomeNote).toContain('premier jour');
    expect(res.body.onboarding).toMatchObject({ done: 4, total: 6 });
    expect(res.body.onboarding.remaining).toEqual(['Diplôme le plus élevé']);
    expect(res.body.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns the first-day plan with its schedule in order', async () => {
    const salma = await h.login('salma.elamrani@wirky.test');
    const res = await h.http().get('/api/v1/me/first-day').set(bearer(salma)).expect(200);
    expect(res.body.plan).toMatchObject({ arrivalTime: '09:30', bring: ['Votre CIN (original)'] });
    expect(res.body.plan.items.map((i: { time: string }) => i.time)).toEqual([
      '09:30',
      '10:30',
      '11:30',
      '14:00',
    ]);
    expect(res.body.plan.items[1].highlight).toBe(true);
  });

  it('lets HR save a plan, which also moves the onboarding first-day date', async () => {
    const hr = await h.login('hr@wirky.test');
    const people = (
      await h.http().get('/api/v1/admin/people?search=Berrada').set(bearer(hr)).expect(200)
    ).body.data;
    const yassine = people[0].id;
    await h
      .http()
      .put(`/api/v1/admin/people/${yassine}/first-day`)
      .set(bearer(hr))
      .send({ date: '2027-01-11', locationLabel: 'Bureaux WIRKY', arrivalTime: '9h30', items: [] })
      .expect(400);
    const saved = await h
      .http()
      .put(`/api/v1/admin/people/${yassine}/first-day`)
      .set(bearer(hr))
      .send({
        date: '2027-01-11',
        locationLabel: 'Bureaux WIRKY',
        arrivalTime: '09:00',
        bring: ['CIN'],
        items: [{ time: '09:00', title: 'Accueil' }],
      })
      .expect(200);
    expect(saved.body.plan).toMatchObject({ date: '2027-01-11', arrivalTime: '09:00' });
    const me = await h.login('yassine.berrada@wirky.test');
    const welcome = await h.http().get('/api/v1/me/welcome').set(bearer(me)).expect(200);
    expect(welcome.body.startDate).toBe('2027-01-11');
    // Recruiters can read but not edit plans.
    const recruiter = await h.login('recruiter@wirky.test');
    await h
      .http()
      .get(`/api/v1/admin/people/${yassine}/welcome`)
      .set(bearer(recruiter))
      .expect(200);
    await h
      .http()
      .put(`/api/v1/admin/people/${yassine}/first-day`)
      .set(bearer(recruiter))
      .send({ date: '2027-01-11', locationLabel: 'x', arrivalTime: '09:00' })
      .expect(403);
  });

  it('lets a staff member write the welcome note shown to the people they follow', async () => {
    const nadia = await h.login('recruiter@wirky.test');
    await h
      .http()
      .patch('/api/v1/me')
      .set(bearer(nadia))
      .send({ welcomeNote: 'Bienvenue, je suis là pour vous.' })
      .expect(200);
    const salma = await h.login('salma.elamrani@wirky.test');
    const res = await h.http().get('/api/v1/me/welcome').set(bearer(salma)).expect(200);
    expect(res.body.hrContact.welcomeNote).toBe('Bienvenue, je suis là pour vous.');
  });
});

describe('Step 1 · company feed', () => {
  it('is for every collaborator, new hires included, and staff (ADR 0011)', async () => {
    const newHire = await h.login('salma.elamrani@wirky.test');
    const res = await h.http().get('/api/v1/feed').set(bearer(newHire)).expect(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    await h.http().get('/api/v1/feed').expect(401);
  });

  it('lists posts newest first with reaction counts and my reactions', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const res = await h.http().get('/api/v1/feed').set(bearer(omar)).expect(200);
    expect(res.body.data.map((p: { kind: string }) => p.kind)).toEqual([
      'new_joiner',
      'club', // step 3: the gaming club leader's tournament news (screen 11)
      'announcement',
      'announcement', // step 3: the ftour, linked to its event
      'club', // step 3: club news from the football club leader (screen 11)
      'general',
    ]);
    const welcome = res.body.data[0];
    expect(welcome.subject).toMatchObject({ name: 'Yassine Berrada' });
    expect(welcome.reactions).toEqual({ congrats: 7, welcome: 4, clap: 2, love: 3 });
    expect(welcome.commentCount).toBe(3);
    expect(welcome.myReactions).toEqual(['congrats']);
  });

  it('toggles a reaction and adds a comment; the welcomed person is notified', async () => {
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const list = await h.http().get('/api/v1/feed').set(bearer(mehdi)).expect(200);
    const id = list.body.data[0].id;
    const on = await h
      .http()
      .post(`/api/v1/feed/${id}/reactions`)
      .set(bearer(mehdi))
      .send({ kind: 'welcome' })
      .expect(200);
    expect(on.body.reactions.welcome).toBe(5);
    expect(on.body.myReactions).toContain('welcome');
    const off = await h
      .http()
      .post(`/api/v1/feed/${id}/reactions`)
      .set(bearer(mehdi))
      .send({ kind: 'welcome' })
      .expect(200);
    expect(off.body.reactions.welcome).toBe(4);
    await h
      .http()
      .post(`/api/v1/feed/${id}/reactions`)
      .set(bearer(mehdi))
      .send({ kind: 'hug' })
      .expect(400);

    await h
      .http()
      .post(`/api/v1/feed/${id}/comments`)
      .set(bearer(mehdi))
      .send({ body: '   ' })
      .expect(400);
    await h
      .http()
      .post(`/api/v1/feed/${id}/comments`)
      .set(bearer(mehdi))
      .send({ body: 'Bienvenue Yassine !' })
      .expect(201);
    const detail = await h.http().get(`/api/v1/feed/${id}`).set(bearer(mehdi)).expect(200);
    expect(detail.body.comments).toHaveLength(4);
    expect(detail.body.comments.at(-1)).toMatchObject({
      body: 'Bienvenue Yassine !',
      mine: true,
      author: { name: 'Mehdi Kettani', subtitle: 'Backend Developer' },
    });

    const yassine = await h.login('yassine.berrada@wirky.test');
    const notes = await h.http().get('/api/v1/me/notifications').set(bearer(yassine)).expect(200);
    expect(notes.body.data[0]).toMatchObject({ type: 'post_comment', link: `/feed/${id}` });
  });

  it('only lets authors delete their own comments', async () => {
    const mehdi = await h.login('mehdi.kettani@wirky.test');
    const omar = await h.login('omar.chraibi@wirky.test');
    const id = (await h.http().get('/api/v1/feed').set(bearer(mehdi))).body.data[0].id;
    const mine = (await h.http().get(`/api/v1/feed/${id}`).set(bearer(mehdi))).body.comments.find(
      (c: { mine: boolean }) => c.mine,
    );
    await h.http().delete(`/api/v1/feed/comments/${mine.id}`).set(bearer(omar)).expect(403);
    await h.http().delete(`/api/v1/feed/comments/${mine.id}`).set(bearer(mehdi)).expect(200);
    const after = await h.http().get(`/api/v1/feed/${id}`).set(bearer(mehdi)).expect(200);
    expect(after.body.comments.some((c: { id: string }) => c.id === mine.id)).toBe(false);
  });

  it('publishes a new-joiner post only with consent, with a checked photo, and notifies the person', async () => {
    const hr = await h.login('hr@wirky.test');
    const consultant = await h.login('omar.chraibi@wirky.test');
    const salmaPerson = (
      await h.http().get('/api/v1/admin/people?search=El%20Amrani').set(bearer(hr))
    ).body.data[0];
    await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(consultant))
      .send({ kind: 'general', body: 'Hello' })
      .expect(403);
    await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({ kind: 'new_joiner', body: 'Bienvenue', subjectPersonId: salmaPerson.id })
      .expect(400);

    const up = await h
      .http()
      .post('/api/v1/files/upload-url')
      .set(bearer(hr))
      .send({ fileName: 'cake.png', mimeType: 'image/png', sizeBytes: PNG.length })
      .expect(201);
    h.objects.set(String(up.body.uploadUrl).replace('memory://', ''), PNG);
    const created = await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({
        kind: 'new_joiner',
        body: 'Souhaitons la bienvenue à Salma El Amrani !',
        subjectPersonId: salmaPerson.id,
        photoFileId: up.body.fileId,
        consentConfirmed: true,
      })
      .expect(201);
    expect(created.body).toMatchObject({ kind: 'new_joiner', subject: { firstName: 'Salma' } });
    expect(created.body.photoUrl).toContain('memory://');

    const salma = await h.login('salma.elamrani@wirky.test');
    const notes = await h.http().get('/api/v1/me/notifications').set(bearer(salma)).expect(200);
    expect(notes.body.data[0]).toMatchObject({ type: 'welcome_post' });
  });

  it('refuses a non-image as a post photo (magic bytes)', async () => {
    const hr = await h.login('hr@wirky.test');
    const pdf = Buffer.from('%PDF-1.4\n%x\n');
    const up = await h
      .http()
      .post('/api/v1/files/upload-url')
      .set(bearer(hr))
      .send({ fileName: 'x.png', mimeType: 'image/png', sizeBytes: pdf.length })
      .expect(201);
    h.objects.set(String(up.body.uploadUrl).replace('memory://', ''), pdf);
    const res = await h
      .http()
      .post('/api/v1/admin/posts')
      .set(bearer(hr))
      .send({ kind: 'general', body: 'Photo', photoFileId: up.body.fileId });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('file_type_rejected');
  });

  it('lets HR hide a post or a comment; hidden content disappears for everyone else (audited)', async () => {
    const hr = await h.login('hr@wirky.test');
    const omar = await h.login('omar.chraibi@wirky.test');
    const announcement = (await h.http().get('/api/v1/feed').set(bearer(omar))).body.data.find(
      (p: { kind: string }) => p.kind === 'announcement',
    );
    await h
      .http()
      .patch(`/api/v1/admin/posts/${announcement.id}`)
      .set(bearer(hr))
      .send({ hidden: true })
      .expect(200);
    const after = await h.http().get('/api/v1/feed').set(bearer(omar)).expect(200);
    expect(after.body.data.some((p: { id: string }) => p.id === announcement.id)).toBe(false);
    await h.http().get(`/api/v1/feed/${announcement.id}`).set(bearer(omar)).expect(404);
    const modView = await h
      .http()
      .get('/api/v1/feed?includeHidden=true')
      .set(bearer(hr))
      .expect(200);
    expect(modView.body.data.find((p: { id: string }) => p.id === announcement.id).hidden).toBe(
      true,
    );

    const welcome = (await h.http().get('/api/v1/feed').set(bearer(omar))).body.data.find(
      (p: { kind: string; subject: { name: string } | null }) =>
        p.subject?.name === 'Yassine Berrada',
    );
    const comment = (await h.http().get(`/api/v1/feed/${welcome.id}`).set(bearer(omar))).body
      .comments[0];
    await h
      .http()
      .patch(`/api/v1/admin/comments/${comment.id}`)
      .set(bearer(hr))
      .send({ hidden: true })
      .expect(200);
    const detail = await h.http().get(`/api/v1/feed/${welcome.id}`).set(bearer(omar)).expect(200);
    expect(detail.body.comments.some((c: { id: string }) => c.id === comment.id)).toBe(false);

    const admin = await h.login('super.admin@wirky.test');
    const log = await h
      .http()
      .get(`/api/v1/admin/audit-log?entityId=${announcement.id}`)
      .set(bearer(admin))
      .expect(200);
    expect(log.body.data.map((e: { action: string }) => e.action)).toContain('post.hide');
  });
});

describe('ADR 0011 · a new hire becomes active the day after their first day', () => {
  it('shows the arrival as before / today, then switches to active automatically', async () => {
    const clock = h.get(Clock);
    const salma = await h.login('salma.elamrani@wirky.test');
    const welcome = async () =>
      (await h.http().get('/api/v1/me/welcome').set(bearer(salma)).expect(200)).body;
    const status = async () =>
      (await h.http().get('/api/v1/me').set(bearer(salma)).expect(200)).body.person.status;

    const before = await welcome();
    expect(before.arrival).toBe('before');
    const days = Math.round(
      (Date.parse(before.startDate) - Date.parse(clock.today())) / 86_400_000,
    );
    try {
      clock.travel(days * 86_400_000);
      expect((await welcome()).arrival).toBe('today');
      await h.runJob('people.activate-new-hires');
      expect(await status()).toBe('onboarding');

      clock.travel(86_400_000);
      expect((await welcome()).arrival).toBe('after');
      expect(await h.runJob('people.activate-new-hires')).toMatchObject({ activated: 1 });
      expect(await status()).toBe('active');
      // Idempotent: running again changes nothing.
      expect(await h.runJob('people.activate-new-hires')).toMatchObject({ activated: 0 });
    } finally {
      clock.reset();
    }
  });
});
