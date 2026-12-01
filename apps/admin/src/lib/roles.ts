import type { RoleCode } from '@wirky/shared';

/**
 * UI permissions, mirroring the @Roles() guards of the API controllers.
 * The API is the real enforcement; this only hides what a user cannot do.
 */
export const PERMS = {
  'dashboard.view': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  'people.view': ['hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin'],
  'people.edit': ['hr', 'super_admin'],
  'people.anonymise': ['hr', 'super_admin'],
  'people.documents': ['hr', 'super_admin', 'delivery_manager', 'recruiter'],
  'onboarding.manage': ['hr'],
  'clients.view': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  'clients.edit': ['hr', 'delivery_manager', 'super_admin'],
  'assignments.view': ['hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin'],
  'assignments.edit': ['delivery_manager'],
  'timesheets.view': ['hr', 'delivery_manager', 'finance', 'super_admin'],
  'timesheets.approveOnBehalf': ['delivery_manager'],
  'timesheets.resend': ['hr', 'delivery_manager', 'super_admin'],
  'timesheets.export': ['finance', 'super_admin', 'hr'],
  'documents.queue': ['hr', 'super_admin'],
  'documents.review': ['hr'],
  'documents.staffUpload': ['hr'],
  'imports.run': ['hr', 'super_admin'],
  'users.manage': ['super_admin'],
  'holidays.view': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  'holidays.edit': ['hr', 'super_admin'],
  'documentTypes.view': ['hr', 'super_admin', 'delivery_manager', 'recruiter'],
  'documentTypes.edit': ['hr', 'super_admin'],
  'templates.manage': ['hr', 'super_admin'],
  'emailTemplates.view': ['super_admin', 'hr'],
  'audit.view': ['super_admin', 'delivery_manager', 'hr'],
  'kpis.view': ['super_admin', 'delivery_manager', 'finance', 'hr'],
  'feed.manage': ['hr', 'super_admin'],
  'welcome.view': ['hr', 'super_admin', 'recruiter', 'delivery_manager'],
  'welcome.edit': ['hr', 'super_admin'],
  'messages.view': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  'profile.self': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  // V1 step 2: the API scopes each list (HR all, Finance its requests, HR contacts their people).
  'requests.view': ['recruiter', 'hr', 'super_admin'],
  'requests.settings': ['hr', 'super_admin'],
  // V1 step 3: every staff member sees events and who comes; HR manages them.
  'events.view': ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'],
  'events.manage': ['hr', 'super_admin'],
  'tombola.manage': ['hr', 'super_admin'],
  'clubs.manage': ['hr', 'super_admin'],
} as const satisfies Record<string, readonly RoleCode[]>;

export type Perm = keyof typeof PERMS;

export function can(roles: readonly RoleCode[] | undefined, perm: Perm): boolean {
  if (!roles) return false;
  return (PERMS[perm] as readonly RoleCode[]).some((r) => roles.includes(r));
}
