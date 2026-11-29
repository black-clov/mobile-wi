import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { bearer, createHarness, lastApprovalToken, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Day = { date: string; value: string | null; offReason: string | null };

describe('TS – consultant timesheet and client approval (flow 3)', () => {
  let salma: string;
  let timesheetId: string;
  let days: Day[];

  it('returns the current period, created automatically (TS-01)', async () => {
    salma = await h.login('salma.consultant@wirky.test');
    const res = await h.http().get('/api/v1/me/timesheets').set(bearer(salma)).expect(200);
    expect(res.body.current).not.toBeNull();
    expect(res.body.current.status).toBe('draft');
    expect(res.body.history.length).toBeGreaterThan(3);
    expect(JSON.stringify(res.body)).not.toContain('dailyRate');
  });

  it('works on the rejected timesheet: shows the client comment (TS-07)', async () => {
    const list = await h.http().get('/api/v1/me/timesheets').set(bearer(salma)).expect(200);
    const rejected = list.body.history.find((t: { status: string }) => t.status === 'rejected');
    const detail = await h
      .http()
      .get(`/api/v1/me/timesheets/${rejected.id}`)
      .set(bearer(salma))
      .expect(200);
    expect(detail.body.decisionComment).toContain('half day');
    expect(detail.body.canEdit).toBe(true);
    timesheetId = rejected.id;
    days = detail.body.days;
  });

  it('refuses dates outside the period and off reasons on worked days (TS-02)', async () => {
    await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: '2001-01-01', value: 'full' }] })
      .expect(400);
    const bad = await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: days[0]!.date, value: 'full', offReason: 'sick' }] });
    expect(bad.status).toBe(400);
    expect(bad.body.errors[0].field).toBe('days.0.offReason');
  });

  it('blocks submission while a working day is empty (TS-04)', async () => {
    await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: days[1]!.date, value: null }] })
      .expect(200);
    const res = await h
      .http()
      .post(`/api/v1/me/timesheets/${timesheetId}/submit`)
      .set(bearer(salma));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('timesheet_incomplete');
  });

  it('saves days (half day + off with reason) and submits; the approver gets an email (TS-05)', async () => {
    const payload = days.map((d, i) =>
      d.offReason === 'public_holiday'
        ? { date: d.date, value: 'off', offReason: 'public_holiday' }
        : i === 2
          ? { date: d.date, value: 'half', location: 'on_site', note: 'Medical appt.' }
          : { date: d.date, value: 'full', location: 'remote' },
    );
    const saved = await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: payload })
      .expect(200);
    expect(saved.body.canSubmit).toBe(true);
    const before = h.jobs.length;
    const res = await h
      .http()
      .post(`/api/v1/me/timesheets/${timesheetId}/submit`)
      .set(bearer(salma))
      .set('Idempotency-Key', 'k-1')
      .expect(200);
    expect(res.body.status).toBe('submitted');
    const emails = h.jobs.slice(before).filter((j) => j.data.template === 'approvalRequest');
    expect(emails.map((e) => e.data.to).sort()).toEqual([
      'karim.approver@atlasbank.wirky.test',
      'sara.backup@atlasbank.wirky.test',
    ]);
    // A retried submit does not send the emails again.
    await h
      .http()
      .post(`/api/v1/me/timesheets/${timesheetId}/submit`)
      .set(bearer(salma))
      .set('Idempotency-Key', 'k-1')
      .expect(200);
    expect(h.jobs.slice(before).filter((j) => j.data.template === 'approvalRequest')).toHaveLength(
      2,
    );
  });

  it('locks the timesheet while it is submitted', async () => {
    const res = await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: days[0]!.date, value: 'half' }] });
    expect(res.status).toBe(409);
  });

  it('lets the client reject by link without an account; a comment is required (TS-06)', async () => {
    const token = lastApprovalToken(h.jobs, 'karim.approver@atlasbank.wirky.test');
    const view = await h.http().get(`/api/v1/approvals/${token}`).expect(200);
    expect(view.body).toMatchObject({
      state: 'valid',
      consultantName: 'Salma Benali',
      status: 'submitted',
    });
    expect(JSON.stringify(view.body)).not.toContain('dailyRate');
    await h.http().post(`/api/v1/approvals/${token}/reject`).send({}).expect(400);
    const rejected = await h
      .http()
      .post(`/api/v1/approvals/${token}/reject`)
      .send({ comment: 'Thursday was on site, not remote.' })
      .expect(200);
    expect(rejected.body.status).toBe('rejected');
  });

  it('makes every link of that round single-use (TS-06)', async () => {
    const karim = lastApprovalToken(h.jobs, 'karim.approver@atlasbank.wirky.test');
    const sara = lastApprovalToken(h.jobs, 'sara.backup@atlasbank.wirky.test');
    const reuse = await h.http().post(`/api/v1/approvals/${karim}/approve`).send({});
    expect(reuse.status).toBe(409);
    const other = await h.http().post(`/api/v1/approvals/${sara}/approve`).send({});
    expect(other.status).toBe(409);
    await h.http().get('/api/v1/approvals/not-a-real-token').expect(404);
  });

  it('notifies the consultant, who corrects and resubmits; the client approves; it is locked (TS-07)', async () => {
    const notes = await h.http().get('/api/v1/me/notifications').set(bearer(salma)).expect(200);
    expect(notes.body.data[0].type).toBe('timesheet_rejected');
    expect(notes.body.unreadCount).toBeGreaterThan(0);
    await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: days[3]!.date, value: 'full', location: 'on_site' }] })
      .expect(200);
    await h
      .http()
      .post(`/api/v1/me/timesheets/${timesheetId}/submit`)
      .set(bearer(salma))
      .expect(200);
    const token = lastApprovalToken(h.jobs, 'karim.approver@atlasbank.wirky.test');
    const approved = await h.http().post(`/api/v1/approvals/${token}/approve`).send({}).expect(200);
    expect(approved.body).toMatchObject({
      status: 'approved',
      decidedByName: 'Karim Idrissi',
      state: 'decided',
    });
    expect(
      h.jobs.some((j) => j.name === 'timesheets.pdf' && j.data.timesheetId === timesheetId),
    ).toBe(true);
    await h
      .http()
      .patch(`/api/v1/me/timesheets/${timesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: days[0]!.date, value: 'half' }] })
      .expect(409);
  });

  it('the database itself refuses to change an approved timesheet (section 8)', async () => {
    const { PrismaService } = await import('../../src/common/prisma.service');
    const prisma = h.get(PrismaService);
    await expect(
      prisma.timesheet.update({
        where: { id: timesheetId },
        data: { decisionComment: 'tampered' },
      }),
    ).rejects.toThrow(/locked/);
    await expect(
      prisma.timesheetDay.updateMany({ where: { timesheetId }, data: { value: 'off' } }),
    ).rejects.toThrow(/locked/);
  });

  it('exports approved timesheets with days and amounts for finance (TS-11)', async () => {
    const finance = await h.login('finance@wirky.test');
    const month = new Date().toISOString().slice(0, 7);
    const csv = await h
      .http()
      .get(`/api/v1/admin/exports/timesheets?period=${month}&format=csv`)
      .set(bearer(finance))
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('Consultant,Employee number,Client');
    const xlsx = await h
      .http()
      .get(`/api/v1/admin/exports/timesheets?period=${month}&format=xlsx`)
      .set(bearer(finance))
      .buffer(true)
      .expect(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
  });

  it('lists timesheets for staff with status and overdue filters (TS-10)', async () => {
    const hr = await h.login('hr@wirky.test');
    const overdue = await h
      .http()
      .get('/api/v1/admin/timesheets?status=overdue')
      .set(bearer(hr))
      .expect(200);
    expect(
      overdue.body.data.some((t: { consultantName: string }) => t.consultantName === 'Inès Fassi'),
    ).toBe(true);
    expect(overdue.body.data.every((t: { overdue: boolean }) => t.overdue)).toBe(true);
    const submitted = await h
      .http()
      .get('/api/v1/admin/timesheets?status=submitted&limit=1')
      .set(bearer(hr))
      .expect(200);
    expect(submitted.body.data).toHaveLength(1);
    expect(submitted.body.nextCursor).not.toBeNull();
  });
});

describe('TS-08 / TS-09 – escalation, approval on behalf and reminders', () => {
  it('refuses approval on behalf before 3 working days', async () => {
    const delivery = await h.login('delivery@wirky.test');
    const list = await h
      .http()
      .get('/api/v1/admin/timesheets?status=submitted')
      .set(bearer(delivery))
      .expect(200);
    const mehdi = list.body.data.find(
      (t: { consultantName: string }) => t.consultantName === 'Mehdi Kettani',
    );
    const res = await h
      .http()
      .post(`/api/v1/admin/timesheets/${mehdi.id}/approve-on-behalf`)
      .set(bearer(delivery))
      .send({ reason: 'Client on holiday' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('too_early');
  });

  it('escalates to the delivery manager after 3 working days, who then approves on behalf (logged)', async () => {
    const result = (await h.runJob('timesheets.escalations')) as { escalated: number };
    expect(result.escalated).toBeGreaterThanOrEqual(1);
    expect(
      h.jobs.some(
        (j) => j.data.template === 'timesheetEscalated' && j.data.to === 'delivery@wirky.test',
      ),
    ).toBe(true);

    const delivery = await h.login('delivery@wirky.test');
    const list = await h
      .http()
      .get('/api/v1/admin/timesheets?status=submitted')
      .set(bearer(delivery))
      .expect(200);
    const omar = list.body.data.find(
      (t: { consultantName: string }) => t.consultantName === 'Omar Chraibi',
    );
    expect(omar.escalatedAt).not.toBeNull();
    await h
      .http()
      .post(`/api/v1/admin/timesheets/${omar.id}/approve-on-behalf`)
      .set(bearer(delivery))
      .send({})
      .expect(400);
    const res = await h
      .http()
      .post(`/api/v1/admin/timesheets/${omar.id}/approve-on-behalf`)
      .set(bearer(delivery))
      .send({ reason: 'Client confirmed by phone' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'approved', onBehalf: true, decidedByType: 'staff' });

    const admin = await h.login('super.admin@wirky.test');
    const log = await h
      .http()
      .get(`/api/v1/admin/audit-log?entityId=${omar.id}`)
      .set(bearer(admin))
      .expect(200);
    expect(log.body.data.map((e: { action: string }) => e.action)).toContain(
      'timesheet.approve_on_behalf',
    );
  });

  it('escalation also fires after time passes (time-travel)', async () => {
    const clock = h.get(Clock);
    const before = (await h.runJob('timesheets.escalations')) as { escalated: number };
    expect(before.escalated).toBe(0); // Mehdi submitted yesterday
    clock.travel(6 * 86_400_000);
    const after = (await h.runJob('timesheets.escalations')) as { escalated: number };
    clock.reset();
    expect(after.escalated).toBe(1);
  });

  it('sends reminders once per day for timesheets past their last working day (TS-09)', async () => {
    const first = (await h.runJob('timesheets.reminders')) as { sent: number };
    expect(first.sent).toBeGreaterThanOrEqual(1); // Inès: overdue
    const second = (await h.runJob('timesheets.reminders')) as { sent: number };
    expect(second.sent).toBe(0);
    expect(
      h.jobs.some(
        (j) =>
          j.data.template === 'timesheetReminder' && j.data.to === 'ines.consultant@wirky.test',
      ),
    ).toBe(true);
  });
});
