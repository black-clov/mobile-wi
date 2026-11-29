import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authenticator } from 'otplib';
import { bearer, createHarness, SEED_PASSWORD, SEED_TOTP_SECRET, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

describe('AU – accounts and authentication', () => {
  it('logs a consultant in with email + password (AU-02)', async () => {
    const res = await h
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'salma.consultant@wirky.test', password: SEED_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.user.roles).toEqual(['consultant']);
    expect(res.body.expiresIn).toBe(900);
  });

  it('rejects a wrong password with a problem document (section 9)', async () => {
    const res = await h
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'salma.consultant@wirky.test', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 401, code: 'invalid_credentials' });
  });

  it('locks the account for 15 minutes after 5 failed logins (AU-04)', async () => {
    for (let i = 0; i < 5; i++) {
      await h
        .http()
        .post('/api/v1/auth/login')
        .send({ email: 'ines.consultant@wirky.test', password: 'nope-nope-nope' });
    }
    const res = await h
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'ines.consultant@wirky.test', password: SEED_PASSWORD });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('account_locked');
  });

  it('requires TOTP for staff (AU-05)', async () => {
    const res = await h
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'hr@wirky.test', password: SEED_PASSWORD });
    expect(res.body).toMatchObject({ status: '2fa_required' });
    expect(res.body.accessToken).toBeUndefined();
    const bad = await h
      .http()
      .post('/api/v1/auth/2fa/verify')
      .send({ challengeToken: res.body.challengeToken, code: '000000' });
    expect(bad.status).toBe(401);
    const ok = await h
      .http()
      .post('/api/v1/auth/2fa/verify')
      .send({
        challengeToken: res.body.challengeToken,
        code: authenticator.generate(SEED_TOTP_SECRET),
      });
    expect(ok.body.status).toBe('ok');
    expect(ok.body.user.isStaff).toBe(true);
  });

  it('rotates refresh tokens and revokes the family on reuse (AU-03, SE-02)', async () => {
    const login = await h
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'mehdi.consultant@wirky.test', password: SEED_PASSWORD });
    const first = login.body.refreshToken as string;
    const r1 = await h.http().post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(r1.status).toBe(200);
    const second = r1.body.refreshToken as string;
    expect(second).not.toBe(first);
    const reuse = await h.http().post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe('refresh_reused');
    // The whole family is revoked, including the newest token.
    const after = await h.http().post('/api/v1/auth/refresh').send({ refreshToken: second });
    expect(after.status).toBe(401);
  });

  it('gives web clients an httpOnly refresh cookie instead of a token in the body', async () => {
    const res = await h
      .http()
      .post('/api/v1/auth/login')
      .set('X-Client', 'app')
      .send({ email: 'rita.consultant@wirky.test', password: SEED_PASSWORD });
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('wirky_rt_app=');
    expect(cookie).toContain('HttpOnly');
    const refreshed = await h
      .http()
      .post('/api/v1/auth/refresh')
      .set('X-Client', 'app')
      .set('Cookie', cookie.split(';')[0]!)
      .send({});
    expect(refreshed.status).toBe(200);
  });

  it('sends a one-time login code by email and accepts it once (AU-02)', async () => {
    await h
      .http()
      .post('/api/v1/auth/login-code/request')
      .send({ email: 'omar.consultant@wirky.test' })
      .expect(202);
    const mail = [...h.jobs]
      .reverse()
      .find((j) => j.data.template === 'loginCode' && j.data.to === 'omar.consultant@wirky.test')!;
    const code = (mail.data.vars as { code: string }).code;
    const ok = await h
      .http()
      .post('/api/v1/auth/login-code/verify')
      .send({ email: 'omar.consultant@wirky.test', code });
    expect(ok.body.status).toBe('ok');
    const again = await h
      .http()
      .post('/api/v1/auth/login-code/verify')
      .send({ email: 'omar.consultant@wirky.test', code });
    expect(again.status).toBe(401);
  });

  it('does not reveal whether an email exists on password reset', async () => {
    const known = await h
      .http()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'salma.consultant@wirky.test' });
    const unknown = await h
      .http()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'nobody@wirky.test' });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(unknown.body).toEqual(known.body);
  });

  it('lets an invited person set a password with the one-time link (AU-01)', async () => {
    const people = await h
      .http()
      .get('/api/v1/admin/people?search=Hajar')
      .set(bearer(await h.login('hr@wirky.test')));
    const hajar = people.body.data[0];
    expect(hajar.invitationAccepted).toBe(false);
    await h
      .http()
      .post(`/api/v1/admin/people/${hajar.id}/invite`)
      .set(bearer(await h.login('hr@wirky.test')))
      .expect(200);
    const mail = [...h.jobs].reverse().find((j) => j.data.template === 'invitation')!;
    const token = decodeURIComponent(
      String((mail.data.vars as { url: string }).url).split('token=')[1]!,
    );
    const tooShort = await h
      .http()
      .post('/api/v1/auth/invitations/accept')
      .send({ token, password: 'short' });
    expect(tooShort.status).toBe(400);
    const ok = await h
      .http()
      .post('/api/v1/auth/invitations/accept')
      .send({ token, password: 'a-strong-password' });
    expect(ok.body.status).toBe('ok');
    const reused = await h
      .http()
      .post('/api/v1/auth/invitations/accept')
      .send({ token, password: 'a-strong-password' });
    expect(reused.status).toBe(400);
  });
});

