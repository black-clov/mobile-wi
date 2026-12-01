import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { bearer, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Note = { type: string; title: string; body: string; link: string | null };
async function notes(token: string, type: string): Promise<Note[]> {
  const res = await h.http().get('/api/v1/me/notifications').set(bearer(token)).expect(200);
  return (res.body.data as Note[]).filter((n) => n.type === type);
}
async function typeId(token: string, code: string): Promise<string> {
  const res = await h.http().get('/api/v1/me/request-types').set(bearer(token)).expect(200);
  return (res.body as { id: string; code: string }[]).find((t) => t.code === code)!.id;
}
async function personId(staff: string, search: string): Promise<string> {
  const res = await h
    .http()
    .get(`/api/v1/admin/people?search=${encodeURIComponent(search)}`)
    .set(bearer(staff))
    .expect(200);
  return res.body.data[0].id;
}

describe('Step 2 · request catalogue', () => {
  it('lists the active requests in four areas, flagging the most common ones, for collaborators only', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const res = await h
      .http()
      .get('/api/v1/me/request-types')
      .set(bearer(salma))
      .set('X-Locale', 'fr')
      .expect(200);
    const types = res.body as { category: string; label: string; popular: boolean }[];
    expect(new Set(types.map((t) => t.category))).toEqual(new Set(['hr', 'admin', 'it']));
    expect(types.filter((t) => t.popular).map((t) => t.label)).toContain('Attestation de travail');
    const hr = await h.login('hr@wirky.test');
    await h.http().get('/api/v1/me/request-types').set(bearer(hr)).expect(403);
  });
});

describe('Step 2 · instant attestation de travail', () => {
  it('is ready in seconds as a PDF for an employee whose record is complete', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const res = await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(salma))
      .set('X-Locale', 'fr')
      .send({ typeId: await typeId(salma, 'work_certificate'), docLocale: 'fr' })
      .expect(201);
    expect(res.body).toMatchObject({
      status: 'done',
      hasDocument: true,
      steps: ['Envoyée', 'Prête'],
    });
    expect(res.body.reference).toMatch(/^D-\d{4}-\d{4}$/);
    expect(res.body.events.map((e: { kind: string }) => e.kind)).toEqual([
      'created',
      'document',
      'done',
    ]);
    const doc = await h
      .http()
      .get(`/api/v1/me/requests/${res.body.id}/document`)
      .set(bearer(salma))
      .expect(200);
    const key = String(doc.body.url).replace('memory://', '');
    expect(h.objects.get(key)!.subarray(0, 5).toString()).toBe('%PDF-');
    // Another collaborator cannot see it.
    const omar = await h.login('omar.chraibi@wirky.test');
    await h.http().get(`/api/v1/me/requests/${res.body.id}`).set(bearer(omar)).expect(404);
    await h.http().get(`/api/v1/me/requests/${res.body.id}/document`).set(bearer(omar)).expect(404);
  });

  it('goes to HR when the record is incomplete; HR completes it and issues the PDF', async () => {
    const newHire = await h.login('salma.elamrani@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(newHire))
      .set('X-Locale', 'fr')
      .send({ typeId: await typeId(newHire, 'work_certificate') })
      .expect(201);
    expect(created.body).toMatchObject({ status: 'open', hasDocument: false });
    expect(created.body.events.at(-1).note).toContain('arrivée pas encore effective');

    // Her HR contact (Nadia, recruiter) is told and can see it; Finance cannot.
    const nadia = await h.login('recruiter@wirky.test');
    expect((await notes(nadia, 'request_new')).length).toBeGreaterThan(0);
    const staffView = await h
      .http()
      .get(`/api/v1/admin/requests/${created.body.id}`)
      .set(bearer(nadia))
      .expect(200);
    expect(staffView.body.attestationGaps).toEqual(['not_started']);
    const finance = await h.login('finance@wirky.test');
    await h
      .http()
      .get(`/api/v1/admin/requests/${created.body.id}`)
      .set(bearer(finance))
      .expect(404);
    await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/generate`)
      .set(bearer(nadia))
      .expect(400);

    const hr = await h.login('hr@wirky.test');
    const id = await personId(hr, 'El Amrani');
    await h
      .http()
      .patch(`/api/v1/admin/people/${id}/welcome-profile`)
      .set(bearer(hr))
      .send({ hireDate: h.get(Clock).today() })
      .expect(200);
    const issued = await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/generate`)
      .set(bearer(hr))
      .expect(200);
    expect(issued.body).toMatchObject({ status: 'done', hasDocument: true });
    expect((await notes(newHire, 'request_update'))[0]!.link).toBe(`/requests/${created.body.id}`);
  });
});

