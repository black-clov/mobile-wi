/**
 * Zod schemas shared by the API (validation + OpenAPI) and the clients (forms).
 * Requirement IDs are noted next to the rules they enforce.
 */
import { z } from 'zod';
import {
  DAY_VALUES,
  ENTITIES,
  FILE_FORMATS,
  LOCALES,
  MAX_UPLOAD_BYTES,
  MUTABLE_NOTIFICATION_TYPES,
  OFF_REASONS,
  PERSON_STATUSES,
  ROLE_CODES,
  TIMESHEET_FREQUENCIES,
  UPLOADERS,
  WORK_LOCATIONS,
  WORK_MODES,
  ASSIGNMENT_STATUSES,
  REACTION_KINDS,
  EVENT_CATEGORIES,
  STAFF_POST_KINDS,
  CLUB_ICONS,
} from '../enums';
import { isISODate } from '../domain/dates';

export const isoDate = z
  .string()
  .refine((v) => isISODate(v), { message: 'Expected a date as YYYY-MM-DD' })
  .meta({ format: 'date', example: '2026-12-08' });

export const uuid = z.uuid();
const email = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.email().max(254),
);

/** AU-02: minimum 10 characters. */
export const passwordSchema = z.string().min(10, 'At least 10 characters').max(200);

// ───────────────────────── Auth (AU) ─────────────────────────

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export type LoginInput = z.infer<typeof loginSchema>;

export const twoFactorVerifySchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().regex(/^\d{6}$/, 'Six digits'),
});

export const refreshSchema = z.object({ refreshToken: z.string().optional() });

export const invitationAcceptSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
});
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
});
export const loginCodeRequestSchema = z.object({ email });
export const loginCodeVerifySchema = z.object({ email, code: z.string().regex(/^\d{6}$/) });

// ───────────────────────── Me ─────────────────────────

export const notificationPrefsSchema = z.object({
  mutedTypes: z.array(z.enum(MUTABLE_NOTIFICATION_TYPES as [string, ...string[]])).default([]),
});

export const updateMeSchema = z.object({
  locale: z.enum(LOCALES).optional(),
  phone: z.string().max(40).nullable().optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
  /** Staff only: the short message shown to the people they follow (welcome screen). */
  welcomeNote: z.string().trim().max(300).nullable().optional(),
  /** Staff only: who answers the people they follow while they are away, and until when. */
  backupUserId: uuid.nullable().optional(),
  awayUntil: isoDate.nullable().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

export const privacyAcceptSchema = z.object({ version: z.string().min(1) });

// ───────────────────────── Timesheets (TS) ─────────────────────────

/** TS-02: per working day value, off reason, location, note. */
export const timesheetDayInputSchema = z
  .object({
    date: isoDate,
    value: z.enum(DAY_VALUES).nullable(),
    offReason: z.enum(OFF_REASONS).nullable().optional(),
    location: z.enum(WORK_LOCATIONS).nullable().optional(),
    note: z.string().max(500).nullable().optional(),
  })
  .refine((d) => d.value === 'off' || !d.offReason, {
    message: 'offReason is only allowed when value is "off"',
    path: ['offReason'],
  });

export const updateTimesheetSchema = z.object({
  days: z.array(timesheetDayInputSchema).min(1).max(31),
});
export type UpdateTimesheetInput = z.infer<typeof updateTimesheetSchema>;

export const approvalRejectSchema = z.object({ comment: z.string().trim().min(3).max(2000) });
export const approvalApproveSchema = z.object({ name: z.string().trim().max(200).optional() });
export const approveOnBehalfSchema = z.object({ reason: z.string().trim().min(3).max(2000) });

// ───────────────────────── Files and documents (DO) ─────────────────────────

export const uploadUrlSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});

export const registerDocumentSchema = z.object({
  documentTypeId: uuid,
  fileId: uuid,
  expiresAt: isoDate.nullable().optional(),
});

export const acceptContractSchema = z.object({
  typedName: z.string().trim().min(3).max(200),
  consent: z.literal(true),
});

export const reviewDocumentSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('accept'), expiresAt: isoDate.nullable().optional() }),
  z.object({ decision: z.literal('reject'), reason: z.string().trim().min(3).max(1000) }),
]);

