import { describe, expect, it } from 'vitest';
import { can, isStaff } from '../src/domain/permissions';
import {
  assignmentSchema,
  loginSchema,
  reviewDocumentSchema,
  timesheetDayInputSchema,
  updateTimesheetSchema,
} from '../src/schemas';

describe('permission helpers', () => {
  it('follows the section 2 matrix', () => {
    expect(can(['collaborator'], 'timesheets', 'W')).toBe(true);
    expect(can(['collaborator'], 'users_and_roles', 'R')).toBe(false);
    expect(can(['hr'], 'onboarding_documents', 'A')).toBe(true);
    expect(can(['finance'], 'onboarding_documents', 'R')).toBe(false);
    expect(can(['delivery_manager'], 'timesheets', 'A')).toBe(true);
    expect(can(['super_admin'], 'users_and_roles', 'W')).toBe(true);
    expect(can(['hr', 'finance'], 'exports', 'R')).toBe(true);
  });
  it('detects staff', () => {
    expect(isStaff(['collaborator'])).toBe(false);
    expect(isStaff(['collaborator', 'hr'])).toBe(true);
  });
});

describe('schemas', () => {
  it('normalises emails at login', () => {
    expect(loginSchema.parse({ email: ' Salma@Wirky.Test ', password: 'x' }).email).toBe(
      'salma@wirky.test',
    );
  });
  it('rejects an off reason on a worked day', () => {
    expect(
      timesheetDayInputSchema.safeParse({ date: '2026-12-08', value: 'full', offReason: 'sick' })
        .success,
    ).toBe(false);
    expect(
      updateTimesheetSchema.safeParse({
        days: [{ date: '2026-12-08', value: 'off', offReason: 'sick' }],
      }).success,
    ).toBe(true);
  });
  it('requires a reason to reject a document', () => {
    expect(reviewDocumentSchema.safeParse({ decision: 'reject' }).success).toBe(false);
    expect(reviewDocumentSchema.safeParse({ decision: 'accept' }).success).toBe(true);
  });
  it('validates assignment dates and approvers', () => {
    const base = {
      personId: '11111111-1111-4111-8111-111111111111',
      clientId: '22222222-2222-4222-8222-222222222222',
      approverContactIds: ['33333333-3333-4333-8333-333333333333'],
      roleTitle: 'Senior Java Developer',
      startDate: '2026-12-08',
      endDate: '2026-12-01',
      workMode: 'hybrid',
      timesheetFrequency: 'weekly',
      dailyRateMinor: 300000,
      currency: 'MAD',
    };
    expect(assignmentSchema.safeParse(base).success).toBe(false);
    expect(assignmentSchema.safeParse({ ...base, endDate: '2027-06-30' }).success).toBe(true);
    expect(
      assignmentSchema.safeParse({ ...base, endDate: null, approverContactIds: [] }).success,
    ).toBe(false);
  });
});
