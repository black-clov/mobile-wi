import { describe, expect, it } from 'vitest';
import { commentSchema, createPostSchema, firstDayPlanSchema } from '../src/schemas';

const person = '11111111-1111-4111-8111-111111111111';

describe('step 1 – first-day plan', () => {
  it('accepts a full plan and rejects bad times', () => {
    const plan = {
      date: '2026-12-08',
      locationLabel: 'WIRKY office',
      arrivalTime: '09:30',
      items: [{ time: '10:30', title: 'Welcome cake', highlight: true }],
    };
    expect(firstDayPlanSchema.parse(plan).bring).toEqual([]);
    expect(firstDayPlanSchema.safeParse({ ...plan, arrivalTime: '9h30' }).success).toBe(false);
    expect(firstDayPlanSchema.safeParse({ ...plan, arrivalTime: '1a:30' }).success).toBe(false);
    expect(firstDayPlanSchema.safeParse({ ...plan, arrivalTime: '24:00' }).success).toBe(false);
  });
});

describe('step 1 – posts', () => {
  it('requires the person and their consent for a new-joiner post', () => {
    expect(createPostSchema.safeParse({ kind: 'new_joiner', body: 'Bienvenue !' }).success).toBe(
      false,
    );
    expect(
      createPostSchema.safeParse({
        kind: 'new_joiner',
        body: 'Bienvenue !',
        subjectPersonId: person,
      }).success,
    ).toBe(false);
    expect(
      createPostSchema.safeParse({
        kind: 'new_joiner',
        body: 'Bienvenue !',
        subjectPersonId: person,
        consentConfirmed: true,
      }).success,
    ).toBe(true);
    expect(createPostSchema.safeParse({ kind: 'announcement', body: 'Tombola' }).success).toBe(
      true,
    );
  });
  it('trims comments and refuses empty ones', () => {
    expect(commentSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(commentSchema.parse({ body: '  Bienvenue ' }).body).toBe('Bienvenue');
  });
});