export const documentTypeSchema = z.object({
  code: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .max(60),
  labelFr: z.string().min(1).max(120),
  labelEn: z.string().min(1).max(120),
  required: z.boolean(),
  uploader: z.enum(UPLOADERS),
  formats: z.array(z.enum(FILE_FORMATS)).min(1),
  hasExpiry: z.boolean(),
  isContract: z.boolean().default(false),
});

export const onboardingTemplateSchema = z.object({
  name: z.string().min(1).max(120),
  entity: z.enum(ENTITIES).nullable(),
  items: z
    .array(
      z.object({
        documentTypeId: uuid.nullable(),
        taskLabel: z.string().max(200).nullable(),
        dueOffsetDays: z.number().int().min(-90).max(90),
      }),
    )
    .min(1),
});

export const staffDocumentUploadSchema = z.object({ documentTypeId: uuid, fileId: uuid });

// ───────────────────────── Back-office (BO, AS) ─────────────────────────

export const createPersonSchema = z.object({
  email,
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().max(40).nullable().optional(),
  employeeNumber: z.string().max(40).nullable().optional(),
  status: z.enum(PERSON_STATUSES).default('onboarding'),
  entity: z.enum(ENTITIES).default('WIRKY_MA'),
  managerId: uuid.nullable().optional(),
  locale: z.enum(LOCALES).default('fr'),
  firstDayDate: isoDate.nullable().optional(),
  onboardingTemplateId: uuid.nullable().optional(),
  sendInvitation: z.boolean().default(true),
});
export const updatePersonSchema = createPersonSchema
  .omit({ email: true, sendInvitation: true, onboardingTemplateId: true })
  .partial();

export const clientSchema = z.object({
  name: z.string().trim().min(1).max(160),
  legalName: z.string().trim().max(200).nullable().optional(),
  country: z.string().length(2).toUpperCase(),
  billingEmail: z.email().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const clientContactSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email,
  phone: z.string().max(40).nullable().optional(),
  jobTitle: z.string().max(120).nullable().optional(),
  isApprover: z.boolean().default(false),
});

