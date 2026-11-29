import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  assignmentSchema,
  clientContactSchema,
  clientSchema,
  createPersonSchema,
} from '@wirky/shared';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { PrismaService } from '../../common/prisma.service';
import { AuthService } from '../auth/auth.service';
import { AssignmentsService } from './assignments.service';
import { roleForStatus } from './people.service';
import { OnboardingService } from '../documents/onboarding.service';

export type ImportKind = 'people' | 'clients' | 'assignments';

export interface RowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportReport {
  kind: ImportKind;
  dryRun: boolean;
  totalRows: number;
  created: number;
  errors: RowError[];
}

/** BO-02 templates: header + one example row. */
export const IMPORT_TEMPLATES: Record<ImportKind, string> = {
  people:
    'email,first_name,last_name,phone,employee_number,status,entity,manager_email,locale,first_day_date,onboarding_template,send_invitation\n' +
    'salma.example@wirky.test,Salma,Example,+212600000000,EMP-0101,consultant,WIRKY_MA,delivery@wirky.test,fr,,,no\n',
  clients:
    'client_name,legal_name,country,billing_email,contact_name,contact_email,contact_phone,contact_job_title,contact_is_approver\n' +
    'Example Bank,Example Bank SA,MA,billing@bank.test,Karim Approver,karim@bank.test,,IT manager,yes\n',
  assignments:
    'consultant_email,client_name,approver_emails,role_title,start_date,end_date,work_mode,location,timesheet_frequency,daily_rate,currency,status\n' +
    'salma.example@wirky.test,Example Bank,karim@bank.test,Senior Java Developer,2026-12-08,2027-06-30,hybrid,Casablanca,weekly,3500.00,MAD,active\n',
};

const yes = (v: string | undefined) =>
  ['yes', 'true', '1', 'oui', 'y'].includes((v ?? '').trim().toLowerCase());
const blank = (v: string | undefined) => (v && v.trim() !== '' ? v.trim() : null);

