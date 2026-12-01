/**
 * Step 3 · tombola (screen 10, ADR 0014): lifecycle, tickets and the verifiable draw.
 *
 * The draw is "commit then reveal": when HR opens the tombola, the server picks a secret 32-byte seed and
 * publishes its SHA-256. The eligible tickets are frozen (ascending) at the first draw. Prize n (in order) goes
 * to the ticket at index `HMAC-SHA256(seed, "wirky-tombola:" + n)` (first 6 bytes, big-endian) modulo the number
 * of tickets still in the draw; that ticket leaves the draw. Once every prize is drawn the seed is revealed, so
 * anyone can check that its SHA-256 matches and recompute the winners.
 */

export type TombolaStatus = 'draft' | 'open' | 'closed' | 'drawn';

export interface TombolaTiming {
  openedAt: Date | null;
  entriesCloseAt: Date;
}

/** draft (not opened) · open (tickets available) · closed (waiting for the draw) · drawn (every prize drawn). */
export function tombolaStatus(
  t: TombolaTiming,
  prizes: { drawn: boolean }[],
  now: Date,
): TombolaStatus {
  if (!t.openedAt) return 'draft';
  if (prizes.length > 0 && prizes.every((p) => p.drawn)) return 'drawn';
  return now.getTime() < t.entriesCloseAt.getTime() ? 'open' : 'closed';
}

/** Ticket numbers are shown with four digits: 7 → "0007". */
export function formatTicket(n: number): string {
  return String(n).padStart(4, '0');
}

/** The message signed with the seed for the prize at this position (1 = first prize). */
export function drawMessage(position: number): string {
  return `wirky-tombola:${position}`;
}

/**
 * Index of the winning ticket among `remaining` tickets, from the HMAC (hex) of the prize's message.
 * 48 bits fit exactly in a JavaScript number; the modulo bias is below remaining / 2^48 (negligible).
 */
export function winnerIndex(hmacHex: string, remaining: number): number {
  if (remaining <= 0) throw new Error('No ticket left in the draw');
  if (!/^[0-9a-f]{12,}$/i.test(hmacHex)) throw new Error('Expected a hex HMAC');
  return parseInt(hmacHex.slice(0, 12), 16) % remaining;
}

/**
 * Replays the draw: the winning ticket of each prize, in order, given the HMAC function of the revealed seed.
 * Used by the API to draw and by anyone to check the result.
 */
export function replayDraw(
  tickets: readonly number[],
  prizeCount: number,
  hmac: (message: string) => string,
): number[] {
  const left = [...tickets].sort((a, b) => a - b);
  const winners: number[] = [];
  for (let position = 1; position <= prizeCount && left.length; position++) {
    const i = winnerIndex(hmac(drawMessage(position)), left.length);
    winners.push(left.splice(i, 1)[0]!);
  }
  return winners;
}
