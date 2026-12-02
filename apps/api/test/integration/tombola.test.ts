import { replayDraw } from '@wirky/shared';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Clock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma.service';
import { bearer, createColleague, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Prize = {
  id: string;
  position: number;
  label: string;
  drawn: boolean;
  winningTicket: number | null;
  winnerName: string | null;
  mine: boolean;
  myConsent: boolean | null;
};
type MyTombola = {
  id: string;
  status: string;
  myTicket: number | null;
  myTicketLabel: string | null;
  canEnter: boolean;
  participantCount: number;
  drawAt: string;
  entriesCloseAt: string;
  prizes: Prize[];
  fairness: { commitment: string | null; seed: string | null; tickets: number[] | null };
};
type AdminPrize = {
  id: string;
  position: number;
  labelFr: string;
  winner: { name: string; ticket: number; consent: boolean | null } | null;
};

const PARTICIPANTS = [
  'omar.chraibi@wirky.test',
  'ines.fassi@wirky.test',
  'salma.benali@wirky.test',
  'mehdi.kettani@wirky.test',
  'yassine.berrada@wirky.test',
  'rania.tazi@wirky.test',
  'salma.elamrani@wirky.test',
];

async function mine(token: string, locale = 'fr'): Promise<MyTombola> {
  const res = await h
    .http()
    .get('/api/v1/me/tombola')
    .set(bearer(token))
    .set('X-Locale', locale)
    .expect(200);
  return res.body.tombola;
}
const enter = (token: string, id: string) =>
  h.http().put(`/api/v1/me/tombola/${id}/ticket`).set(bearer(token));
const futureForm = (days: number) => {
  const now = h.get(Clock).now().getTime();
  return {
    titleFr: 'Tombola d’une autre entité',
    entity: 'WIRKY_PT',
    entriesCloseAt: new Date(now + days * 86_400_000).toISOString(),
    drawAt: new Date(now + (days + 1) * 86_400_000).toISOString(),
    prizes: [{ labelFr: 'Pastéis de nata' }],
  };
};

describe('Step 3 · tombola for collaborators (screen 10)', () => {
  it('shows Salma her ticket, the prizes in order and the commitment to the draw', async () => {
    const salma = await h.login('salma.benali@wirky.test');
    const t = await mine(salma);
    expect(t).toMatchObject({
      status: 'open',
      myTicket: 3,
      myTicketLabel: '0003',
      canEnter: false,
      participantCount: 6,
    });
    expect(t.prizes.map((p) => p.label)).toEqual([
      'Une tablette (lot de démonstration)',
      'Un week-end pour deux',
      'Des écouteurs sans fil',
      'Un bon d’achat librairie',
      'Un panier gourmand',
    ]);
    expect(t.fairness.commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(t.fairness).toMatchObject({ seed: null, tickets: null });
    expect((await mine(salma, 'en')).prizes[0]!.label).toBe('A tablet (demo prize)');

    const hr = await h.login('hr@wirky.test');
    await h.http().get('/api/v1/me/tombola').set(bearer(hr)).expect(403);
  });

  it('gives a new hire the next ticket, once', async () => {
    const newHire = await h.login('salma.elamrani@wirky.test');
    const before = await mine(newHire);
    expect(before).toMatchObject({ myTicket: null, canEnter: true });
    const first = await enter(newHire, before.id).expect(200);
    expect(first.body).toMatchObject({ myTicket: 7, myTicketLabel: '0007', participantCount: 7 });
    expect((await enter(newHire, before.id).expect(200)).body.myTicket).toBe(7);
  });
});

describe('Step 3 · HR prepares a tombola', () => {
  it('keeps a draft private, opens it for one entity, and deletes only drafts', async () => {
    const recruiter = await h.login('recruiter@wirky.test');
    await h.http().get('/api/v1/admin/tombolas').set(bearer(recruiter)).expect(403);

    const hr = await h.login('hr@wirky.test');
    const draft = await h
      .http()
      .post('/api/v1/admin/tombolas')
      .set(bearer(hr))
      .send(futureForm(30))
      .expect(201);
    expect(draft.body).toMatchObject({ status: 'draft', openedAt: null });
    expect(draft.body.fairness.commitment).toBeNull();

    const { token: ana } = await createColleague(h, 'ana.costa@wirky.test');
    await h.http().get(`/api/v1/me/tombola/${draft.body.id}`).set(bearer(ana)).expect(404);
    await enter(ana, draft.body.id).expect(404);

    const opened = await h
      .http()
      .post(`/api/v1/admin/tombolas/${draft.body.id}/open`)
      .set(bearer(hr))
      .send({ announce: false })
      .expect(200);
    expect(opened.body.status).toBe('open');
    expect((await enter(ana, draft.body.id).expect(200)).body.myTicketLabel).toBe('0001');
    // That entity only: Morocco answers 404.
    const salma = await h.login('salma.benali@wirky.test');
    await h.http().get(`/api/v1/me/tombola/${draft.body.id}`).set(bearer(salma)).expect(404);

    const again = await h
      .http()
      .put(`/api/v1/admin/tombolas/${draft.body.id}`)
      .set(bearer(hr))
      .send({ ...futureForm(30), entity: null })
      .expect(409);
    expect(again.body.code).toBe('tombola_entity_locked');
    const del = await h
      .http()
      .delete(`/api/v1/admin/tombolas/${draft.body.id}`)
      .set(bearer(hr))
      .expect(409);
    expect(del.body.code).toBe('tombola_opened');

    const other = await h
      .http()
      .post('/api/v1/admin/tombolas')
      .set(bearer(hr))
      .send(futureForm(40))
      .expect(201);
    await h.http().delete(`/api/v1/admin/tombolas/${other.body.id}`).set(bearer(hr)).expect(200);
  });
});

describe('Step 3 · live draw, fairness and results', () => {
  let id = '';
  let hr = '';

  beforeAll(async () => {
    hr = await h.login('hr@wirky.test');
    const salma = await h.login('salma.benali@wirky.test');
    const t = await mine(salma);
    id = t.id;
    const early = await h
      .http()
      .post(`/api/v1/admin/tombolas/${id}/draw`)
      .set(bearer(hr))
      .expect(409);
    expect(early.body.code).toBe('tombola_not_closed');
    const clock = h.get(Clock);
    clock.travel(Date.parse(t.drawAt) - clock.now().getTime() + 60_000);
  });
  afterAll(() => h.get(Clock).reset());

  it('closes entries, then draws the prizes in order, once, and reveals the seed at the end', async () => {
    const mehdiLate = await h.login('mehdi.kettani@wirky.test');
    expect((await mine(mehdiLate)).status).toBe('closed');
    const newHire = await h.login('salma.elamrani@wirky.test');
    // Already has a ticket: idempotent. Someone new would get 409 (no other eligible person left).
    await enter(newHire, id).expect(200);

    let last: { prizes: AdminPrize[]; status: string; fairness: MyTombola['fairness'] } | null =
      null;
    for (let i = 1; i <= 5; i++) {
      const res = await h
        .http()
        .post(`/api/v1/admin/tombolas/${id}/draw`)
        .set(bearer(hr))
        .expect(200);
      last = res.body;
      expect(last!.prizes.filter((p) => p.winner)).toHaveLength(i);
      expect(last!.fairness.seed === null).toBe(i < 5);
    }
    expect(last!.status).toBe('drawn');
    const again = await h
      .http()
      .post(`/api/v1/admin/tombolas/${id}/draw`)
      .set(bearer(hr))
      .expect(409);
    expect(again.body.code).toBe('tombola_drawn');

    // Anyone can check the draw: the seed matches the commitment and replays to the same winners.
    const { seed, commitment, tickets } = last!.fairness;
    expect(tickets).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(createHash('sha256').update(Buffer.from(seed!, 'hex')).digest('hex')).toBe(commitment);
    const replay = replayDraw(tickets!, 5, (m) =>
      createHmac('sha256', Buffer.from(seed!, 'hex')).update(m).digest('hex'),
    );
    expect(last!.prizes.map((p) => p.winner!.ticket)).toEqual(replay);
    expect(new Set(replay).size).toBe(5);
  });

  it('lets each winner choose whether they are named, then HR publishes the results once', async () => {
    const winners: { token: string; prize: Prize; email: string }[] = [];
    const losers: string[] = [];
    for (const email of PARTICIPANTS) {
      const token = await h.login(email);
      const t = await mine(token);
      const prize = t.prizes.find((p) => p.mine);
      if (prize) winners.push({ token, prize, email });
      else losers.push(token);
    }
    expect(winners).toHaveLength(5);
    expect(losers).toHaveLength(2);

    const [named, shy] = winners;
    const notes = await h
      .http()
      .get('/api/v1/me/notifications')
      .set(bearer(named!.token))
      .expect(200);
    expect(notes.body.data.find((n: { type: string }) => n.type === 'tombola_win')).toMatchObject({
      title: 'Vous avez gagné à la tombola !',
      link: '/tombola',
    });

    const yes = await h
      .http()
      .put(`/api/v1/me/tombola/${id}/prizes/${named!.prize.id}/consent`)
      .set(bearer(named!.token))
      .send({ announce: true })
      .expect(200);
    expect(yes.body.prizes.find((p: Prize) => p.mine).myConsent).toBe(true);
    await h
      .http()
      .put(`/api/v1/me/tombola/${id}/prizes/${shy!.prize.id}/consent`)
      .set(bearer(shy!.token))
      .send({ announce: false })
      .expect(200);
    // Nobody answers for someone else's prize.
    await h
      .http()
      .put(`/api/v1/me/tombola/${id}/prizes/${named!.prize.id}/consent`)
      .set(bearer(losers[0]!))
      .send({ announce: true })
      .expect(404);

    // Other people see the name only when the winner agreed.
    const seen = (await mine(losers[0]!)).prizes;
    expect(seen.find((p) => p.id === named!.prize.id)!.winnerName).not.toBeNull();
    expect(seen.find((p) => p.id === shy!.prize.id)).toMatchObject({
      winnerName: null,
      winningTicket: shy!.prize.winningTicket,
    });

    await h.http().post(`/api/v1/admin/tombolas/${id}/announce`).set(bearer(hr)).expect(200);
    const feed = await h.http().get('/api/v1/feed').set(bearer(losers[0]!)).expect(200);
    const post = feed.body.data[0];
    expect(post).toMatchObject({ title: 'Résultats : Tombola de fin d’année', tombolaId: id });
    const namedName = seen.find((p) => p.id === named!.prize.id)!.winnerName!;
    expect(post.body).toContain(namedName);
    expect(post.body).toContain(`ticket n° ${String(shy!.prize.winningTicket).padStart(4, '0')}`);

    const twice = await h
      .http()
      .post(`/api/v1/admin/tombolas/${id}/announce`)
      .set(bearer(hr))
      .expect(409);
    expect(twice.body.code).toBe('tombola_announced');
    const late = await h
      .http()
      .put(`/api/v1/me/tombola/${id}/prizes/${shy!.prize.id}/consent`)
      .set(bearer(shy!.token))
      .send({ announce: true })
      .expect(409);
    expect(late.body.code).toBe('tombola_announced');
  });

  it('is locked in the database: a winner, the seed or the tickets cannot be changed', async () => {
    const prisma = h.get(PrismaService);
    const prize = await prisma.tombolaPrize.findFirstOrThrow({
      where: { tombolaId: id, position: 1 },
    });
    const other = await prisma.tombolaEntry.findFirstOrThrow({
      where: { tombolaId: id, id: { not: prize.winnerEntryId! } },
    });
    await expect(
      prisma.tombolaPrize.update({ where: { id: prize.id }, data: { winnerEntryId: other.id } }),
    ).rejects.toThrow(/locked/);
    await expect(
      prisma.tombola.update({ where: { id }, data: { seedRevealed: 'ff'.repeat(32) } }),
    ).rejects.toThrow(/locked/);
    await expect(prisma.tombolaEntry.delete({ where: { id: other.id } })).rejects.toThrow(/frozen/);

    const admin = await h.login('super.admin@wirky.test');
    const log = await h
      .http()
      .get(`/api/v1/admin/audit-log?entityId=${id}`)
      .set(bearer(admin))
      .expect(200);
    const actions = log.body.data.map((e: { action: string }) => e.action);
    expect(actions.filter((a: string) => a === 'tombola.draw')).toHaveLength(5);
    expect(actions).toEqual(
      expect.arrayContaining(['tombola.enter', 'tombola.consent', 'tombola.announce']),
    );
  });
});
