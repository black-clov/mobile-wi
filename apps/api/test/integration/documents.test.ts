import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 1)]);
const FAKE_PDF_EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(500, 0)]);

type Item = {
  label: string;
  status: string;
  documentTypeId: string;
  documentId: string | null;
  isContract: boolean;
};

/** Simulates the browser PUT to the presigned URL. */
async function upload(token: string, body: Buffer, mimeType: string, fileName = 'photo.jpg') {
  const res = await h
    .http()
    .post('/api/v1/files/upload-url')
    .set(bearer(token))
    .send({ fileName, mimeType, sizeBytes: body.length })
    .expect(201);
  h.objects.set(String(res.body.uploadUrl).replace('memory://', ''), body);
  return res.body.fileId as string;
}

describe('DO – documents and onboarding (flow 2)', () => {
  let yassine: string;
  let items: Item[];

  it('shows the checklist with progress and first-day date (DO-02)', async () => {
    yassine = await h.login('yassine.newhire@wirky.test');
    const res = await h
      .http()
      .get('/api/v1/me/onboarding')
      .set(bearer(yassine))
      .set('X-Locale', 'en')
      .expect(200);
    const cl = res.body.checklist;
    expect(cl.total).toBe(6);
    expect(cl.firstDayDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    items = cl.items;
    const byLabel = Object.fromEntries(items.map((i) => [i.label, i.status]));
    expect(byLabel['National ID card (CIN)']).toBe('in_review');
    expect(byLabel['Bank details (RIB)']).toBe('rejected');
    expect(byLabel['Employment contract']).toBe('todo');
    expect(byLabel['Client site access form']).toBe('staff_pending');
  });

  it('checks the real file type by magic bytes, not the declared type (SE-04)', async () => {
    const rib = items.find((i) => i.label === 'Bank details (RIB)')!;
    const fileId = await upload(yassine, FAKE_PDF_EXE, 'application/pdf', 'rib.pdf');
    const res = await h
      .http()
      .post('/api/v1/me/documents')
      .set(bearer(yassine))
      .send({ documentTypeId: rib.documentTypeId, fileId });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('file_type_rejected');
  });

  it('rejects uploads over 10 MB before signing a URL (DO-03)', async () => {
    const res = await h
      .http()
      .post('/api/v1/files/upload-url')
      .set(bearer(yassine))
      .send({ fileName: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 11 * 1024 * 1024 });
    expect(res.status).toBe(400);
  });

  it('re-uploads a rejected document, which goes to review and is queued for a virus scan', async () => {
    const rib = items.find((i) => i.label === 'Bank details (RIB)')!;
    const fileId = await upload(yassine, JPEG, 'image/jpeg');
    const res = await h
      .http()
      .post('/api/v1/me/documents')
      .set(bearer(yassine))
      .send({ documentTypeId: rib.documentTypeId, fileId })
      .expect(201);
    expect(res.body.status).toBe('in_review');
    expect(h.jobs.some((j) => j.name === 'files.scan' && j.data.fileId === fileId)).toBe(true);
    await h.runJob('files.scan', { fileId });
  });

  it('lets HR reject with a reason (the person is notified) and accept (DO-04)', async () => {
    const hr = await h.login('hr@wirky.test');
    const queue = await h
      .http()
      .get('/api/v1/admin/documents?status=in_review')
      .set(bearer(hr))
      .expect(200);
    const cin = queue.body.data.find(
      (d: { personName: string; typeCode: string }) =>
        d.personName === 'Yassine Berrada' && d.typeCode === 'cin',
    );
    await h
      .http()
      .post(`/api/v1/admin/documents/${cin.id}/review`)
      .set(bearer(hr))
      .send({ decision: 'reject' })
      .expect(400);
    await h
      .http()
      .post(`/api/v1/admin/documents/${cin.id}/review`)
      .set(bearer(hr))
      .send({ decision: 'reject', reason: 'The photo is blurry' })
      .expect(200);
    expect(
      h.jobs.some(
        (j) =>
          j.data.template === 'documentRejected' &&
          (j.data.vars as { reason: string }).reason === 'The photo is blurry',
      ),
    ).toBe(true);
    // A reviewed document cannot be reviewed twice.
    await h
      .http()
      .post(`/api/v1/admin/documents/${cin.id}/review`)
      .set(bearer(hr))
      .send({ decision: 'accept' })
      .expect(409);
  });

  it('accepts a contract only with the exact typed full name (DO-06)', async () => {
    const contract = items.find((i) => i.isContract && i.status === 'todo')!;
    await h
      .http()
      .post(`/api/v1/me/documents/${contract.documentId}/accept-contract`)
      .set(bearer(yassine))
      .send({ typedName: 'Yassine', consent: true })
      .expect(400);
    await h
      .http()
      .post(`/api/v1/me/documents/${contract.documentId}/accept-contract`)
      .set(bearer(yassine))
      .send({ typedName: 'yassine berrada', consent: false })
      .expect(400);
    const ok = await h
      .http()
      .post(`/api/v1/me/documents/${contract.documentId}/accept-contract`)
      .set(bearer(yassine))
      .set('User-Agent', 'Vitest phone')
      .send({ typedName: 'yassine berrada', consent: true })
      .expect(200);
    expect(ok.body.status).toBe('accepted');
    expect(ok.body.acceptedAt).not.toBeNull();
  });

  it("hides another person's documents (404)", async () => {
    const salma = await h.login('salma.consultant@wirky.test');
    const contract = items.find((i) => i.isContract)!;
    await h
      .http()
      .get(`/api/v1/me/documents/${contract.documentId}`)
      .set(bearer(salma))
      .expect(404);
  });

  it('completes the checklist when every required item is accepted, and notifies HR', async () => {
    const hr = await h.login('hr@wirky.test');
    const person = (
      await h.http().get('/api/v1/admin/people?search=Berrada').set(bearer(hr)).expect(200)
    ).body.data[0];
    // Upload what is still missing.
    for (const label of ['National ID card (CIN)']) {
      const it = items.find((i) => i.label === label)!;
      const fileId = await upload(yassine, JPEG, 'image/jpeg');
      await h
        .http()
        .post('/api/v1/me/documents')
        .set(bearer(yassine))
        .send({ documentTypeId: it.documentTypeId, fileId, expiresAt: '2031-05-01' })
        .expect(201);
      await h.runJob('files.scan', { fileId });
    }
    // WIRKY-side documents: NDA (contract to accept) and client site access form.
    const types = (await h.http().get('/api/v1/admin/document-types').set(bearer(hr)).expect(200))
      .body as { id: string; code: string }[];
    const pdf = Buffer.from('%PDF-1.4\n%demo\n');
    for (const code of ['nda', 'client_site_access']) {
      const fileId = await upload(hr, pdf, 'application/pdf', `${code}.pdf`);
      await h
        .http()
        .post(`/api/v1/admin/people/${person.id}/documents`)
        .set(bearer(hr))
        .send({ documentTypeId: types.find((t) => t.code === code)!.id, fileId })
        .expect(201);
    }
    const nda = (
      await h
        .http()
        .get('/api/v1/me/onboarding')
        .set(bearer(yassine))
        .set('X-Locale', 'en')
        .expect(200)
    ).body.checklist.items.find((i: Item) => i.label === 'Confidentiality agreement');
    await h
      .http()
      .post(`/api/v1/me/documents/${nda.documentId}/accept-contract`)
      .set(bearer(yassine))
      .send({ typedName: 'Yassine Berrada', consent: true })
      .expect(200);
    // HR accepts everything in review.
    const queue = await h
      .http()
      .get('/api/v1/admin/documents?status=in_review&limit=100')
      .set(bearer(hr))
      .expect(200);
    for (const d of queue.body.data.filter(
      (x: { personName: string }) => x.personName === 'Yassine Berrada',
    )) {
      await h
        .http()
        .post(`/api/v1/admin/documents/${d.id}/review`)
        .set(bearer(hr))
        .send({ decision: 'accept' })
        .expect(200);
    }
    const final = await h
      .http()
      .get('/api/v1/me/onboarding')
      .set(bearer(yassine))
      .set('X-Locale', 'en')
      .expect(200);
    expect(final.body.checklist.done).toBe(6);
    expect(final.body.checklist.completedAt).not.toBeNull();
    const hrNotes = await h.http().get('/api/v1/me/notifications').set(bearer(hr)).expect(200);
    expect(hrNotes.body.data.some((n: { type: string }) => n.type === 'onboarding_complete')).toBe(
      true,
    );
  });

  it('reminds people 30 days before a document expires, once (DO-05)', async () => {
    const first = (await h.runJob('documents.expiry-reminders')) as { sent: number };
    expect(first.sent).toBeGreaterThanOrEqual(1); // candidate's CIN expires in 25 days
    const second = (await h.runJob('documents.expiry-reminders')) as { sent: number };
    expect(second.sent).toBe(0);
  });
});

describe('BO – back-office people, assignments and imports', () => {
  it('imports people from CSV with a row-level error report, writing nothing on errors (BO-02)', async () => {
    const hr = await h.login('hr@wirky.test');
    const bad =
      'email,first_name,last_name,status,entity\nnot-an-email,A,B,consultant,WIRKY_MA\nok.person@wirky.test,Ok,Person,consultant,WIRKY_XX\n';
    const r1 = await h
      .http()
      .post('/api/v1/admin/imports/people')
      .set(bearer(hr))
      .send({ csv: bad })
      .expect(200);
    expect(r1.body.created).toBe(0);
    expect(
      r1.body.errors.map((e: { row: number; field: string }) => `${e.row}:${e.field}`),
    ).toEqual(['2:email', '3:entity']);
    const rows = Array.from(
      { length: 20 },
      (_, i) => `import${i}@wirky.test,First${i},Last${i},consultant,WIRKY_MA,delivery@wirky.test`,
    ).join('\n');
    const r2 = await h
      .http()
      .post('/api/v1/admin/imports/people')
      .set(bearer(hr))
      .send({ csv: `email,first_name,last_name,status,entity,manager_email\n${rows}\n` })
      .expect(200);
    expect(r2.body).toMatchObject({ created: 20, errors: [] });
    const tpl = await h
      .http()
      .get('/api/v1/admin/imports/assignments/template')
      .set(bearer(hr))
      .expect(200);
    expect(tpl.text).toContain('consultant_email,client_name');
  });

  it('allows only one active assignment per consultant (AS-03)', async () => {
    const delivery = await h.login('delivery@wirky.test');
    const people = (
      await h.http().get('/api/v1/admin/people?search=Benali').set(bearer(delivery)).expect(200)
    ).body.data;
    const clients = (await h.http().get('/api/v1/admin/clients').set(bearer(delivery)).expect(200))
      .body.data;
    const atlas = (
      await h
        .http()
        .get(
          `/api/v1/admin/clients/${clients.find((c: { name: string }) => c.name === 'Atlas Bank').id}`,
        )
        .set(bearer(delivery))
        .expect(200)
    ).body;
    const res = await h
      .http()
      .post('/api/v1/admin/assignments')
      .set(bearer(delivery))
      .send({
        personId: people[0].id,
        clientId: atlas.id,
        approverContactIds: [atlas.contacts[0].id],
        roleTitle: 'Second job',
        startDate: '2027-01-04',
        workMode: 'remote',
        timesheetFrequency: 'monthly',
        dailyRateMinor: 100000,
        currency: 'MAD',
        status: 'active',
      });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('active_assignment_exists');
  });

  it('serves a dashboard and KPIs (B2, AN-01)', async () => {
    const admin = await h.login('super.admin@wirky.test');
    const res = await h.http().get('/api/v1/admin/dashboard').set(bearer(admin)).expect(200);
    expect(res.body.documentsToReview).toBeGreaterThanOrEqual(0);
    expect(res.body.assignmentsEnding.length).toBeGreaterThan(0);
    expect(res.body.kpis.adoption.consultantsOnAssignment).toBe(5);
  });
});