/** CSV imports with a row-level error report. Nothing is written unless every row is valid. */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly auth: AuthService,
    private readonly onboarding: OnboardingService,
    private readonly audit: AuditService,
  ) {}

  parse(csv: string): Record<string, string>[] {
    return parse(csv.replace(/^\uFEFF/, ''), {
      columns: (h: string[]) => h.map((c) => c.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      delimiter: [',', ';'],
    }) as Record<string, string>[];
  }

  async run(user: AuthUser, kind: ImportKind, csv: string, dryRun: boolean): Promise<ImportReport> {
    let rows: Record<string, string>[];
    try {
      rows = this.parse(csv);
    } catch (e) {
      return {
        kind,
        dryRun,
        totalRows: 0,
        created: 0,
        errors: [{ row: 0, field: '', message: `Unreadable CSV: ${(e as Error).message}` }],
      };
    }
    if (rows.length > 2000)
      return {
        kind,
        dryRun,
        totalRows: rows.length,
        created: 0,
        errors: [{ row: 0, field: '', message: 'At most 2000 rows per import' }],
      };
    const report =
      kind === 'people'
        ? await this.people(user, rows, dryRun)
        : kind === 'clients'
          ? await this.clients(user, rows, dryRun)
          : await this.assignmentsImport(user, rows, dryRun);
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: `import.${kind}`,
      entity: 'import',
      after: { ...report, errors: report.errors.length },
    });
    return report;
  }

  private zodErrors(row: number, err: z.ZodError, map: Record<string, string> = {}): RowError[] {
    return err.issues.map((i) => ({
      row,
      field: map[String(i.path[0])] ?? String(i.path[0] ?? ''),
      message: i.message,
    }));
  }

  private async people(
    user: AuthUser,
    rows: Record<string, string>[],
    dryRun: boolean,
  ): Promise<ImportReport> {
    const errors: RowError[] = [];
    const staffEmails = [
      ...new Set(rows.map((r) => blank(r.manager_email)?.toLowerCase()).filter(Boolean)),
    ] as string[];
    const managers = await this.prisma.user.findMany({
      where: { email: { in: staffEmails }, roles: { some: { role: 'delivery_manager' } } },
    });
    const managerByEmail = new Map(managers.map((m) => [m.email, m.id]));
    const templates = await this.prisma.onboardingTemplate.findMany();
    const templateByName = new Map(templates.map((t) => [t.name.toLowerCase(), t.id]));
    const emails = rows.map((r) => (r.email ?? '').trim().toLowerCase());
    const existing = new Set(
      (
        await this.prisma.user.findMany({
          where: { email: { in: emails } },
          select: { email: true },
        })
      ).map((u) => u.email),
    );
    const seen = new Set<string>();
    const valid: { input: z.infer<typeof createPersonSchema> }[] = [];

    rows.forEach((r, i) => {
      const rowNo = i + 2; // header is row 1
      const managerEmail = blank(r.manager_email)?.toLowerCase();
      const templateName = blank(r.onboarding_template)?.toLowerCase();
      const parsed = createPersonSchema.safeParse({
        email: r.email,
        firstName: r.first_name,
        lastName: r.last_name,
        phone: blank(r.phone),
        employeeNumber: blank(r.employee_number),
        status: blank(r.status) ?? 'consultant',
        entity: blank(r.entity) ?? 'WIRKY_MA',
        locale: blank(r.locale) ?? 'fr',
        firstDayDate: blank(r.first_day_date),
        managerId: managerEmail
          ? (managerByEmail.get(managerEmail) ?? '00000000-0000-0000-0000-000000000000')
          : null,
        onboardingTemplateId: templateName ? (templateByName.get(templateName) ?? null) : null,
        sendInvitation: yes(r.send_invitation),
      });
      if (!parsed.success)
        return errors.push(
          ...this.zodErrors(rowNo, parsed.error, {
            firstName: 'first_name',
            lastName: 'last_name',
            employeeNumber: 'employee_number',
            firstDayDate: 'first_day_date',
          }),
        );
      if (managerEmail && !managerByEmail.has(managerEmail))
        errors.push({
          row: rowNo,
          field: 'manager_email',
          message: 'No delivery manager with this email',
        });
      if (templateName && !templateByName.has(templateName))
        errors.push({
          row: rowNo,
          field: 'onboarding_template',
          message: 'Unknown onboarding template',
        });
      if (existing.has(parsed.data.email))
        errors.push({
          row: rowNo,
          field: 'email',
          message: 'A user with this email already exists',
        });
      if (seen.has(parsed.data.email))
        errors.push({ row: rowNo, field: 'email', message: 'Duplicate email in the file' });
      seen.add(parsed.data.email);
      valid.push({ input: parsed.data });
    });

    if (errors.length || dryRun)
      return { kind: 'people', dryRun, totalRows: rows.length, created: 0, errors };
    const toInvite: string[] = [];
    await this.prisma.$transaction(
      async (tx) => {
        for (const { input } of valid) {
          const role = roleForStatus(input.status);
          const u = await tx.user.create({
            data: {
              email: input.email,
              locale: input.locale,
              roles: role ? { create: { role } } : undefined,
            },
          });
          const p = await tx.person.create({
            data: {
              userId: u.id,
              firstName: input.firstName,
              lastName: input.lastName,
              phone: input.phone ?? null,
              employeeNumber: input.employeeNumber ?? null,
              status: input.status,
              entity: input.entity,
              managerId: input.managerId ?? null,
            },
          });
          if (input.onboardingTemplateId)
            await this.onboarding.createFromTemplate(
              p.id,
              input.onboardingTemplateId,
              input.firstDayDate ?? null,
              tx,
            );
          if (input.sendInvitation) toInvite.push(u.id);
        }
      },
      { timeout: 60_000 },
    );
    for (const id of toInvite) await this.auth.sendInvitation(id);
    return { kind: 'people', dryRun, totalRows: rows.length, created: valid.length, errors };
  }

  private async clients(
    user: AuthUser,
    rows: Record<string, string>[],
    dryRun: boolean,
  ): Promise<ImportReport> {
    const errors: RowError[] = [];
    const byClient = new Map<
      string,
      { client: z.infer<typeof clientSchema>; contacts: z.infer<typeof clientContactSchema>[] }
    >();
    rows.forEach((r, i) => {
      const rowNo = i + 2;
      const c = clientSchema.safeParse({
        name: r.client_name,
        legalName: blank(r.legal_name),
        country: r.country,
        billingEmail: blank(r.billing_email),
      });
      if (!c.success)
        return errors.push(
          ...this.zodErrors(rowNo, c.error, {
            name: 'client_name',
            legalName: 'legal_name',
            billingEmail: 'billing_email',
          }),
        );
      const key = c.data.name.toLowerCase();
      const entry = byClient.get(key) ?? { client: c.data, contacts: [] };
      if (blank(r.contact_email)) {
        const ct = clientContactSchema.safeParse({
          name: r.contact_name,
          email: r.contact_email,
          phone: blank(r.contact_phone),
          jobTitle: blank(r.contact_job_title),
          isApprover: yes(r.contact_is_approver),
        });
        if (!ct.success)
          return errors.push(
            ...this.zodErrors(rowNo, ct.error, { name: 'contact_name', email: 'contact_email' }),
          );
        entry.contacts.push(ct.data);
      }
      byClient.set(key, entry);
    });
    if (errors.length || dryRun)
      return { kind: 'clients', dryRun, totalRows: rows.length, created: 0, errors };
    let created = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const { client, contacts } of byClient.values()) {
        const existing = await tx.client.findFirst({
          where: { name: { equals: client.name, mode: 'insensitive' }, deletedAt: null },
        });
        const c = existing ?? (await tx.client.create({ data: client }));
        if (!existing) created++;
        for (const ct of contacts) {
          const dup = await tx.clientContact.findFirst({
            where: { clientId: c.id, email: ct.email, deletedAt: null },
          });
          if (!dup) await tx.clientContact.create({ data: { ...ct, clientId: c.id } });
        }
      }
    });
    return { kind: 'clients', dryRun, totalRows: rows.length, created, errors };
  }

  private async assignmentsImport(
    user: AuthUser,
    rows: Record<string, string>[],
    dryRun: boolean,
  ): Promise<ImportReport> {
    const errors: RowError[] = [];
    const people = await this.prisma.person.findMany({
      where: { deletedAt: null },
      include: { user: { select: { email: true } } },
    });
    const personByEmail = new Map(people.map((p) => [p.user.email, p]));
    const clients = await this.prisma.client.findMany({
      where: { deletedAt: null },
      include: { contacts: { where: { deletedAt: null } } },
    });
    const clientByName = new Map(clients.map((c) => [c.name.toLowerCase(), c]));
    const valid: z.infer<typeof assignmentSchema>[] = [];
    const activeInFile = new Set<string>();

    rows.forEach((r, i) => {
      const rowNo = i + 2;
      const person = personByEmail.get((r.consultant_email ?? '').trim().toLowerCase());
      const client = clientByName.get((r.client_name ?? '').trim().toLowerCase());
      if (!person)
        errors.push({
          row: rowNo,
          field: 'consultant_email',
          message: 'No person with this email',
        });
      if (!client)
        errors.push({ row: rowNo, field: 'client_name', message: 'No client with this name' });
      if (!person || !client) return;
      const approverEmails = (r.approver_emails ?? '')
        .split(/[;|]/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      const approverIds = approverEmails.map((e) => client.contacts.find((c) => c.email === e)?.id);
      if (approverIds.some((id) => !id))
        errors.push({
          row: rowNo,
          field: 'approver_emails',
          message: 'Every approver must be a contact of the client',
        });
      const rate = Number(String(r.daily_rate ?? '').replace(',', '.'));
      const parsed = assignmentSchema.safeParse({
        personId: person.id,
        clientId: client.id,
        approverContactIds: approverIds.filter(Boolean),
        roleTitle: r.role_title,
        startDate: r.start_date,
        endDate: blank(r.end_date),
        workMode: blank(r.work_mode) ?? 'hybrid',
        location: blank(r.location),
        timesheetFrequency: blank(r.timesheet_frequency) ?? 'weekly',
        dailyRateMinor: Number.isFinite(rate) ? Math.round(rate * 100) : NaN,
        currency: (blank(r.currency) ?? 'MAD').toUpperCase(),
        status: blank(r.status) ?? 'active',
      });
      if (!parsed.success)
        return errors.push(
          ...this.zodErrors(rowNo, parsed.error, {
            roleTitle: 'role_title',
            startDate: 'start_date',
            endDate: 'end_date',
            dailyRateMinor: 'daily_rate',
            approverContactIds: 'approver_emails',
            workMode: 'work_mode',
            timesheetFrequency: 'timesheet_frequency',
          }),
        );
      if (parsed.data.status === 'active') {
        if (activeInFile.has(person.id))
          errors.push({
            row: rowNo,
            field: 'status',
            message: 'Two active assignments for the same consultant in the file',
          });
        activeInFile.add(person.id);
      }
      valid.push(parsed.data);
    });
    if (!errors.length) {
      const alreadyActive = await this.prisma.assignment.findMany({
        where: { status: 'active', personId: { in: [...activeInFile] } },
        select: { personId: true },
      });
      for (const a of alreadyActive) {
        const rowNo =
          valid.findIndex((v) => v.personId === a.personId && v.status === 'active') + 2;
        errors.push({
          row: rowNo,
          field: 'status',
          message: 'This consultant already has an active assignment',
        });
      }
    }
    if (errors.length || dryRun)
      return { kind: 'assignments', dryRun, totalRows: rows.length, created: 0, errors };
    await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        for (const input of valid) await this.assignments.create(user, input, tx);
      },
      { timeout: 60_000 },
    );
    return { kind: 'assignments', dryRun, totalRows: rows.length, created: valid.length, errors };
  }
}
