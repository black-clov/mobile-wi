/**
 * Response shapes of back-office endpoints that are not yet typed in the OpenAPI document
 * (they mirror apps/api/src/modules/admin/*.service.ts). Typed endpoints use the generated client.
 */
import type { components, paths } from '@wirky/api-client';
import type {
  AssignmentStatus,
  Entity,
  FileFormat,
  Locale,
  PersonStatus,
  RoleCode,
  TimesheetFrequency,
  Uploader,
  WorkMode,
} from '@wirky/shared';

export type { components };

export interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

type Json<P extends keyof paths, M extends 'get' | 'post'> = paths[P][M] extends {
  responses: { 200: { content: { 'application/json': infer R } } };
}
  ? R
  : paths[P][M] extends { responses: { 201: { content: { 'application/json': infer R } } } }
    ? R
    : never;

export type Notification = Json<'/api/v1/me/notifications', 'get'>['data'][number];
export type TimesheetRow = Json<'/api/v1/admin/timesheets', 'get'>['data'][number];
export type StaffTimesheet = Json<'/api/v1/admin/timesheets/{id}', 'get'>;
export type DocumentView = Json<'/api/v1/admin/documents', 'get'>['data'][number];
export type Checklist = NonNullable<
  Json<'/api/v1/admin/people/{id}/onboarding', 'get'>['checklist']
>;
export type Me = Json<'/api/v1/me', 'get'>;

export interface PersonRow {
  id: string;
  name: string;
  email: string;
  employeeNumber: string | null;
  status: PersonStatus;
  entity: Entity;
  managerName: string | null;
  currentAssignment: string | null;
  invitationAccepted: boolean;
  lastLoginAt: string | null;
}

export interface PersonDetail {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  employeeNumber: string | null;
  status: PersonStatus;
  entity: Entity;
  locale: Locale;
  managerId: string | null;
  managerName: string | null;
  invitationAccepted: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  deletionRequestedAt: string | null;
  assignments: {
    id: string;
    roleTitle: string;
    clientId: string;
    clientName: string;
    startDate: string;
    endDate: string | null;
    status: AssignmentStatus;
    workMode: WorkMode;
    timesheetFrequency: TimesheetFrequency;
    dailyRateMinor: number | null;
    currency: string;
    approvers: { id: string; name: string; email: string }[];
  }[];
}

export interface ClientRow {
  id: string;
  name: string;
  legalName: string | null;
  country: string;
  billingEmail: string | null;
  activeAssignments: number;
  approvers: number;
}

export interface ClientContact {
  id: string;
  clientId: string;
  name: string;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  isApprover: boolean;
}

export interface ClientDetail {
  id: string;
  name: string;
  legalName: string | null;
  country: string;
  billingEmail: string | null;
  notes: string | null;
  contacts: ClientContact[];
  assignments: {
    id: string;
    personId: string;
    personName: string;
    roleTitle: string;
    status: AssignmentStatus;
    startDate: string;
    endDate: string | null;
  }[];
}

export interface AssignmentView {
  id: string;
  personId: string;
  personName: string;
  managerName: string | null;
  clientId: string;
  clientName: string;
  roleTitle: string;
  startDate: string;
  endDate: string | null;
  workMode: WorkMode;
  location: string | null;
  timesheetFrequency: TimesheetFrequency;
  dailyRateMinor: number | null;
  currency: string;
  status: AssignmentStatus;
  approvers: { contactId: string; name: string; email: string }[];
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  roles: RoleCode[];
  scopeAll: RoleCode[];
  isActive: boolean;
  totpEnabled: boolean;
  lastLoginAt: string | null;
}

export interface Holiday {
  id: string;
  country: 'MA' | 'PT';
  date: string;
  labelFr: string;
  labelEn: string;
}

export interface DocumentType {
  id: string;
  code: string;
  labelFr: string;
  labelEn: string;
  required: boolean;
  uploader: Uploader;
  formats: FileFormat[];
  hasExpiry: boolean;
  isContract: boolean;
}

export interface OnboardingTemplate {
  id: string;
  name: string;
  entity: Entity | null;
  items: {
    id: string;
    documentTypeId: string | null;
    taskLabel: string | null;
    dueOffsetDays: number;
    position: number;
    documentType: DocumentType | null;
  }[];
}

export interface ImportReport {
  kind: 'people' | 'clients' | 'assignments';
  dryRun: boolean;
  totalRows: number;
  created: number;
  errors: { row: number; field: string; message: string }[];
}

export interface AuditRow {
  id: string;
  actorType: 'user' | 'client' | 'system';
  actorId: string | null;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  at: string;
}

export interface Kpis {
  windowDays: number;
  adoption: {
    consultantsOnAssignment: number;
    weeklyActive: number;
    rate: number | null;
    target: number;
  };
  invoicing: {
    avgDaysPeriodEndToApproval: number | null;
    medianApprovalHours: number | null;
    approvedViaEmailLinkRate: number | null;
    submittedOnTimeRate: number | null;
    approvedCount: number;
  };
  onboarding: {
    completedCount: number;
    avgDaysToComplete: number | null;
    documentsUploaded: number;
    documentsRejected: number;
  };
  logins: number;
}

export interface Dashboard {
  timesheetsOverdue: number;
  timesheetsAwaitingClient: number;
  timesheetsEscalated: number;
  documentsToReview: number;
  assignmentsEnding: {
    id: string;
    personId: string;
    personName: string;
    clientName: string;
    roleTitle: string;
    startDate: string;
    endDate: string | null;
  }[];
  kpis: Kpis;
}

export interface EmailTemplatePreview {
  name: string;
  fr: { subject: string; html: string };
  en: { subject: string; html: string };
}