describe('Step 2 · tracked requests', () => {
  it('needs a date to book a call; IT equipment is moved step by step until handed over', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(omar))
      .send({ typeId: await typeId(omar, 'hr_call') })
      .expect(400);
    const created = await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(omar))
      .set('X-Locale', 'fr')
      .send({ typeId: await typeId(omar, 'it_equipment'), details: 'Un second écran' })
      .expect(201);
    expect(created.body).toMatchObject({ status: 'open', step: 0 });

    const admin = await h.login('super.admin@wirky.test');
    const queue = await h
      .http()
      .get('/api/v1/admin/requests?status=open&category=it')
      .set(bearer(admin))
      .expect(200);
    expect(queue.body.data.map((r: { id: string }) => r.id)).toContain(created.body.id);
    // Delivery managers and Finance do not handle requests (salary topics stay outside the app).
    for (const email of ['delivery@wirky.test', 'finance@wirky.test']) {
      const staff = await h.login(email);
      await h
        .http()
        .get(`/api/v1/admin/requests/${created.body.id}`)
        .set(bearer(staff))
        .expect(404);
    }

    for (const expected of [1, 2]) {
      const res = await h
        .http()
        .post(`/api/v1/admin/requests/${created.body.id}/advance`)
        .set(bearer(admin))
        .send({})
        .expect(200);
      expect(res.body).toMatchObject({ step: expected, status: 'open' });
    }
    const handed = await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/advance`)
      .set(bearer(admin))
      .send({ note: 'Écran posé sur votre bureau.' })
      .expect(200);
    expect(handed.body).toMatchObject({ status: 'done', step: 3 });
    await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/advance`)
      .set(bearer(admin))
      .send({})
      .expect(400);

    const mine = await h
      .http()
      .get(`/api/v1/me/requests/${created.body.id}`)
      .set(bearer(omar))
      .set('X-Locale', 'fr')
      .expect(200);
    expect(mine.body.steps).toEqual(['Envoyée', 'Validée', 'Commandée', 'Remise']);
    expect(mine.body.events.at(-1)).toMatchObject({
      kind: 'done',
      note: 'Écran posé sur votre bureau.',
    });
    expect((await notes(omar, 'request_update')).length).toBe(3);
  });

  it('lets the person comment and cancel an open request, but not a closed one', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(omar))
      .send({ typeId: await typeId(omar, 'access_badge') })
      .expect(201);
    await h
      .http()
      .post(`/api/v1/me/requests/${created.body.id}/comments`)
      .set(bearer(omar))
      .send({ body: 'Pour le site de Casablanca.' })
      .expect(201);
    const cancelled = await h
      .http()
      .post(`/api/v1/me/requests/${created.body.id}/cancel`)
      .set(bearer(omar))
      .expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    await h
      .http()
      .post(`/api/v1/me/requests/${created.body.id}/cancel`)
      .set(bearer(omar))
      .expect(400);
  });

  it('lets HR reject with a reason, and edit the catalogue and attestation details', async () => {
    const omar = await h.login('omar.chraibi@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/me/requests')
      .set(bearer(omar))
      .send({ typeId: await typeId(omar, 'it_access') })
      .expect(201);
    const hr = await h.login('hr@wirky.test');
    await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/reject`)
      .set(bearer(hr))
      .send({ reason: '' })
      .expect(400);
    const rejected = await h
      .http()
      .post(`/api/v1/admin/requests/${created.body.id}/reject`)
      .set(bearer(hr))
      .send({ reason: 'Déjà traité par téléphone.' })
      .expect(200);
    expect(rejected.body.status).toBe('rejected');

    const types = await h.http().get('/api/v1/admin/request-types').set(bearer(hr)).expect(200);
    const badge = types.body.find((t: { code: string }) => t.code === 'access_badge');
    await h
      .http()
      .patch(`/api/v1/admin/request-types/${badge.id}`)
      .set(bearer(hr))
      .send({ active: false })
      .expect(200);
    const catalogue = await h.http().get('/api/v1/me/request-types').set(bearer(omar)).expect(200);
    expect(catalogue.body.map((t: { code: string }) => t.code)).not.toContain('access_badge');

    const saved = await h
      .http()
      .put('/api/v1/admin/attestation-settings/WIRKY_MA')
      .set(bearer(hr))
      .send({
        legalName: 'WIRKY Morocco SARL',
        address: '1 rue Exemple',
        city: 'Casablanca',
        signatoryName: 'Leila Haddad',
        signatoryTitle: 'Responsable RH',
      })
      .expect(200);
    expect(saved.body).toMatchObject({ entity: 'WIRKY_MA', legalName: 'WIRKY Morocco SARL' });
    const finance = await h.login('finance@wirky.test');
    await h.http().get('/api/v1/admin/attestation-settings').set(bearer(finance)).expect(403);
  });
});

describe('Step 2 · HR contact backup', () => {
  it('sends messages to the backup while the HR contact is away; the backup can answer', async () => {
    const nadia = await h.login('recruiter@wirky.test');
    const delivery = await h.login('delivery@wirky.test');
    const deliveryMe = await h.http().get('/api/v1/me').set(bearer(delivery)).expect(200);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await h
      .http()
      .patch('/api/v1/me')
      .set(bearer(nadia))
      .send({ backupUserId: deliveryMe.body.id, awayUntil: tomorrow })
      .expect(200);

    const newHire = await h.login('salma.elamrani@wirky.test');
    const thread = await h.http().get('/api/v1/me/conversation').set(bearer(newHire)).expect(200);
    expect(thread.body.contact).toMatchObject({
      name: 'Nadia Bennani',
      awayUntil: tomorrow,
      backup: { name: 'Youssef Alaoui' },
    });
    await h
      .http()
      .post('/api/v1/me/conversation/messages')
      .set(bearer(newHire))
      .send({ body: 'Bonjour, une question sur mon badge.' })
      .expect(201);

    const forBackup = await notes(delivery, 'hr_message');
    expect(forBackup).toHaveLength(1);
    const inbox = await h
      .http()
      .get('/api/v1/admin/conversations')
      .set(bearer(delivery))
      .expect(200);
    expect(inbox.body.data).toHaveLength(1);
    await h
      .http()
      .post(`/api/v1/admin/conversations/${inbox.body.data[0].personId}/messages`)
      .set(bearer(delivery))
      .send({ body: 'Je remplace Nadia cette semaine, je m’en occupe.' })
      .expect(201);
  });
});