describe('SE-03 – role and record-level access', () => {
  it('requires a token on protected routes', async () => {
    await h.http().get('/api/v1/me').expect(401);
  });

  it('forbids a consultant from calling an /admin route (M0 acceptance)', async () => {
    const token = await h.login('salma.consultant@wirky.test');
    await h.http().get('/api/v1/admin/people').set(bearer(token)).expect(403);
    await h
      .http()
      .get('/api/v1/admin/exports/timesheets?period=2026-11')
      .set(bearer(token))
      .expect(403);
  });

  it("returns 404 for another consultant's timesheet", async () => {
    const omar = await h.login('omar.consultant@wirky.test');
    const omarList = await h.http().get('/api/v1/me/timesheets').set(bearer(omar)).expect(200);
    const omarTimesheetId = omarList.body.history[0].id;
    const salma = await h.login('salma.consultant@wirky.test');
    const res = await h.http().get(`/api/v1/me/timesheets/${omarTimesheetId}`).set(bearer(salma));
    expect(res.status).toBe(404);
    await h
      .http()
      .patch(`/api/v1/me/timesheets/${omarTimesheetId}`)
      .set(bearer(salma))
      .send({ days: [{ date: '2026-01-05', value: 'full' }] })
      .expect(404);
  });

  it('never shows the daily rate to the consultant (AS-02)', async () => {
    const salma = await h.login('salma.consultant@wirky.test');
    const res = await h.http().get('/api/v1/me/assignments').set(bearer(salma)).expect(200);
    expect(JSON.stringify(res.body)).not.toContain('dailyRate');
  });

  it('only lets finance-related roles export (TS-11)', async () => {
    const recruiter = await h.login('recruiter@wirky.test');
    await h
      .http()
      .get('/api/v1/admin/exports/timesheets?period=2026-11')
      .set(bearer(recruiter))
      .expect(403);
  });

  it('writes an audit entry for mutating calls (section 9)', async () => {
    const hr = await h.login('hr@wirky.test');
    const created = await h
      .http()
      .post('/api/v1/admin/clients')
      .set(bearer(hr))
      .send({ name: 'Audit Test Client', country: 'MA' })
      .expect(201);
    const admin = await h.login('super.admin@wirky.test');
    const log = await h
      .http()
      .get(`/api/v1/admin/audit-log?entityId=${created.body.id}`)
      .set(bearer(admin))
      .expect(200);
    expect(log.body.data.length).toBeGreaterThan(0);
    expect(log.body.data[0].entity).toBe('client');
  });
});
