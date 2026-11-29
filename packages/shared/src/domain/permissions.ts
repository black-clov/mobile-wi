import { STAFF_ROLES, type RoleCode } from '../enums';

/** Permission matrix from spec section 2. R = read, W = create/edit, A = approve. */
export type Access = 'R' | 'W' | 'A';
export type Resource =
  | 'own_profile'
  | 'applications'
  | 'onboarding_documents'
  | 'assignments'
  | 'timesheets'
  | 'leave_requests'
  | 'expense_claims'
  | 'payslips'
  | 'job_openings'
  | 'users_and_roles'
  | 'people'
  | 'clients'
  | 'exports'
  | 'settings'
  | 'audit_log'
  | 'kpis';

type Matrix = Partial<Record<Resource, readonly Access[]>>;

const R: readonly Access[] = ['R'];
const RW: readonly Access[] = ['R', 'W'];
const RA: readonly Access[] = ['R', 'A'];

/** Staff-side matrix. People (candidate/consultant) only ever act on their own records. */
export const PERMISSIONS: Record<RoleCode, Matrix> = {
  candidate: { own_profile: RW, applications: R, onboarding_documents: RW, job_openings: R },
  consultant: {
    own_profile: RW,
    applications: R,
    onboarding_documents: RW,
    assignments: R,
    timesheets: RW,
    leave_requests: RW,
    expense_claims: RW,
    payslips: R,
    job_openings: R,
  },
  recruiter: {
    applications: RW,
    onboarding_documents: R,
    assignments: R,
    job_openings: RW,
    people: R,
  },
  hr: {
    own_profile: R,
    applications: R,
    onboarding_documents: RA,
    assignments: R,
    timesheets: R,
    leave_requests: RA,
    expense_claims: R,
    payslips: RW,
    job_openings: R,
    people: RW,
    clients: RW,
    settings: RW,
    exports: R,
  },
  delivery_manager: {
    own_profile: R,
    applications: R,
    onboarding_documents: R,
    assignments: RW,
    timesheets: RA, // approve on behalf only, as a fallback (TS-08)
    leave_requests: R,
    expense_claims: RA,
    job_openings: RW,
    people: R,
    clients: RW,
    kpis: R,
    audit_log: R,
  },
  finance: {
    assignments: R,
    timesheets: R,
    expense_claims: RA,
    payslips: R,
    exports: R,
    people: R,
    clients: R,
    kpis: R,
  },
  super_admin: {
    own_profile: R,
    applications: R,
    onboarding_documents: R,
    assignments: R,
    timesheets: R,
    leave_requests: R,
    expense_claims: R,
    payslips: R,
    job_openings: R,
    users_and_roles: RW,
    people: RW,
    clients: RW,
    settings: RW,
    exports: R,
    audit_log: R,
    kpis: R,
  },
};

export function can(roles: readonly RoleCode[], resource: Resource, access: Access): boolean {
  return roles.some((role) => PERMISSIONS[role]?.[resource]?.includes(access) ?? false);
}

export function isStaff(roles: readonly RoleCode[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r));
}
