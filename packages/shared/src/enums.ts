/** Enumerations shared by API, back-office and mobile. Values match the Prisma schema. */

/** Everyone using the app is a collaborator (new hires included); the others are WIRKY staff roles (ADR 0011). */
export const ROLE_CODES = [
  'collaborator',
  'recruiter',
  'hr',
  'delivery_manager',
  'finance',
  'super_admin',
] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const STAFF_ROLES: readonly RoleCode[] = [
  'recruiter',
  'hr',
  'delivery_manager',
  'finance',
  'super_admin',
];
export const PEOPLE_ROLES: readonly RoleCode[] = ['collaborator'];

/** onboarding = new hire (welcome screen, documents to complete) · active · alumni (left WIRKY). */
export const PERSON_STATUSES = ['onboarding', 'active', 'alumni'] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

export const ENTITIES = ['WIRKY_MA', 'WIRKY_PT'] as const;
export type Entity = (typeof ENTITIES)[number];

export const WORK_MODES = ['on_site', 'remote', 'hybrid'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const TIMESHEET_FREQUENCIES = ['weekly', 'monthly'] as const;
export type TimesheetFrequency = (typeof TIMESHEET_FREQUENCIES)[number];

export const ASSIGNMENT_STATUSES = ['planned', 'active', 'ended'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const TIMESHEET_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];
/** "overdue" is a derived list filter (TS-10), not a stored status. */
export const TIMESHEET_FILTER_STATUSES = [...TIMESHEET_STATUSES, 'overdue'] as const;
export type TimesheetFilterStatus = (typeof TIMESHEET_FILTER_STATUSES)[number];

export const DAY_VALUES = ['full', 'half', 'off'] as const;
export type DayValue = (typeof DAY_VALUES)[number];

export const OFF_REASONS = ['leave', 'sick', 'public_holiday', 'other'] as const;
export type OffReason = (typeof OFF_REASONS)[number];

export const WORK_LOCATIONS = ['on_site', 'remote'] as const;
export type WorkLocation = (typeof WORK_LOCATIONS)[number];

export const DOCUMENT_STATUSES = ['pending', 'in_review', 'accepted', 'rejected'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const UPLOADERS = ['person', 'staff'] as const;
export type Uploader = (typeof UPLOADERS)[number];

export const FILE_FORMATS = ['jpg', 'png', 'pdf'] as const;
export type FileFormat = (typeof FILE_FORMATS)[number];
export const MIME_BY_FORMAT: Record<FileFormat, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
};
/** DO-03: max upload size. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** DO-03: images are compressed client-side to at most this size. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const CHECKLIST_ITEM_STATUSES = [
  'todo',
  'in_review',
  'accepted',
  'rejected',
  'staff_pending',
  'done',
] as const;
export type ChecklistItemStatus = (typeof CHECKLIST_ITEM_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'invitation',
  'password_reset',
  'login_code',
  'security',
  'timesheet_reminder',
  'approval_request',
  'approval_result',
  'timesheet_rejected',
  'timesheet_escalated',
  'document_rejected',
  'document_accepted',
  'document_expiring',
  'document_to_review',
  'onboarding_complete',
  'contract_to_sign',
  'deletion_request',
  'welcome_post',
  'post_comment',
  'hr_message',
  'request_new',
  'request_update',
  'event_update',
  'tombola_win',
  'club_meetup',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** NO-03: essential notifications cannot be muted. */
export const ESSENTIAL_NOTIFICATION_TYPES: readonly NotificationType[] = [
  'invitation',
  'password_reset',
  'login_code',
  'security',
  'approval_request',
  'approval_result',
  'timesheet_rejected',
  'timesheet_escalated',
  'document_rejected',
  'contract_to_sign',
  'deletion_request',
];
export const MUTABLE_NOTIFICATION_TYPES = NOTIFICATION_TYPES.filter(
  (t) => !ESSENTIAL_NOTIFICATION_TYPES.includes(t),
);

/** Current version of the privacy notice and terms (privacy requirements, section 10). */
export const PRIVACY_NOTICE_VERSION = '2026-11-v1';

export const COUNTRY_BY_ENTITY: Record<Entity, 'MA' | 'PT'> = { WIRKY_MA: 'MA', WIRKY_PT: 'PT' };
export const TIMEZONE_BY_ENTITY: Record<Entity, string> = {
  WIRKY_MA: 'Africa/Casablanca',
  WIRKY_PT: 'Europe/Lisbon',
};

/** Step 1 – feed (V1 intranet). */
/**
 * Step 2 · request catalogue areas and request lifecycle. Salary topics (pay dates, advances, payslips)
 * stay with Finance outside the app (ADR 0012).
 */
export const REQUEST_CATEGORIES = ['hr', 'admin', 'it'] as const;
export type RequestCategory = (typeof REQUEST_CATEGORIES)[number];
export const REQUEST_STATUSES = ['open', 'done', 'rejected', 'cancelled'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
/** Staff roles a request type can be routed to. */
export const REQUEST_HANDLER_ROLES = ['hr', 'super_admin'] as const;

export const POST_KINDS = ['new_joiner', 'announcement', 'general', 'club'] as const;
export type PostKind = (typeof POST_KINDS)[number];
/** Kinds published by HR and super admins; club leaders post club news from the app (ADR 0014). */
export const STAFF_POST_KINDS = ['new_joiner', 'announcement', 'general', 'club'] as const;
export type StaffPostKind = (typeof STAFF_POST_KINDS)[number];

export const REACTION_KINDS = ['congrats', 'welcome', 'clap', 'love'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];
/** How each reaction is shown, like on social media (the word stays as the accessible label). */
export const REACTION_EMOJI: Record<ReactionKind, string> = {
  congrats: '🎉',
  welcome: '👋',
  clap: '👏',
  love: '❤️',
};

/** Roles that can see the company feed: every collaborator (new hires included) and staff. */
export const FEED_ROLES: readonly RoleCode[] = [
  'collaborator',
  'recruiter',
  'hr',
  'delivery_manager',
  'finance',
  'super_admin',
];
/** Roles that publish and moderate the feed in step 1. */
export const FEED_MODERATOR_ROLES: readonly RoleCode[] = ['hr', 'super_admin'];

/** Step 3 · events (screen 9, ADR 0014). */
export const EVENT_CATEGORIES = [
  'celebration',
  'afterwork',
  'learning',
  'meal',
  'sport',
  'other',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export const EVENT_REGISTRATION_STATUSES = ['going', 'waitlist'] as const;
export type EventRegistrationStatus = (typeof EVENT_REGISTRATION_STATUSES)[number];
/** Roles that create, change and cancel events. */
export const EVENT_MANAGER_ROLES: readonly RoleCode[] = ['hr', 'super_admin'];
/** Roles that create, open and draw the tombola (ADR 0014). */
export const TOMBOLA_MANAGER_ROLES: readonly RoleCode[] = ['hr', 'super_admin'];
/** Current collaborators: new hires and active people (not alumni). */
export const CURRENT_PERSON_STATUSES: readonly PersonStatus[] = ['onboarding', 'active'];
/** People who can take part in the tombola. */
export const TOMBOLA_ELIGIBLE_STATUSES = CURRENT_PERSON_STATUSES;

/** Step 3 · clubs (screen 11). */
export const CLUB_ICONS = ['football', 'gaming', 'running', 'music', 'reading', 'other'] as const;
export type ClubIcon = (typeof CLUB_ICONS)[number];
export const CLUB_MANAGER_ROLES: readonly RoleCode[] = ['hr', 'super_admin'];
export const CLUB_ROLES = ['member', 'leader'] as const;
export type ClubRole = (typeof CLUB_ROLES)[number];
export const MEETUP_ANSWERS = ['yes', 'no'] as const;
export type MeetupAnswer = (typeof MEETUP_ANSWERS)[number];

/**
 * Entities offered in the apps today: WIRKY works in Morocco only (decided by the project owner). The
 * data model keeps every entity, so Portugal can come back without a migration.
 */
export const ACTIVE_ENTITIES: readonly Entity[] = ['WIRKY_MA'];
