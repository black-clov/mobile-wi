import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { formatTicket, replayDraw, tombolaInputSchema, tombolaStatus, winnerIndex } from '../src';

const hmacWith = (seedHex: string) => (message: string) =>
  createHmac('sha256', Buffer.from(seedHex, 'hex')).update(message).digest('hex');
const SEED = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

describe('Step 3 · tombola lifecycle (ADR 0014)', () => {
  const t = {
    openedAt: new Date('2026-12-01T09:00:00Z'),
    entriesCloseAt: new Date('2026-12-18T23:00:00Z'),
  };
  const now = new Date('2026-12-10T00:00:00Z');
  const later = new Date('2026-12-19T00:00:00Z');

  it('is a draft until opened, open until entries close, then closed until every prize is drawn', () => {
    expect(tombolaStatus({ ...t, openedAt: null }, [{ drawn: false }], now)).toBe('draft');
    expect(tombolaStatus(t, [{ drawn: false }], now)).toBe('open');
    expect(tombolaStatus(t, [{ drawn: true }, { drawn: false }], later)).toBe('closed');
    expect(tombolaStatus(t, [{ drawn: true }, { drawn: true }], later)).toBe('drawn');
  });

  it('shows ticket numbers with four digits', () => {
    expect(formatTicket(7)).toBe('0007');
    expect(formatTicket(12345)).toBe('12345');
  });
});

describe('Step 3 · verifiable draw', () => {
  const tickets = Array.from({ length: 40 }, (_, i) => i + 1);

  it('is reproducible from the revealed seed (fixed test vector)', () => {
    const winners = replayDraw(tickets, 5, hmacWith(SEED));
    expect(winners).toEqual(replayDraw([...tickets].reverse(), 5, hmacWith(SEED)));
    expect(winners).toMatchInlineSnapshot(`
      [
        33,
        18,
        23,
        19,
        1,
      ]
    `);
  });

  it('never picks the same ticket twice and stops when tickets run out', () => {
    const winners = replayDraw([3, 9, 27], 5, hmacWith(SEED));
    expect(winners).toHaveLength(3);
    expect(new Set(winners)).toEqual(new Set([3, 9, 27]));
  });

  it('gives a different result with another seed', () => {
    const other = 'ff'.repeat(32);
    expect(replayDraw(tickets, 5, hmacWith(other))).not.toEqual(
      replayDraw(tickets, 5, hmacWith(SEED)),
    );
  });

  it('picks every ticket about as often (no visible bias over 4,000 seeds)', () => {
    const counts = new Array(8).fill(0);
    for (let i = 0; i < 4000; i++) {
      const seed = createHmac('sha256', 'test').update(String(i)).digest('hex');
      counts[winnerIndex(hmacWith(seed)('wirky-tombola:1'), 8)]++;
    }
    for (const c of counts) expect(c).toBeGreaterThan(400); // 500 expected each
  });

  it('refuses an empty draw or a malformed HMAC', () => {
    expect(() => winnerIndex('abcdefabcdef', 0)).toThrow();
    expect(() => winnerIndex('not-hex', 3)).toThrow();
  });
});

describe('Step 3 · tombola form', () => {
  const ok = {
    titleFr: 'Tombola de fin d’année',
    entriesCloseAt: '2026-12-18T23:59:00+01:00',
    drawAt: '2026-12-19T17:00:00+01:00',
    prizes: [{ labelFr: 'Tablette' }],
  };
  it('needs at least one prize and entries closing before the draw', () => {
    expect(tombolaInputSchema.safeParse(ok).success).toBe(true);
    expect(tombolaInputSchema.safeParse({ ...ok, prizes: [] }).success).toBe(false);
    expect(
      tombolaInputSchema.safeParse({ ...ok, entriesCloseAt: '2026-12-20T00:00:00+01:00' }).success,
    ).toBe(false);
  });
});
