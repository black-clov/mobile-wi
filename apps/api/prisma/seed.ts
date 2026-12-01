/**
 * Seed data for local and staging (section 12.3). NEVER run in production.
 * Dates are relative to today so the demo always shows timesheets in every status.
 *
 * Accounts (password Wirky!2026demo): super.admin, hr, delivery, finance, recruiter,
 * salma.benali, salma.elamrani (new hire) … @wirky.test. Staff accounts have TOTP enabled with the
 * shared demo secret SEED_TOTP_SECRET below (add it to any authenticator app).
 */
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config as loadEnv } from 'dotenv';
import { resolve as resolvePath } from 'node:path';
import { PrismaClient, type Prisma, type RoleCode } from '@prisma/client';
import {
  addDays,
  moroccanHolidays,
  periodFor,
  portugueseHolidays,
  PRIVACY_NOTICE_VERSION,
  todayInZone,
  workingDays,
  type DayValue,
  zonedTimeToInstant,
} from '@wirky/shared';
import * as argon2 from 'argon2';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

loadEnv({ path: resolvePath(__dirname, '../../../.env'), quiet: true });

export const SEED_PASSWORD = 'Wirky!2026demo';
export const SEED_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

const prisma = new PrismaClient();
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

function encrypt(plain: string): string {
  const key = Buffer.from(process.env.ENCRYPTION_KEY ?? '', 'base64');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    c.getAuthTag().toString('base64url'),
    enc.toString('base64url'),
  ].join('.');
}

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? 'us-east-1',
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? '',
    secretAccessKey: process.env.S3_SECRET_KEY ?? '',
  },
});

/** A tiny but valid one-page PDF with a line of text. */
function samplePdf(title: string): Buffer {
  const text = title.replace(/[()\\]/g, '');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 20 Tf 60 760 Td (${text}) Tj ET BT /F1 11 Tf 60 730 Td (WIRKY Connect - demo document, not a real record) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/**
 * Demo "team photo" for the club post: an illustration in brand colours (a navy pitch with yellow lines),
 * generated here so no real photo of anyone is ever seeded.
 */
function samplePitchPng(width = 480, height = 270): Buffer {
  const navy = [0x17, 0x17, 0x17];
  const yellow = [0xfd, 0xbb, 0x30];
  const rows: Buffer[] = [];
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x - cx, y - cy);
      const line =
        x < 12 || x >= width - 12 || y < 12 || y >= height - 12
          ? (x >= 8 && x < 12) ||
            (x >= width - 12 && x < width - 8) ||
            (y >= 8 && y < 12) ||
            (y >= height - 12 && y < height - 8)
          : Math.abs(x - cx) < 2 || Math.abs(r - 48) < 2 || r < 5;
      row.set(line ? yellow : navy, 1 + x * 3);
    }
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let storageOk = true;
async function storeFile(uploadedById: string | null, name: string, title: string, image?: Buffer) {
  const id = randomUUID();
  const ext = image ? 'png' : 'pdf';
  const mimeType = image ? 'image/png' : 'application/pdf';
  const key = `seed/${id}.${ext}`;
  const body = image ?? samplePdf(title);
  if (storageOk) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: key,
          Body: body,
          ContentType: mimeType,
        }),
      );
    } catch (e) {
      storageOk = false;
      console.warn(
        `! Object storage not reachable (${(e as Error).message}); seeding file records without content.`,
      );
    }
  }
  return prisma.file.create({
    data: {
      id,
      storageKey: key,
      originalName: name,
      mimeType,
      sizeBytes: body.length,
      sha256: createHash('sha256').update(body).digest('hex'),
      uploadedById,
      confirmedAt: new Date(),
      scanStatus: 'clean',
    },
  });
}

