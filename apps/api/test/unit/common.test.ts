import { beforeAll, describe, expect, it } from 'vitest';
import { resetEnvCache } from '../../src/config/env';
import { decrypt, encrypt, randomToken, sha256 } from '../../src/common/crypto';
import { redact } from '../../src/common/audit';
import { sniffMime } from '../../src/common/storage.service';
import { formatPeriod } from '../../src/common/util';
import { ExportsService } from '../../src/modules/timesheets/exports.service';
import { isOverdue } from '../../src/modules/timesheets/timesheet-view';

beforeAll(() => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://unused',
    JWT_ACCESS_SECRET: 'unit-access-secret-0123',
    JWT_REFRESH_SECRET: 'unit-refresh-secret-0123',
    ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64'),
  });
  resetEnvCache();
});

describe('application-level encryption (SE-05)', () => {
  it('round-trips with AES-256-GCM and a fresh IV each time', () => {
    const a = encrypt('JBSWY3DPEHPK3PXP');
    const b = encrypt('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe('JBSWY3DPEHPK3PXP');
  });
  it('detects tampering', () => {
    const parts = encrypt('secret').split('.');
    parts[3] = Buffer.from('other').toString('base64url');
    expect(() => decrypt(parts.join('.'))).toThrow();
  });
  it('creates 32-byte URL-safe tokens and hashes them (SE-06)', () => {
    const t = randomToken();
    expect(Buffer.from(t, 'base64url')).toHaveLength(32);
    expect(sha256(t)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('magic-byte detection (SE-04)', () => {
  it('recognises JPEG, PNG and PDF and refuses the rest', () => {
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xdb]))).toBe('image/jpeg');
    expect(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      'image/png',
    );
    expect(sniffMime(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
    expect(sniffMime(Buffer.from('MZ\x90\x00'))).toBeNull();
    expect(sniffMime(Buffer.from('<svg/>'))).toBeNull();
  });
});

describe('audit redaction', () => {
  it('removes secrets from snapshots', () => {
    expect(
      redact({ email: 'a@b.c', passwordHash: 'x', nested: { totpSecret: 'y', refreshToken: 'z' } }),
    ).toEqual({
      email: 'a@b.c',
      passwordHash: '[redacted]',
      nested: { totpSecret: '[redacted]', refreshToken: '[redacted]' },
    });
  });
});

describe('finance CSV (TS-11)', () => {
  it('escapes separators and neutralises spreadsheet formulas', () => {
    const svc = new ExportsService({} as never);
    const csv = svc.toCsv([
      {
        consultant: '=HYPERLINK("x")',
        employeeNumber: '',
        client: 'Bank, SA',
        assignment: 'Dev',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        daysWorked: 2.5,
        dailyRate: 3500,
        currency: 'MAD',
        amountExclTax: 8750,
        approvedBy: 'Karim',
        approvedAt: '',
      },
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Bank, SA"');
    expect(csv).toContain(',2.5,3500,MAD,8750,');
  });
});

describe('period labels and overdue rule', () => {
  it('formats weeks and months per locale', () => {
    expect(formatPeriod('2026-12-01', '2026-12-31', 'en')).toBe('December 2026');
    expect(formatPeriod('2026-12-07', '2026-12-13', 'fr')).toBe('7 déc. – 13 déc. 2026');
  });
  it('treats unsubmitted past periods as overdue (TS-10)', () => {
    expect(isOverdue('draft', '2026-12-13', '2026-12-14')).toBe(true);
    expect(isOverdue('rejected', '2026-12-13', '2026-12-14')).toBe(true);
    expect(isOverdue('submitted', '2026-12-13', '2026-12-14')).toBe(false);
    expect(isOverdue('draft', '2026-12-13', '2026-12-13')).toBe(false);
  });
});