/** AS-02 */
export const assignmentSchema = z
  .object({
    personId: uuid,
    clientId: uuid,
    approverContactIds: z.array(uuid).min(1, 'At least one client approver'),
    roleTitle: z.string().trim().min(1).max(160),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    workMode: z.enum(WORK_MODES),
    location: z.string().trim().max(160).nullable().optional(),
    timesheetFrequency: z.enum(TIMESHEET_FREQUENCIES),
    dailyRateMinor: z.number().int().min(0),
    currency: z.enum(['MAD', 'EUR']),
    status: z.enum(ASSIGNMENT_STATUSES).default('active'),
  })
  .refine((a) => !a.endDate || a.endDate >= a.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

export const holidaySchema = z.object({
  country: z.enum(['MA', 'PT']),
  date: isoDate,
  labelFr: z.string().min(1).max(120),
  labelEn: z.string().min(1).max(120),
});

export const createStaffUserSchema = z.object({
  email,
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  roles: z.array(z.enum(ROLE_CODES)).min(1),
  locale: z.enum(LOCALES).default('fr'),
});
export const updateUserSchema = z.object({
  roles: z.array(z.enum(ROLE_CODES)).min(1).optional(),
  isActive: z.boolean().optional(),
  scopeAll: z.boolean().optional(),
});

export const paginationSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const periodMonthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM');

// ───────────────────────── Step 1: welcome, first day, feed ─────────────────────────

const hhmm = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Expected HH:MM');

/** HR prepares the new joiner's first day. */
export const firstDayPlanSchema = z.object({
  date: isoDate,
  locationLabel: z.string().trim().min(1).max(120),
  address: z.string().trim().max(300).nullable().optional(),
  arrivalTime: hhmm,
  meetingPoint: z.string().trim().max(200).nullable().optional(),
  bring: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  items: z
    .array(
      z.object({
        time: hhmm,
        title: z.string().trim().min(1).max(160),
        subtitle: z.string().trim().max(200).nullable().optional(),
        highlight: z.boolean().default(false),
      }),
    )
    .max(20)
    .default([]),
});
export type FirstDayPlanInput = z.infer<typeof firstDayPlanSchema>;

export const createPostSchema = z
  .object({
    /** Staff kinds only (club leaders post club news from the app). */
    kind: z.enum(STAFF_POST_KINDS),
    title: z.string().trim().max(160).nullable().optional(),
    body: z.string().trim().min(1).max(4000),
    subjectPersonId: uuid.nullable().optional(),
    photoFileId: uuid.nullable().optional(),
    /** Required for a club post (step 3). */
    clubId: uuid.nullable().optional(),
    /** Required for a new-joiner post: the person agreed to be announced (privacy). */
    consentConfirmed: z.boolean().default(false),
  })
  .refine((p) => p.kind !== 'new_joiner' || !!p.subjectPersonId, {
    message: 'A new-joiner post needs the person it welcomes',
    path: ['subjectPersonId'],
  })
  .refine((p) => p.kind !== 'club' || !!p.clubId, {
    message: 'A club post needs its club',
    path: ['clubId'],
  })
  .refine((p) => p.kind !== 'new_joiner' || p.consentConfirmed, {
    message: 'Confirm that the person agreed to be announced',
    path: ['consentConfirmed'],
  });
export type CreatePostInput = z.infer<typeof createPostSchema>;

export const commentSchema = z.object({ body: z.string().trim().min(1).max(1000) });
export const reactionSchema = z.object({ kind: z.enum(REACTION_KINDS) });
/** HR messaging: one message in the private thread between a person and HR. */
export const sendMessageSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export const moderationSchema = z.object({ hidden: z.boolean() });

export const welcomeProfileSchema = z.object({
  jobTitle: z.string().trim().max(120).nullable().optional(),
  team: z.string().trim().max(120).nullable().optional(),
  hrContactId: uuid.nullable().optional(),
  /** Printed on attestations. */
  hireDate: isoDate.nullable().optional(),
});

// ───── Step 2 · requests ─────

export const createRequestSchema = z.object({
  typeId: uuid,
  details: z.string().trim().max(2000).optional(),
  date: isoDate.optional(),
  docLocale: z.enum(LOCALES).default('fr'),
});
export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const requestCommentSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export const requestAdvanceSchema = z.object({ note: z.string().trim().max(2000).optional() });
export const requestRejectSchema = z.object({ reason: z.string().trim().min(1).max(2000) });
export const requestAssignSchema = z.object({ assigneeId: uuid.nullable() });
export const requestDocumentSchema = z.object({ fileId: uuid });

export const requestTypeUpdateSchema = z.object({
  labelFr: z.string().trim().min(1).max(120).optional(),
  labelEn: z.string().trim().min(1).max(120).optional(),
  descriptionFr: z.string().trim().max(300).nullable().optional(),
  descriptionEn: z.string().trim().max(300).nullable().optional(),
  instantDocument: z.boolean().optional(),
  popular: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const attestationSettingsSchema = z.object({
  legalName: z.string().trim().min(1).max(160),
  address: z.string().trim().min(1).max(300),
  city: z.string().trim().min(1).max(80),
  registration: z.string().trim().max(200).nullable().optional(),
  signatoryName: z.string().trim().min(1).max(120),
  signatoryTitle: z.string().trim().min(1).max(120),
});

// ───── Step 3 · events (screen 9, ADR 0014) ─────

const instant = z.iso
  .datetime({ offset: true })
  .meta({ format: 'date-time', example: '2026-12-10T18:30:00+01:00' });
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const eventFields = z.object({
  category: z.enum(EVENT_CATEGORIES),
  titleFr: z.string().trim().min(1).max(120),
  /** Shown in English; the French title is used when empty. */
  titleEn: optionalText(120),
  descriptionFr: optionalText(2000),
  descriptionEn: optionalText(2000),
  /** null = every WIRKY entity. */
  entity: z.enum(ENTITIES).nullable().default(null),
  startsAt: instant,
  endsAt: instant.nullable().optional(),
  locationLabel: z.string().trim().min(1).max(120),
  address: optionalText(300),
  /** Places; null = unlimited. */
  capacity: z.int().min(1).max(5000).nullable().optional(),
  registrationClosesAt: instant.nullable().optional(),
  photoFileId: uuid.nullable().optional(),
});
type EventFields = z.infer<typeof eventFields>;
const eventRules = <T extends EventFields>(s: z.ZodType<T>) =>
  s
    .refine((e) => !e.endsAt || Date.parse(e.endsAt) >= Date.parse(e.startsAt), {
      message: 'The end must be after the start',
      path: ['endsAt'],
    })
    .refine(
      (e) =>
        !e.registrationClosesAt || Date.parse(e.registrationClosesAt) <= Date.parse(e.startsAt),
      {
        message: 'Registration must close before the event starts',
        path: ['registrationClosesAt'],
      },
    );

/** HR updates an event (the whole form is sent). */
export const eventInputSchema = eventRules(eventFields);
export type EventInput = z.infer<typeof eventInputSchema>;
/** HR creates an event; "announce" also publishes it in the feed. */
export const createEventSchema = eventRules(
  eventFields.extend({ announce: z.boolean().default(false) }),
);
export type CreateEventInput = z.infer<typeof createEventSchema>;
export const cancelEventSchema = z.object({ reason: z.string().trim().min(1).max(500) });
export const eventListQuerySchema = z.object({
  when: z.enum(['upcoming', 'past']).default('upcoming'),
});

// ───── Step 3 · tombola (screen 10, ADR 0014) ─────

const tombolaFields = z.object({
  titleFr: z.string().trim().min(1).max(120),
  titleEn: optionalText(120),
  descriptionFr: optionalText(2000),
  descriptionEn: optionalText(2000),
  /** null = every WIRKY entity. */
  entity: z.enum(ENTITIES).nullable().default(null),
  entriesCloseAt: instant,
  drawAt: instant,
  /** In draw order: the first prize is drawn first. */
  prizes: z
    .array(
      z.object({
        labelFr: z.string().trim().min(1).max(160),
        labelEn: optionalText(160),
      }),
    )
    .min(1)
    .max(50),
});
/** HR creates or edits a tombola (the whole form, prizes included). */
export const tombolaInputSchema = tombolaFields.refine(
  (t) => Date.parse(t.entriesCloseAt) <= Date.parse(t.drawAt),
  { message: 'Entries must close before the draw', path: ['entriesCloseAt'] },
);
export type TombolaInput = z.infer<typeof tombolaInputSchema>;
export const openTombolaSchema = z.object({
  /** Also publish an announcement in the feed. */
  announce: z.boolean().default(true),
});
/** The winner chooses whether they are named in the feed. */
export const tombolaConsentSchema = z.object({ announce: z.boolean() });

// ───── Step 3 · community: clubs, their matches and sessions (screen 11, ADR 0014) ─────

export const clubInputSchema = z.object({
  icon: z.enum(CLUB_ICONS),
  nameFr: z.string().trim().min(1).max(80),
  nameEn: optionalText(80),
  descriptionFr: optionalText(500),
  descriptionEn: optionalText(500),
  /** Where the club usually meets. */
  usualPlace: optionalText(120),
  /** null = every WIRKY entity. */
  entity: z.enum(ENTITIES).nullable().default(null),
  archived: z.boolean().default(false),
});
export type ClubInput = z.infer<typeof clubInputSchema>;

/** HR names or removes a club leader (a member who posts matches, sessions and news). */
export const clubLeaderSchema = z.object({ leader: z.boolean() });

/** A match or a session proposed to the club ("who's playing?"): place, map link, places. */
export const meetupInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  startsAt: instant,
  place: z.string().trim().min(1).max(120),
  mapUrl: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullable()
    .optional(),
  capacity: z.int().min(1).max(200).nullable().optional(),
  /** A match: players per team (5 = five-a-side). The places are then 2 × this number; capacity is ignored. */
  playersPerTeam: z.int().min(1).max(11).nullable().optional(),
  notes: optionalText(500),
});
export type MeetupInput = z.infer<typeof meetupInputSchema>;
export const meetupAnswerSchema = z.object({ answer: z.enum(['yes', 'no']) });
export const meetupCancelSchema = z.object({ reason: z.string().trim().min(1).max(300) });

/** A club leader posts club news from the app (shown in the feed, moderated by HR). */
export const clubPostSchema = z.object({
  title: z.string().trim().max(160).nullable().optional(),
  body: z.string().trim().min(1).max(2000),
});

/** Profile photo (optional): a confirmed JPEG or PNG upload (`POST /files/upload-url` first). */
export const profilePhotoSchema = z.object({ fileId: uuid });
export type ProfilePhotoInput = z.infer<typeof profilePhotoSchema>;