async function reset() {
  const tables = await prisma.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  // Audit logs are append-only via a trigger; TRUNCATE is still allowed for local/staging resets.
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to seed a production database');
  console.log('Seeding WIRKY Connect…');
  await reset();
  const passwordHash = await argon2.hash(SEED_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const today = todayInZone('Africa/Casablanca');
  const year = Number(today.slice(0, 4));

  // ── Public holidays: Morocco and Portugal, current and next year (TS-03)
  await prisma.publicHoliday.createMany({
    data: [year, year + 1]
      .flatMap((y) => [...moroccanHolidays(y), ...portugueseHolidays(y)])
      .map((h) => ({ ...h, date: d(h.date) })),
    skipDuplicates: true,
  });

  // ── Staff
  async function staff(
    email: string,
    firstName: string,
    lastName: string,
    roles: RoleCode[],
    extra: Partial<Prisma.UserCreateInput> = {},
    profile: { jobTitle?: string; welcomeNote?: string } = {},
  ) {
    return prisma.user.create({
      data: {
        email,
        passwordHash,
        locale: 'fr',
        totpSecret: encrypt(SEED_TOTP_SECRET),
        totpEnabled: true,
        privacyAcceptedVersion: PRIVACY_NOTICE_VERSION,
        privacyAcceptedAt: new Date(),
        roles: { create: roles.map((role) => ({ role })) },
        staffProfile: {
          create: {
            firstName,
            lastName,
            jobTitle: profile.jobTitle ?? roles[0],
            welcomeNote: profile.welcomeNote ?? null,
            phone: '+212 522 00 00 00',
          },
        },
        ...extra,
      },
    });
  }
  await staff(
    'super.admin@wirky.test',
    'Amine',
    'Admin',
    ['super_admin'],
    {},
    { jobTitle: 'Responsable IT' },
  );
  const hrUser = await staff(
    'hr@wirky.test',
    'Leila',
    'Haddad',
    ['hr'],
    {},
    { jobTitle: 'Responsable RH' },
  );
  const delivery = await staff(
    'delivery@wirky.test',
    'Youssef',
    'Alaoui',
    ['delivery_manager'],
    {},
    { jobTitle: 'Delivery manager' },
  );
  await staff('finance@wirky.test', 'Rachid', 'Tazi', ['finance'], {}, { jobTitle: 'Finance' });
  const nadia = await staff(
    'recruiter@wirky.test',
    'Nadia',
    'Bennani',
    ['recruiter'],
    {},
    {
      jobTitle: 'Chargée RH · recrutement',
      welcomeNote:
        'Je vous accompagne dès le premier jour. Une question sur votre contrat, vos documents ou votre arrivée ? Écrivez-moi.',
    },
  );

  // ── Document types (DO-01) and onboarding template (DO-02)
  const types = {
    contract: await prisma.documentType.create({
      data: {
        code: 'employment_contract',
        labelFr: 'Contrat de travail',
        labelEn: 'Employment contract',
        required: true,
        uploader: 'staff',
        formats: ['pdf'],
        hasExpiry: false,
        isContract: true,
      },
    }),
    nda: await prisma.documentType.create({
      data: {
        code: 'nda',
        labelFr: 'Accord de confidentialité',
        labelEn: 'Confidentiality agreement',
        required: true,
        uploader: 'staff',
        formats: ['pdf'],
        hasExpiry: false,
        isContract: true,
      },
    }),
    cin: await prisma.documentType.create({
      data: {
        code: 'cin',
        labelFr: "Carte d'identité nationale (CIN)",
        labelEn: 'National ID card (CIN)',
        required: true,
        uploader: 'person',
        formats: ['jpg', 'png', 'pdf'],
        hasExpiry: true,
      },
    }),
    rib: await prisma.documentType.create({
      data: {
        code: 'rib',
        labelFr: 'Relevé d’identité bancaire (RIB)',
        labelEn: 'Bank details (RIB)',
        required: true,
        uploader: 'person',
        formats: ['jpg', 'png', 'pdf'],
        hasExpiry: false,
      },
    }),
    diploma: await prisma.documentType.create({
      data: {
        code: 'diploma',
        labelFr: 'Diplôme le plus élevé',
        labelEn: 'Highest diploma',
        required: true,
        uploader: 'person',
        formats: ['jpg', 'png', 'pdf'],
        hasExpiry: false,
      },
    }),
    siteAccess: await prisma.documentType.create({
      data: {
        code: 'client_site_access',
        labelFr: "Formulaire d'accès au site client",
        labelEn: 'Client site access form',
        required: true,
        uploader: 'staff',
        formats: ['pdf'],
        hasExpiry: false,
      },
    }),
    photo: await prisma.documentType.create({
      data: {
        code: 'photo',
        labelFr: 'Photo d’identité',
        labelEn: 'ID photo',
        required: false,
        uploader: 'person',
        formats: ['jpg', 'png'],
        hasExpiry: false,
      },
    }),
    passport: await prisma.documentType.create({
      data: {
        code: 'passport',
        labelFr: 'Passeport',
        labelEn: 'Passport',
        required: false,
        uploader: 'person',
        formats: ['jpg', 'png', 'pdf'],
        hasExpiry: true,
      },
    }),
  };
  const template = await prisma.onboardingTemplate.create({
    data: {
      name: 'New consultant – Morocco',
      entity: 'WIRKY_MA',
      items: {
        create: [
          types.contract,
          types.nda,
          types.cin,
          types.rib,
          types.diploma,
          types.siteAccess,
        ].map((t, i) => ({ documentTypeId: t.id, position: i, dueOffsetDays: -3 })),
      },
    },
    include: { items: true },
  });
  await prisma.onboardingTemplate.create({
    data: {
      name: 'New consultant – Portugal',
      entity: 'WIRKY_PT',
      items: {
        create: [types.contract, types.nda, types.passport, types.rib, types.diploma].map(
          (t, i) => ({ documentTypeId: t.id, position: i, dueOffsetDays: -3 }),
        ),
      },
    },
  });

  // ── Clients with approver contacts (fictitious)
  const atlas = await prisma.client.create({
    data: {
      name: 'Atlas Bank',
      legalName: 'Atlas Bank SA (demo)',
      country: 'MA',
      billingEmail: 'billing@atlasbank.wirky.test',
      contacts: {
        create: [
          {
            name: 'Karim Idrissi',
            email: 'karim.approver@atlasbank.wirky.test',
            jobTitle: 'IT delivery manager',
            isApprover: true,
          },
          {
            name: 'Sara Lahlou',
            email: 'sara.backup@atlasbank.wirky.test',
            jobTitle: 'Head of applications',
            isApprover: true,
          },
        ],
      },
    },
    include: { contacts: true },
  });
  const lusa = await prisma.client.create({
    data: {
      name: 'Lusa Telecom',
      legalName: 'Lusa Telecom SA (demo)',
      country: 'PT',
      billingEmail: 'billing@lusatelecom.wirky.test',
      contacts: {
        create: [
          {
            name: 'João Martins',
            email: 'joao.approver@lusatelecom.wirky.test',
            jobTitle: 'Engineering manager',
            isApprover: true,
          },
        ],
      },
    },
    include: { contacts: true },
  });
  const karim = atlas.contacts.find((c) => c.name === 'Karim Idrissi')!;
  const joao = lusa.contacts[0]!;

  // ── People
  async function person(
    email: string,
    firstName: string,
    lastName: string,
    opts: {
      status: 'onboarding' | 'active';
      entity?: 'WIRKY_MA' | 'WIRKY_PT';
      employeeNumber?: string;
      locale?: 'fr' | 'en';
      acceptedInvite?: boolean;
    },
  ) {
    const role: RoleCode = 'collaborator';
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: opts.acceptedInvite === false ? null : passwordHash,
        locale: opts.locale ?? 'fr',
        privacyAcceptedVersion: email === 'salma.benali@wirky.test' ? null : PRIVACY_NOTICE_VERSION,
        roles: { create: { role } },
      },
    });
    return prisma.person.create({
      data: {
        userId: user.id,
        firstName,
        lastName,
        status: opts.status,
        entity: opts.entity ?? 'WIRKY_MA',
        employeeNumber: opts.employeeNumber,
        managerId: delivery.id,
        phone: '+212 600 00 00 00',
      },
    });
  }

  const salma = await person('salma.benali@wirky.test', 'Salma', 'Benali', {
    status: 'active',
    employeeNumber: 'WMA-0042',
  });
  const consultants = [
    salma,
    await person('omar.chraibi@wirky.test', 'Omar', 'Chraibi', {
      status: 'active',
      employeeNumber: 'WMA-0043',
      locale: 'fr',
    }),
    await person('ines.fassi@wirky.test', 'Inès', 'Fassi', {
      status: 'active',
      employeeNumber: 'WMA-0044',
      locale: 'fr',
    }),
    await person('mehdi.kettani@wirky.test', 'Mehdi', 'Kettani', {
      status: 'active',
      employeeNumber: 'WMA-0045',
    }),
    await person('rita.sousa@wirky.test', 'Rita', 'Sousa', {
      status: 'active',
      entity: 'WIRKY_PT',
      employeeNumber: 'WPT-0007',
    }),
  ];
  const candidate = await person('salma.elamrani@wirky.test', 'Salma', 'El Amrani', {
    status: 'onboarding',
    employeeNumber: 'WMA-0050',
  });
  const newHire = await person('yassine.berrada@wirky.test', 'Yassine', 'Berrada', {
    status: 'onboarding',
    employeeNumber: 'WMA-0051',
    locale: 'fr',
  });
  await person('hajar.ouazzani@wirky.test', 'Hajar', 'Ouazzani', {
    status: 'onboarding',
    acceptedInvite: false,
  });

  // ── Assignments (5 active)
  const startSalma = addDays(today, -56);
  const assignmentData = [
    {
      p: consultants[0]!,
      client: atlas,
      approver: karim,
      role: 'Senior Java Developer',
      start: startSalma,
      end: `${year + 1}-06-30`,
      mode: 'hybrid' as const,
      loc: 'Casablanca',
      rate: 350000,
      cur: 'MAD',
    },
    {
      p: consultants[1]!,
      client: atlas,
      approver: karim,
      role: 'DevOps Engineer',
      start: addDays(today, -120),
      end: addDays(today, 40),
      mode: 'on_site' as const,
      loc: 'Casablanca',
      rate: 320000,
      cur: 'MAD',
    },
    {
      p: consultants[2]!,
      client: atlas,
      approver: karim,
      role: 'QA Lead',
      start: addDays(today, -90),
      end: `${year + 1}-03-31`,
      mode: 'hybrid' as const,
      loc: 'Rabat',
      rate: 300000,
      cur: 'MAD',
    },
    {
      p: consultants[3]!,
      client: lusa,
      approver: joao,
      role: 'Backend Developer',
      start: addDays(today, -70),
      end: addDays(today, 55),
      mode: 'remote' as const,
      loc: 'Remote from Casablanca',
      rate: 45000,
      cur: 'EUR',
    },
    {
      p: consultants[4]!,
      client: lusa,
      approver: joao,
      role: 'Data Engineer',
      start: addDays(today, -100),
      end: `${year + 1}-09-30`,
      mode: 'on_site' as const,
      loc: 'Lisbon',
      rate: 52000,
      cur: 'EUR',
    },
  ];
  const assignments = [];
  for (const a of assignmentData) {
    assignments.push(
      await prisma.assignment.create({
        data: {
          personId: a.p.id,
          clientId: a.client.id,
          roleTitle: a.role,
          startDate: d(a.start),
          endDate: d(a.end),
          workMode: a.mode,
          location: a.loc,
          timesheetFrequency: 'weekly',
          dailyRateMinor: a.rate,
          currency: a.cur,
          status: 'active',
          approvers: { create: { contactId: a.approver.id, isPrimary: true } },
        },
        include: { person: true },
      }),
    );
  }
  // Second approver on Salma's assignment (backup approver, section 16).
  await prisma.assignmentApprover.create({
    data: {
      assignmentId: assignments[0]!.id,
      contactId: atlas.contacts.find((c) => c.name === 'Sara Lahlou')!.id,
      isPrimary: false,
    },
  });
  // Ended assignment in Salma's history (AS-03).
  await prisma.assignment.create({
    data: {
      personId: salma.id,
      clientId: lusa.id,
      roleTitle: 'Java Developer',
      startDate: d(addDays(today, -400)),
      endDate: d(addDays(today, -60)),
      workMode: 'remote',
      timesheetFrequency: 'monthly',
      dailyRateMinor: 40000,
      currency: 'EUR',
      status: 'ended',
    },
  });

  // ── Timesheets in every status
  const holidays = new Set(
    (await prisma.publicHoliday.findMany()).map(
      (h) => `${h.country}:${h.date.toISOString().slice(0, 10)}`,
    ),
  );
  async function timesheet(
    a: (typeof assignments)[number],
    weeksAgo: number,
    status: 'draft' | 'submitted' | 'approved' | 'rejected',
    opts: {
      fill?: number;
      submittedDaysAgo?: number;
      comment?: string;
      approver?: { id: string; name: string };
    } = {},
  ) {
    const period = periodFor(addDays(today, -7 * weeksAgo), 'weekly');
    const days = workingDays(
      period,
      a.startDate.toISOString().slice(0, 10),
      a.endDate?.toISOString().slice(0, 10) ?? null,
    );
    const country = a.person.entity === 'WIRKY_PT' ? 'PT' : 'MA';
    const fill = opts.fill ?? days.length;
    const submittedAt =
      opts.submittedDaysAgo != null
        ? new Date(Date.now() - opts.submittedDaysAgo * 86_400_000)
        : status === 'draft'
          ? null
          : new Date(`${period.end}T17:00:00Z`);
    const decidedAt =
      status === 'approved' || status === 'rejected'
        ? new Date(submittedAt!.getTime() + 20 * 3600_000)
        : null;
    // Created as a draft with its days, then moved to its final status, like the real flow
    // (the database refuses changes to the days of an approved timesheet).
    const ts = await prisma.timesheet.create({
      data: {
        assignmentId: a.id,
        periodStart: d(period.start),
        periodEnd: d(period.end),
        status: 'draft',
        days: {
          create: days.map((date, i) => {
            if (holidays.has(`${country}:${date}`))
              return { date: d(date), value: 'off' as const, offReason: 'public_holiday' as const };
            if (i >= fill) return { date: d(date) };
            const value: DayValue = i === 2 && weeksAgo % 2 === 0 ? 'half' : 'full';
            return {
              date: d(date),
              value,
              location: i % 2 === 0 ? ('on_site' as const) : ('remote' as const),
              note: value === 'half' ? 'Medical appointment' : null,
            };
          }),
        },
      },
    });
    if (status === 'draft') return ts;
    return prisma.timesheet.update({
      where: { id: ts.id },
      data: {
        status,
        submittedAt,
        decidedAt,
        decidedByType: decidedAt ? 'client' : null,
        decidedById: decidedAt ? opts.approver?.id : null,
        decidedByName: decidedAt ? opts.approver?.name : null,
        decisionComment: opts.comment ?? null,
      },
    });
  }
  const [aSalma, aOmar, aInes, aMehdi, aRita] = assignments as [
    (typeof assignments)[number],
    (typeof assignments)[number],
    (typeof assignments)[number],
    (typeof assignments)[number],
    (typeof assignments)[number],
  ];
  const k = { id: karim.id, name: karim.name };
  const j = { id: joao.id, name: joao.name };
  // Salma: history approved, last week rejected (to correct), current week in progress (3 of 5 filled).
  for (const w of [7, 6, 5, 4, 3, 2]) await timesheet(aSalma, w, 'approved', { approver: k });
  await timesheet(aSalma, 1, 'rejected', {
    approver: k,
    comment: 'Wednesday was a half day, please correct.',
  });
  await timesheet(aSalma, 0, 'draft', { fill: 3 });
  // Omar: submitted 6 days ago without client answer → escalation / approve on behalf demo.
  for (const w of [4, 3, 2]) await timesheet(aOmar, w, 'approved', { approver: k });
  await timesheet(aOmar, 1, 'submitted', { submittedDaysAgo: 6 });
  await timesheet(aOmar, 0, 'draft', { fill: 0 });
  // Inès: last week overdue (draft after period end).
  for (const w of [3, 2]) await timesheet(aInes, w, 'approved', { approver: k });
  await timesheet(aInes, 1, 'draft', { fill: 2 });
  // Mehdi: submitted yesterday, awaiting client.
  for (const w of [3, 2]) await timesheet(aMehdi, w, 'approved', { approver: j });
  await timesheet(aMehdi, 1, 'submitted', { submittedDaysAgo: 1 });
  // Rita (Portugal): approved history.
  for (const w of [4, 3, 2, 1]) await timesheet(aRita, w, 'approved', { approver: j });

  // ── Onboarding: candidate mirrors the mock-up (4 of 6 done)
  const firstDay = addDays(today, 10);
  async function checklist(personId: string) {
    return prisma.onboardingChecklist.create({
      data: {
        personId,
        templateId: template.id,
        firstDayDate: d(firstDay),
        items: {
          create: template.items.map((it) => ({
            documentTypeId: it.documentTypeId,
            position: it.position,
            dueDate: d(addDays(firstDay, it.dueOffsetDays)),
          })),
        },
      },
    });
  }
  const hr = await prisma.user.findUniqueOrThrow({ where: { email: 'hr@wirky.test' } });
  async function doc(
    personId: string,
    personUserId: string,
    type: { id: string; code: string; labelEn: string; uploader: string; isContract: boolean },
    status: 'pending' | 'in_review' | 'accepted' | 'rejected',
    extra: { reason?: string; expiresAt?: string; accepted?: string } = {},
  ) {
    const file = await storeFile(
      type.uploader === 'staff' ? hr.id : personUserId,
      `${type.code}.pdf`,
      type.labelEn,
    );
    const document = await prisma.document.create({
      data: {
        personId,
        typeId: type.id,
        fileId: file.id,
        status,
        rejectionReason: extra.reason ?? null,
        expiresAt: extra.expiresAt ? d(extra.expiresAt) : null,
        reviewedById: status === 'accepted' || status === 'rejected' ? hr.id : null,
        reviewedAt: status === 'accepted' || status === 'rejected' ? new Date() : null,
      },
    });
    if (extra.accepted) {
      await prisma.contractAcceptance.create({
        data: {
          documentId: document.id,
          typedName: extra.accepted,
          ip: '127.0.0.1',
          userAgent: 'seed',
          fileSha256: file.sha256!,
        },
      });
    }
    return document;
  }
  await checklist(candidate.id);
  await doc(candidate.id, candidate.userId, types.contract, 'accepted', {
    accepted: 'Salma El Amrani',
  });
  await doc(candidate.id, candidate.userId, types.nda, 'accepted', { accepted: 'Salma El Amrani' });
  await doc(candidate.id, candidate.userId, types.cin, 'accepted', {
    expiresAt: addDays(today, 25),
  });
  await doc(candidate.id, candidate.userId, types.rib, 'accepted');

  // New hire: documents waiting for HR review, one rejected, a contract to accept.
  await checklist(newHire.id);
  await doc(newHire.id, newHire.userId, types.contract, 'pending');
  await doc(newHire.id, newHire.userId, types.cin, 'in_review', { expiresAt: `${year + 4}-05-01` });
  await doc(newHire.id, newHire.userId, types.rib, 'rejected', {
    reason: 'The bank name is cut off. Please send the full page.',
  });
  await doc(newHire.id, newHire.userId, types.diploma, 'in_review');

  // Salma's own (complete) file.
  for (const t of [types.contract, types.nda])
    await doc(salma.id, salma.userId, t, 'accepted', { accepted: 'Salma Benali' });
  await doc(salma.id, salma.userId, types.cin, 'accepted', { expiresAt: `${year + 3}-02-11` });

  // ── Step 1 (V1 intranet): welcome profiles, first-day plan, company feed (French by default)
  await prisma.person.update({
    where: { id: candidate.id },
    data: { jobTitle: 'QA Engineer', team: 'Delivery', hrContactId: nadia.id },
  });
  await prisma.person.update({
    where: { id: newHire.id },
    data: { jobTitle: 'Développeur Java', team: 'Delivery', hrContactId: nadia.id },
  });
  for (const [p, title] of [
    [consultants[0]!, 'Senior Java Developer'],
    [consultants[1]!, 'DevOps Engineer'],
    [consultants[2]!, 'QA Lead'],
    [consultants[3]!, 'Backend Developer'],
    [consultants[4]!, 'Data Engineer'],
  ] as const) {
    await prisma.person.update({
      where: { id: p.id },
      data: { jobTitle: title, team: 'Delivery', hrContactId: hrUser.id },
    });
  }
  await prisma.firstDayPlan.create({
    data: {
      personId: candidate.id,
      date: d(firstDay),
      locationLabel: 'Bureaux WIRKY',
      address: 'Casablanca (adresse à compléter)',
      arrivalTime: '09:30',
      meetingPoint: 'Demandez Nadia à l’accueil',
      bring: ['Votre CIN (original)'],
      items: {
        create: [
          { position: 0, time: '09:30', title: 'Accueil par Nadia et visite des bureaux' },
          {
            position: 1,
            time: '10:30',
            title: 'Gâteau de bienvenue avec l’équipe',
            subtitle: 'Open space · une tradition WIRKY',
            highlight: true,
          },
          { position: 2, time: '11:30', title: 'Ordinateur, badge et accès avec l’équipe IT' },
          {
            position: 3,
            time: '14:00',
            title: 'Rencontre avec votre lead QA et votre parrain, Omar',
          },
        ],
      },
    },
  });

  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
  const welcomePost = await prisma.post.create({
    data: {
      kind: 'new_joiner',
      authorId: hrUser.id,
      body: 'Souhaitons la bienvenue à Yassine Berrada, notre nouveau Développeur Java dans l’équipe Delivery ! Passez lui dire bonjour et aidez-le à se sentir chez lui.',
      subjectPersonId: newHire.id,
      consentRecordedById: hrUser.id,
      consentRecordedAt: hoursAgo(3),
      publishedAt: hoursAgo(2),
    },
  });
  const reactors = [
    delivery.id,
    nadia.id,
    hrUser.id,
    consultants[0]!.userId,
    consultants[1]!.userId,
    consultants[2]!.userId,
    consultants[3]!.userId,
  ];
  await prisma.postReaction.createMany({
    data: [
      ...reactors.map((userId) => ({ postId: welcomePost.id, userId, kind: 'congrats' as const })),
      ...reactors
        .slice(0, 4)
        .map((userId) => ({ postId: welcomePost.id, userId, kind: 'welcome' as const })),
      ...reactors
        .slice(0, 2)
        .map((userId) => ({ postId: welcomePost.id, userId, kind: 'clap' as const })),
      ...[delivery.id, consultants[2]!.userId, consultants[3]!.userId].map((userId) => ({
        postId: welcomePost.id,
        userId,
        kind: 'love' as const,
      })),
    ],
  });
  await prisma.postComment.createMany({
    data: [
      {
        postId: welcomePost.id,
        authorId: delivery.id,
        body: 'Bienvenue dans la famille, Yassine ! Ravi de t’avoir avec nous.',
        createdAt: hoursAgo(1.8),
      },
      {
        postId: welcomePost.id,
        authorId: consultants[2]!.userId,
        body: 'Bienvenue ! Désolée d’avoir raté le gâteau, on se voit à l’afterwork vendredi.',
        createdAt: hoursAgo(1.2),
      },
      {
        postId: welcomePost.id,
        authorId: consultants[1]!.userId,
        body: 'Content de t’avoir dans l’équipe. Un café à 14h ?',
        createdAt: hoursAgo(0.5),
      },
    ],
  });
  await prisma.post.create({
    data: {
      kind: 'announcement',
      authorId: hrUser.id,
      title: 'La tombola de fin d’année est ouverte',
      body: 'Gratuite pour tous les collaborateurs. Tirage au sort en direct le 19 décembre.',
      publishedAt: hoursAgo(26),
    },
  });
  await prisma.post.create({
    data: {
      kind: 'general',
      authorId: hrUser.id,
      body: 'Les nouvelles cartes de mutuelle sont disponibles à l’accueil. Pensez à passer les récupérer cette semaine.',
      publishedAt: hoursAgo(72),
    },
  });

  // ── Notifications for Salma's home
  await prisma.notification.createMany({
    data: [
      {
        userId: salma.userId,
        type: 'timesheet_rejected',
        title: 'Timesheet needs changes',
        body: 'Last week · Wednesday was a half day, please correct.',
        link: '/timesheet',
      },
      {
        userId: salma.userId,
        type: 'approval_result',
        title: 'Timesheet approved',
        body: `Approved by ${karim.name}`,
        link: '/timesheets/history',
        readAt: new Date(),
      },
    ],
  });

  // ── Step 2 (V1 intranet): request catalogue, attestation details, hire dates, HR backup
  for (const [i, p] of consultants.entries()) {
    await prisma.person.update({
      where: { id: p.id },
      data: { hireDate: d(addDays(today, -(400 + i * 90))) },
    });
  }
  await prisma.person.update({ where: { id: candidate.id }, data: { hireDate: d(firstDay) } });
  // Nadia's colleague Leila answers for her when she is away.
  await prisma.staffProfile.update({
    where: { userId: nadia.id },
    data: { backupUserId: hrUser.id },
  });
  const toFill = '[à compléter par les RH]';
  await prisma.attestationSettings.createMany({
    data: [
      {
        entity: 'WIRKY_MA',
        legalName: 'WIRKY Morocco',
        address: `Adresse ${toFill}`,
        city: 'Casablanca',
        registration: `RC ${toFill} · ICE ${toFill}`,
        signatoryName: 'Leila Haddad',
        signatoryTitle: 'Responsable RH',
      },
      {
        entity: 'WIRKY_PT',
        legalName: 'WIRKY Portugal',
        address: `Morada ${toFill}`,
        city: 'Lisboa',
        registration: `NIPC ${toFill}`,
        signatoryName: 'Leila Haddad',
        signatoryTitle: 'Responsable RH',
      },
    ],
  });
  const sent = { fr: 'Envoyée', en: 'Sent' };
  const requestTypes: Prisma.RequestTypeCreateManyInput[] = [
    {
      code: 'work_certificate',
      category: 'hr',
      labelFr: 'Attestation de travail',
      labelEn: 'Employment certificate',
      descriptionFr: 'PDF prêt en quelques secondes.',
      descriptionEn: 'PDF ready in seconds.',
      instantDocument: true,
      popular: true,
      stepsFr: [sent.fr, 'Prête'],
      stepsEn: [sent.en, 'Ready'],
    },
    {
      code: 'hr_call',
      category: 'hr',
      labelFr: 'Rendez-vous avec mon contact RH',
      labelEn: 'Call with my HR contact',
      descriptionFr: 'Proposez une date, votre contact RH confirme.',
      descriptionEn: 'Suggest a date, your HR contact confirms.',
      askDate: true,
      stepsFr: [sent.fr, 'Confirmé'],
      stepsEn: [sent.en, 'Confirmed'],
    },
    {
      code: 'access_badge',
      category: 'admin',
      labelFr: 'Badge d’accès aux bureaux',
      labelEn: 'Office access badge',
      popular: true,
      stepsFr: [sent.fr, 'En préparation', 'À récupérer à l’accueil'],
      stepsEn: [sent.en, 'Being prepared', 'Ready at reception'],
    },
    {
      code: 'personal_details',
      category: 'admin',
      labelFr: 'Changement d’adresse ou de RIB',
      labelEn: 'Change of address or bank details',
      descriptionFr: 'Les RH vous recontactent pour le justificatif.',
      descriptionEn: 'HR will contact you for the proof.',
      stepsFr: [sent.fr, 'Prise en charge par les RH', 'Mis à jour'],
      stepsEn: [sent.en, 'Being handled by HR', 'Updated'],
    },
    {
      code: 'it_equipment',
      category: 'it',
      labelFr: 'Matériel informatique (PC, écran…)',
      labelEn: 'IT equipment (laptop, screen…)',
      descriptionFr: 'Suivi étape par étape jusqu’à la remise.',
      descriptionEn: 'Tracked step by step until handed over.',
      popular: true,
      handlerRole: 'super_admin',
      stepsFr: [sent.fr, 'Validée', 'Commandée', 'Remise'],
      stepsEn: [sent.en, 'Approved', 'Ordered', 'Handed over'],
    },
    {
      code: 'it_access',
      category: 'it',
      labelFr: 'Accès et mots de passe',
      labelEn: 'Access and passwords',
      handlerRole: 'super_admin',
      stepsFr: [sent.fr, 'Prise en charge', 'Résolue'],
      stepsEn: [sent.en, 'Being handled', 'Solved'],
    },
  ];
  await prisma.requestType.createMany({
    data: requestTypes.map((t, position) => ({ ...t, position })),
  });
  const typeByCode = Object.fromEntries(
    (await prisma.requestType.findMany()).map((t) => [t.code, t]),
  );
  const adminUser = await prisma.user.findUniqueOrThrow({
    where: { email: 'super.admin@wirky.test' },
  });
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const refPrefix = `D-${today.slice(2, 4)}${today.slice(5, 7)}`;
  // Salma Benali: new equipment in progress (screen 7, tracked step by step) and a badge already done.
  await prisma.request.create({
    data: {
      reference: `${refPrefix}-0042`,
      personId: salma.id,
      typeId: typeByCode.it_equipment!.id,
      step: 2,
      details: 'Second écran pour le télétravail.',
      assigneeId: adminUser.id,
      createdAt: ago(4),
      events: {
        create: [
          { kind: 'created', step: 0, actorId: salma.userId, createdAt: ago(4) },
          { kind: 'step', step: 1, actorId: adminUser.id, createdAt: ago(3) },
          {
            kind: 'step',
            step: 2,
            actorId: adminUser.id,
            note: 'Livraison prévue la semaine prochaine.',
            createdAt: ago(1),
          },
        ],
      },
    },
  });
  await prisma.request.create({
    data: {
      reference: `${refPrefix}-0017`,
      personId: salma.id,
      typeId: typeByCode.access_badge!.id,
      status: 'done',
      step: 2,
      closedAt: ago(12),
      createdAt: ago(20),
      events: {
        create: [
          { kind: 'created', step: 0, actorId: salma.userId, createdAt: ago(20) },
          { kind: 'done', step: 2, actorId: hrUser.id, createdAt: ago(12) },
        ],
      },
    },
  });

  // ── Step 3 (V1 intranet): events (screen 9). Demo data only: names, places and dates are fictional.
  const casa = (days: number, time: string) =>
    zonedTimeToInstant(addDays(today, days), time, 'Africa/Casablanca');
  const lisbon = (days: number, time: string) =>
    zonedTimeToInstant(addDays(today, days), time, 'Europe/Lisbon');
  const [omar, ines, mehdi, rita] = consultants.slice(1) as [
    typeof salma,
    typeof salma,
    typeof salma,
    typeof salma,
  ];
  const event = (
    data: Omit<Prisma.EventUncheckedCreateInput, 'createdById'>,
    going: { id: string }[] = [],
    waitlist: { id: string }[] = [],
  ) =>
    prisma.event.create({
      data: {
        ...data,
        createdById: hrUser.id,
        registrations: {
          create: [
            ...going.map((p, i) => ({
              personId: p.id,
              status: 'going' as const,
              createdAt: hoursAgo(48 - i),
            })),
            ...waitlist.map((p, i) => ({
              personId: p.id,
              status: 'waitlist' as const,
              createdAt: hoursAgo(20 - i),
            })),
          ],
        },
      },
    });
  await event(
    {
      category: 'celebration',
      titleFr: 'Gâteau de bienvenue pour Salma',
      titleEn: 'Welcome cake for Salma',
      descriptionFr: 'Venez souhaiter la bienvenue à Salma El Amrani autour d’un gâteau.',
      descriptionEn: 'Come and welcome Salma El Amrani over some cake.',
      entity: 'WIRKY_MA',
      startsAt: casa(10, '16:00'),
      endsAt: casa(10, '16:30'),
      locationLabel: 'Cafétéria, siège Casablanca',
    },
    [omar, ines],
  );
  await event(
    {
      category: 'afterwork',
      titleFr: 'Afterwork de décembre',
      titleEn: 'December afterwork',
      descriptionFr:
        'Un verre et des jeux pour finir la semaine ensemble. Boissons sans alcool prévues.',
      descriptionEn: 'Drinks and games to end the week together. Alcohol-free drinks provided.',
      entity: 'WIRKY_MA',
      startsAt: casa(4, '18:30'),
      endsAt: casa(4, '21:00'),
      locationLabel: 'Rooftop, Casablanca',
      address: 'Adresse de démonstration',
      capacity: 30,
      registrationClosesAt: casa(3, '12:00'),
    },
    [salma, mehdi, newHire],
  );
  await event(
    {
      category: 'learning',
      titleFr: 'Quiz tech : IA et cloud',
      titleEn: 'Tech quiz: AI and cloud',
      descriptionFr: 'Équipes de quatre, en salle ou en ligne. Lots pour l’équipe gagnante.',
      descriptionEn: 'Teams of four, in the room or online. Prizes for the winning team.',
      entity: null,
      startsAt: casa(7, '12:30'),
      endsAt: casa(7, '13:30'),
      locationLabel: 'Salle Atlas et en ligne',
      capacity: 4,
    },
    [omar, ines, mehdi, rita],
    [newHire],
  );
  const ftour = await event(
    {
      category: 'meal',
      titleFr: 'Ftour du Ramadan',
      titleEn: 'Ramadan ftour',
      descriptionFr:
        'Rompons le jeûne ensemble. Ouvert à tous les collaborateurs, jeûneurs ou non.',
      descriptionEn: 'Let’s break the fast together. Open to every collaborator, fasting or not.',
      entity: 'WIRKY_MA',
      startsAt: casa(21, '18:15'),
      endsAt: casa(21, '20:30'),
      locationLabel: 'Restaurant à Casablanca (lieu de démonstration)',
      capacity: 60,
      registrationClosesAt: casa(18, '18:00'),
    },
    [ines],
  );
  await prisma.post.create({
    data: {
      kind: 'announcement',
      authorId: hrUser.id,
      title: ftour.titleFr,
      body: ftour.descriptionFr!,
      eventId: ftour.id,
      // Older than the welcome post, which stays at the top of the feed (step 1 screens).
      publishedAt: hoursAgo(30),
    },
  });
  await event(
    {
      category: 'sport',
      titleFr: 'Tournoi de baby-foot',
      titleEn: 'Table football tournament',
      entity: 'WIRKY_MA',
      startsAt: casa(-12, '17:30'),
      endsAt: casa(-12, '19:30'),
      locationLabel: 'Espace détente, siège Casablanca',
      capacity: 16,
    },
    [salma, omar, mehdi],
  );
  await event(
    {
      category: 'meal',
      titleFr: 'Dîner de Noël à Lisbonne',
      titleEn: 'Christmas dinner in Lisbon',
      entity: 'WIRKY_PT',
      startsAt: lisbon(9, '19:30'),
      locationLabel: 'Lisbonne (lieu de démonstration)',
      capacity: 20,
    },
    [rita],
  );

  // ── Step 3: the end-of-year tombola (screen 10). Draw live on 19 December, as the feed post says.
  // Prizes are demo data. The seed commitment is real: the draw can be checked once it is revealed.
  const drawYear = Number(today.slice(0, 4)) + (today.slice(5) > '12-18' ? 1 : 0);
  const tombolaSeed = randomBytes(32);
  const tombola = await prisma.tombola.create({
    data: {
      titleFr: 'Tombola de fin d’année',
      titleEn: 'End-of-year tombola',
      descriptionFr:
        'Gratuite pour tous les collaborateurs. Tirage au sort en direct le 19 décembre.',
      descriptionEn: 'Free for every collaborator. Live draw on 19 December.',
      entity: null,
      entriesCloseAt: zonedTimeToInstant(`${drawYear}-12-18`, '23:59', 'Africa/Casablanca'),
      drawAt: zonedTimeToInstant(`${drawYear}-12-19`, '17:00', 'Africa/Casablanca'),
      openedAt: hoursAgo(26),
      seedCommitment: createHash('sha256').update(tombolaSeed).digest('hex'),
      seedCipher: encrypt(tombolaSeed.toString('hex')),
      createdById: hrUser.id,
      prizes: {
        create: [
          {
            position: 1,
            labelFr: 'Une tablette (lot de démonstration)',
            labelEn: 'A tablet (demo prize)',
          },
          { position: 2, labelFr: 'Un week-end pour deux', labelEn: 'A weekend for two' },
          { position: 3, labelFr: 'Des écouteurs sans fil', labelEn: 'Wireless earbuds' },
          { position: 4, labelFr: 'Un bon d’achat librairie', labelEn: 'A bookshop voucher' },
          { position: 5, labelFr: 'Un panier gourmand', labelEn: 'A gourmet hamper' },
        ],
      },
    },
  });
  for (const [i, p] of [omar, ines, salma, mehdi, newHire, rita].entries())
    await prisma.tombolaEntry.create({
      data: {
        tombolaId: tombola.id,
        personId: p.id,
        ticketNumber: i + 1,
        createdAt: hoursAgo(25 - i),
      },
    });
  await prisma.post.updateMany({
    where: { title: 'La tombola de fin d’année est ouverte' },
    data: { tombolaId: tombola.id },
  });

  // ── Step 3: community (screen 11): clubs, a club post and kudos. Demo data only.
  const club = (
    position: number,
    data: Omit<Prisma.ClubUncheckedCreateInput, 'createdById' | 'position'>,
    members: { id: string }[],
  ) =>
    prisma.club.create({
      data: {
        ...data,
        position,
        createdById: hrUser.id,
        members: { create: members.map((m) => ({ personId: m.id })) },
      },
    });
  const football = await club(
    1,
    {
      icon: 'football',
      nameFr: 'Club football',
      nameEn: 'Football club',
      descriptionFr: 'Match à cinq tous les jeudis soir. Tous niveaux bienvenus.',
      descriptionEn: 'Five-a-side every Thursday evening. All levels welcome.',
      entity: 'WIRKY_MA',
    },
    [omar, mehdi, salma],
  );
  await club(
    2,
    {
      icon: 'gaming',
      nameFr: 'Club gaming',
      nameEn: 'Gaming club',
      descriptionFr: 'Tournois en ligne le vendredi midi, entre Casablanca et Lisbonne.',
      descriptionEn: 'Online tournaments on Friday lunchtime, between Casablanca and Lisbon.',
      entity: null,
    },
    [ines, rita],
  );
  await club(
    3,
    {
      icon: 'running',
      nameFr: 'Club running',
      nameEn: 'Running club',
      descriptionFr: 'Sortie le samedi matin, 5 ou 10 km au choix.',
      descriptionEn: 'Saturday morning run, 5 or 10 km.',
      entity: 'WIRKY_MA',
    },
    [ines],
  );
  const pitch = await storeFile(hrUser.id, 'club-football.png', '', samplePitchPng());
  await prisma.post.create({
    data: {
      kind: 'club',
      authorId: hrUser.id,
      clubId: football.id,
      title: 'Victoire 5–3 pour l’équipe WIRKY !',
      body: 'Belle soirée au tournoi inter-entreprises. Prochain match jeudi, venez nombreux.',
      photoFileId: pitch.id,
      publishedAt: hoursAgo(40),
    },
  });
  await prisma.post.create({
    data: {
      kind: 'kudos',
      authorId: omar.userId,
      subjectPersonId: ines.id,
      kudosKind: 'helping_hand',
      body: 'Merci Inès pour ton aide sur la mise en production de vendredi !',
      publishedAt: hoursAgo(34),
    },
  });
  await prisma.post.create({
    data: {
      kind: 'kudos',
      authorId: salma.userId,
      subjectPersonId: mehdi.id,
      kudosKind: 'teamwork',
      body: 'Bravo pour la démo client, un vrai travail d’équipe.',
      publishedAt: hoursAgo(50),
    },
  });

  // ── Analytics events so the KPI page has data
  const userIds = (await prisma.person.findMany({ select: { userId: true } })).map((p) => p.userId);
  await prisma.analyticsEvent.createMany({
    data: [
      ...userIds.slice(0, 4).map((userId) => ({
        userId,
        name: 'login',
        properties: { staff: false },
        at: new Date(Date.now() - 2 * 86_400_000),
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        userId: null,
        name: 'timesheet_approved',
        properties: {
          approvalHours: 6 + i * 2,
          daysFromPeriodEndToApproval: 1 + (i % 3),
          viaEmailLink: true,
        },
        at: new Date(Date.now() - (i + 1) * 3 * 86_400_000),
      })),
      {
        userId: null,
        name: 'timesheet_approved_on_behalf',
        properties: { approvalHours: 80, daysFromPeriodEndToApproval: 4, viaEmailLink: false },
        at: new Date(Date.now() - 20 * 86_400_000),
      },
      ...Array.from({ length: 10 }, (_, i) => ({
        userId: salma.userId,
        name: 'timesheet_submitted',
        properties: { submittedDaysAfterPeriodEnd: i % 4 === 0 ? 1 : -1 },
        at: new Date(Date.now() - (i + 1) * 5 * 86_400_000),
      })),
    ],
  });

  console.log(
    `Done. Password for every seed account: ${SEED_PASSWORD}. Staff TOTP secret: ${SEED_TOTP_SECRET}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
