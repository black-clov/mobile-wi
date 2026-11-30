import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/common/prisma.service';
import { bearer, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Note = { type: string; title: string; body: string; link: string | null };
async function notes(token: string, type = 'hr_message'): Promise<Note[]> {
  const res = await h.http().get('/api/v1/me/notifications').set(bearer(token)).expect(200);
  return (res.body.data as Note[]).filter((n) => n.type === type);
}

describe('HR messaging · in-app thread between a person and their HR contact', () => {
  let candidatePersonId: string;

  it('lets the new joiner write to their HR contact; one notification per burst', async () => {
    const salma = await h.login('salma.elamrani@wirky.test');
    const empty = await h.http().get('/api/v1/me/conversation').set(bearer(salma)).expect(200);
    expect(empty.body).toMatchObject({ contact: { name: 'Nadia Bennani' }, messages: [] });

    await h
      .http()
      .post('/api/v1/me/conversation/messages')
      .set(bearer(salma))
      .send({ body: '   ' })
      .expect(400);
    const first = await h
      .http()
      .post('/api/v1/me/conversation/messages')
      .set(bearer(salma))
      .send({ body: 'Bonjour Nadia, faut-il apporter mon diplôme le premier jour ?' })
      .expect(201);
    expect(first.body).toMatchObject({ mine: true, fromStaff: false });
    await h
      .http()
      .post('/api/v1/me/conversation/messages')
      .set(bearer(salma))
      .send({ body: 'Et à quelle heure exactement ?' })
      .expect(201);

    const nadia = await h.login('recruiter@wirky.test');
    const nadiaNotes = await notes(nadia);
    expect(nadiaNotes).toHaveLength(1);
    expect(nadiaNotes[0]!.title).toContain('Salma El Amrani');
    expect(nadiaNotes[0]!.link).toMatch(/^\/messages\/[0-9a-f-]{36}$/);
    candidatePersonId = nadiaNotes[0]!.link!.split('/').pop()!;

    const inbox = await h.http().get('/api/v1/admin/conversations').set(bearer(nadia)).expect(200);
    expect(inbox.body.unreadTotal).toBe(2);
    expect(inbox.body.data[0]).toMatchObject({
      personId: candidatePersonId,
      name: 'Salma El Amrani',
      unread: 2,
      lastMessage: { body: 'Et à quelle heure exactement ?', fromStaff: false },
    });
  });

  it('lets the HR contact read and answer; the person is notified and sees it unread', async () => {
    const nadia = await h.login('recruiter@wirky.test');
    const thread = await h
      .http()
      .get(`/api/v1/admin/conversations/${candidatePersonId}`)
      .set(bearer(nadia))
      .expect(200);
    expect(thread.body.person).toMatchObject({ name: 'Salma El Amrani', jobTitle: 'QA Engineer' });
    expect(thread.body.messages).toHaveLength(2);
    const inbox = await h.http().get('/api/v1/admin/conversations').set(bearer(nadia)).expect(200);
    expect(inbox.body.unreadTotal).toBe(0);

    const reply = await h
      .http()
      .post(`/api/v1/admin/conversations/${candidatePersonId}/messages`)
      .set(bearer(nadia))
      .send({ body: 'Oui, apportez-le. Rendez-vous à 9h30 à l’accueil !' })
      .expect(201);
    expect(reply.body).toMatchObject({
      mine: true,
      fromStaff: true,
      author: { name: 'Nadia Bennani' },
    });

    const salma = await h.login('salma.elamrani@wirky.test');
    expect(await notes(salma)).toHaveLength(1);
    const unread = await h
      .http()
      .get('/api/v1/me/conversation/unread')
      .set(bearer(salma))
      .expect(200);
    expect(unread.body.unread).toBe(1);
    const mine = await h.http().get('/api/v1/me/conversation').set(bearer(salma)).expect(200);
    expect(mine.body.messages.map((m: { fromStaff: boolean }) => m.fromStaff)).toEqual([
      false,
      false,
      true,
    ]);
    const after = await h
      .http()
      .get('/api/v1/me/conversation/unread')
      .set(bearer(salma))
      .expect(200);
    expect(after.body.unread).toBe(0);
  });

  it('answers 404 to staff who do not follow the person; HR admins can step in', async () => {
    const delivery = await h.login('delivery@wirky.test');
    await h
      .http()
      .get(`/api/v1/admin/conversations/${candidatePersonId}`)
      .set(bearer(delivery))
      .expect(404);
    await h
      .http()
      .post(`/api/v1/admin/conversations/${candidatePersonId}/messages`)
      .set(bearer(delivery))
      .send({ body: 'Bonjour' })
      .expect(404);
    const deliveryInbox = await h
      .http()
      .get('/api/v1/admin/conversations')
      .set(bearer(delivery))
      .expect(200);
    expect(deliveryInbox.body.data).toEqual([]);

    const hr = await h.login('hr@wirky.test');
    const hrInbox = await h.http().get('/api/v1/admin/conversations').set(bearer(hr)).expect(200);
    expect(hrInbox.body.data.map((c: { personId: string }) => c.personId)).toContain(
      candidatePersonId,
    );
    await h
      .http()
      .get(`/api/v1/admin/conversations/${candidatePersonId}`)
      .set(bearer(hr))
      .expect(200);

    // People cannot use the staff inbox.
    const consultant = await h.login('salma.benali@wirky.test');
    await h.http().get('/api/v1/admin/conversations').set(bearer(consultant)).expect(403);
  });

  it('audits who wrote and when, never the message itself', async () => {
    const prisma = h.get(PrismaService);
    const entries = await prisma.auditLog.findMany({
      where: { action: 'message.send' },
    });
    expect(entries).toHaveLength(3);
    for (const e of entries) {
      expect(JSON.stringify(e.after)).not.toContain('diplôme');
      expect(JSON.stringify(e.after)).not.toContain('9h30');
    }
  });
});
